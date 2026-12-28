// Global state
let currentSymbol = null;
let currentPeriod = "1y";
let historyChartInstance = null;
let isValuesMasked = true;
let hiddenColumns = new Set([2, 3, 4, 5, 6, 8, 9]); // Default hide Investment, Current Value, and Tag columns

// Auth state
let authToken = localStorage.getItem("auth_token");

// Intercept fetch to add token and handle 401
const originalFetch = window.fetch;
window.fetch = async function (...args) {
    let [resource, config] = args;

    // If resource is a Request object, we need to clone it or modify its headers
    if (resource instanceof Request) {
        if (authToken && !resource.headers.has('Authorization')) {
            resource.headers.set('Authorization', `Bearer ${authToken}`);
        }
        const response = await originalFetch(resource, config);
        if (response.status === 401) handleLogout();
        return response;
    }

    // Normal string URL
    if (!config) config = {};
    if (!config.headers) config.headers = {};

    if (config.headers instanceof Headers) {
        if (authToken && !config.headers.has('Authorization')) {
            config.headers.append('Authorization', `Bearer ${authToken}`);
        }
    } else {
        if (authToken && !config.headers['Authorization']) {
            config.headers['Authorization'] = `Bearer ${authToken}`;
        }
    }

    const response = await originalFetch(resource, config);
    if (response.status === 401) {
        handleLogout();
    }
    return response;
};

// Initialize when DOM is fully loaded
document.addEventListener("DOMContentLoaded", () => {
    initAuth();
    if (authToken) {
        document.getElementById("main-app").style.display = "block";
        document.getElementById("auth-container").classList.add("hidden");
        initApp();
    } else {
        document.getElementById("main-app").style.display = "none";
        document.getElementById("auth-container").classList.remove("hidden");
    }
});

let _appInitialized = false;

function initApp() {
    if (_appInitialized) {
        fetchAndRenderStocks();
        return;
    }
    _appInitialized = true;

    initNavigation();
    initStocks();
    initForms();
    initUpload();
    initDetails();
    initMaskToggle();
    initColumnVisibility();
    initValidate();
    initSoldStocks();
}

function initMaskToggle() {
    const icon = document.getElementById("toggle-mask-icon");
    if (icon) {
        icon.addEventListener("click", () => {
            isValuesMasked = !isValuesMasked;
            icon.className = isValuesMasked ? "fa-solid fa-eye-slash" : "fa-solid fa-eye";

            if (_currentStocksData && _currentStocksData.length > 0) {
                updateSummaryHeader(_currentStocksData);
            } else {
                document.getElementById("total-investment").textContent = isValuesMasked ? "₹******" : "₹0.00";
                document.getElementById("total-current-value").textContent = isValuesMasked ? "₹******" : "₹0.00";
            }
        });
    }
}

function initColumnVisibility() {
    const btn = document.getElementById("btn-view-options");
    const dropdown = document.getElementById("column-dropdown");
    const list = document.getElementById("column-toggles-list");

    if (!btn || !dropdown || !list) return;

    list.innerHTML = ""; // Clear list to prevent duplicates on re-initialization

    btn.addEventListener("click", (e) => {
        e.stopPropagation();
        dropdown.classList.toggle("hidden");
    });

    document.addEventListener("click", (e) => {
        if (!dropdown.contains(e.target) && !btn.contains(e.target)) {
            dropdown.classList.add("hidden");
        }
    });

    const headers = document.querySelectorAll("#stock-list-table th");
    headers.forEach((th, index) => {
        if (index === 0 || index === 1 || index === 10 || index === 11) return;

        let label = th.textContent.replace("SMA Status (20/50/100/200)", "SMA Status").trim();

        const div = document.createElement("div");
        div.style.display = "flex";
        div.style.alignItems = "center";
        div.style.gap = "8px";

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = !hiddenColumns.has(index);
        checkbox.dataset.colIndex = index;
        checkbox.style.cursor = "pointer";

        const span = document.createElement("label");
        span.textContent = label;
        span.style.cursor = "pointer";
        span.addEventListener("click", () => checkbox.click());

        checkbox.addEventListener("change", (e) => {
            if (e.target.checked) {
                hiddenColumns.delete(index);
            } else {
                hiddenColumns.add(index);
            }
            applyColumnVisibility();
        });

        div.appendChild(checkbox);
        div.appendChild(span);
        list.appendChild(div);
    });
}

function applyColumnVisibility() {
    const table = document.getElementById("stock-list-table");
    if (!table) return;

    const headers = table.querySelectorAll("thead tr th");
    headers.forEach((th, index) => {
        if (hiddenColumns.has(index)) {
            th.style.display = "none";
        } else {
            th.style.display = "";
        }
    });

    const rows = table.querySelectorAll("tbody tr");
    rows.forEach(row => {
        const cells = row.children;
        if (cells.length === 1 && cells[0].hasAttribute("colspan")) return;

        for (let i = 0; i < cells.length; i++) {
            if (hiddenColumns.has(i)) {
                cells[i].style.display = "none";
            } else {
                cells[i].style.display = "";
            }
        }
    });
}

/* Toast Notification Utility */
function showToast(message, type = "info") {
    const container = document.getElementById("toast-container");
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;

    let iconClass = "fa-circle-info";
    if (type === "success") iconClass = "fa-circle-check";
    if (type === "error") iconClass = "fa-triangle-exclamation";

    toast.innerHTML = `
        <i class="fa-solid ${iconClass}"></i>
        <span>${message}</span>
    `;

    container.appendChild(toast);

    // Automatically remove toast after 4 seconds
    setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transform = "translateY(10px) scale(0.95)";
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

/* 1. Tab Navigation System */
function initNavigation() {
    const navItems = document.querySelectorAll(".nav-item");
    const views = document.querySelectorAll(".app-view");

    navItems.forEach(item => {
        item.addEventListener("click", () => {
            const targetId = item.getAttribute("data-target");
            switchView(targetId);
        });
    });
}

function switchView(viewId) {
    // Update active nav button
    const navItems = document.querySelectorAll(".nav-item");
    navItems.forEach(btn => {
        if (btn.getAttribute("data-target") === viewId) {
            btn.classList.add("active");
        } else {
            btn.classList.remove("active");
        }
    });

    // Update visible view
    const views = document.querySelectorAll(".app-view");
    views.forEach(view => {
        if (view.id === viewId) {
            view.classList.add("active");
        } else {
            view.classList.remove("active");
        }
    });

    // Auto-reload stock table when returning to dashboard
    if (viewId === "dashboard-view") {
        fetchAndRenderStocks();
    } else if (viewId === "trends-view") {
        fetchAndRenderTrends();
    } else if (viewId === "sold-history-view") {
        fetchAndRenderSoldStocks();
    }
}

/* 2. Portfolio Calculations and Dashboard Loading */
let _currentStocksData = [];
let _currentSortColumn = null;
let _currentSortDirection = "asc";

function debounce(func, wait) {
    let timeout;
    return function (...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), wait);
    };
}

function initStocks() {
    fetchAndRenderStocks();

    // ── Table Sorting ───────────────────────────────────────────────────────
    // Wire up ALL sortable headers (including dual-sort ones).
    document.querySelectorAll("th.sortable").forEach(th => {
        th.addEventListener("click", (e) => {
            // If the click landed on the ₹/% pill, let that handler run instead.
            if (e.target.closest(".sort-mode-pill")) return;

            const column = th.dataset.sort; // always the currently-active field
            if (_currentSortColumn === column) {
                _currentSortDirection = _currentSortDirection === "asc" ? "desc" : "asc";
            } else {
                _currentSortColumn = column;
                _currentSortDirection = "asc";
            }
            applyCurrentSortAndRender();
        });
    });

    // ── Dual-sort ₹/% pill toggles ─────────────────────────────────────────
    document.querySelectorAll(".dual-sort-th").forEach(th => {
        const pill = th.querySelector(".sort-mode-pill");
        if (!pill) return;

        pill.addEventListener("click", (e) => {
            e.stopPropagation(); // don't fire the th click handler

            const isAbsNow = pill.dataset.mode === "abs";
            const newMode = isAbsNow ? "pct" : "abs";
            const newField = isAbsNow ? th.dataset.sortPct : th.dataset.sortAbs;

            // Flip pill appearance
            pill.dataset.mode = newMode;
            pill.textContent = newMode === "abs" ? "₹" : "%";
            pill.classList.toggle("pill-pct", newMode === "pct");

            // Update the header's active sort field
            th.dataset.sort = newField;

            // If this column is currently sorted, re-sort with the new field
            if (_currentSortColumn === (isAbsNow ? th.dataset.sortAbs : th.dataset.sortPct) ||
                _currentSortColumn === newField) {
                _currentSortColumn = newField;
                applyCurrentSortAndRender();
            }
        });
    });


    // Search Bar
    const searchInput = document.getElementById("stock-search");
    if (searchInput) {
        searchInput.addEventListener("input", debounce(applyCurrentSortAndRender, 300));
    }

    // Auto-refresh countdown
    initAutoRefresh();
}

// ── Auto-refresh timer ──────────────────────────────────────────────────────
const AUTO_REFRESH_SECS = 60;
let   _arInterval       = null;
let   _arRemaining      = AUTO_REFRESH_SECS;

function initAutoRefresh() {
    const btn = document.getElementById('refresh-stocks');
    if (!btn) return;

    // Manual click — refresh immediately and reset the countdown
    btn.addEventListener('click', () => {
        fetchAndRenderStocks();
        showToast('Refreshing live market data...', 'info');
        resetAutoRefresh();
    });

    startAutoRefresh();
}

function startAutoRefresh() {
    _arRemaining = AUTO_REFRESH_SECS;
    updateArUI(_arRemaining);

    if (_arInterval) clearInterval(_arInterval);

    _arInterval = setInterval(() => {
        _arRemaining -= 1;
        updateArUI(_arRemaining);

        if (_arRemaining <= 0) {
            // Time's up — fetch and restart
            fetchAndRenderStocks();
            _arRemaining = AUTO_REFRESH_SECS;
            updateArUI(_arRemaining);
        }
    }, 1000);
}

function resetAutoRefresh() {
    _arRemaining = AUTO_REFRESH_SECS;
    updateArUI(_arRemaining);
    if (_arInterval) clearInterval(_arInterval);
    _arInterval = setInterval(() => {
        _arRemaining -= 1;
        updateArUI(_arRemaining);
        if (_arRemaining <= 0) {
            fetchAndRenderStocks();
            _arRemaining = AUTO_REFRESH_SECS;
            updateArUI(_arRemaining);
        }
    }, 1000);
}

function updateArUI(secs) {
    // Countdown label
    const label = document.getElementById('ar-countdown');
    if (label) label.textContent = secs;

    // SVG ring: stroke-dashoffset drives the arc.
    // dasharray=100 means 100 units = full circle.
    // offset 0 = full ring, offset 100 = empty ring.
    const arc = document.getElementById('ar-ring-arc');
    if (!arc) return;

    const pct    = secs / AUTO_REFRESH_SECS;       // 1.0 → 0.0
    const offset = (1 - pct) * 100;                 // 0 → 100
    arc.style.strokeDashoffset = offset.toFixed(2);

    // Colour shifts: green → amber → red as time runs out
    let colour;
    if (pct > 0.5)      colour = 'var(--success)';
    else if (pct > 0.2) colour = 'var(--warning)';
    else                colour = 'var(--danger)';
    arc.style.stroke = colour;

    // Also colour the label
    if (label) label.style.color = colour;
}

async function fetchAndRenderStocks() {
    const tableBody = document.getElementById("stock-table-body");

    try {
        const response = await fetch("/api/stocks");
        if (!response.ok) throw new Error("Could not retrieve stocks data.");

        const stocks = await response.json();
        _currentStocksData = stocks;
        applyCurrentSortAndRender();
        updateSummaryHeader(stocks);
        await fetchMarketIndex();

        // Save the snapshot in the background
        saveDailySnapshot();
    } catch (error) {
        console.error(error);
        tableBody.innerHTML = `
            <tr>
                <td colspan="10" class="text-center loss-val">
                    <i class="fa-solid fa-triangle-exclamation"></i> Error loading portfolio data. Make sure backend is running.
                </td>
            </tr>
        `;
        showToast("Error loading portfolio: " + error.message, "error");
    }
}

function applyCurrentSortAndRender() {
    let data = [..._currentStocksData];

    // Search filtering
    const searchInput = document.getElementById("stock-search");
    if (searchInput && searchInput.value) {
        const query = searchInput.value.toLowerCase().trim();
        data = data.filter(s => {
            const name = (s.company_name || "").toLowerCase();
            const code = (s.stock_code || "").toLowerCase();
            const tag = (s.tag || "").toLowerCase();
            return name.includes(query) || code.includes(query) || tag.includes(query);
        });
    }

    if (_currentSortColumn) {
        data.sort((a, b) => {
            let valA = a[_currentSortColumn];
            let valB = b[_currentSortColumn];

            // If missing fields, fallbacks
            if (valA === undefined || valA === null) valA = "";
            if (valB === undefined || valB === null) valB = "";

            if (typeof valA === "string") valA = valA.toLowerCase();
            if (typeof valB === "string") valB = valB.toLowerCase();

            if (valA < valB) return _currentSortDirection === "asc" ? -1 : 1;
            if (valA > valB) return _currentSortDirection === "asc" ? 1 : -1;
            return 0;
        });
    }

    // ── Keep all lots of the same stock_code grouped together ──────────────────
    // After individual-row sorting, re-group so that secondary lots (those with
    // a '_lot_' suffix in doc_id) are always placed immediately after their
    // primary lot. The primary lot's sort position determines the group position.
    // This ensures sorting by any column still works correctly — the whole group
    // moves as a unit, and rows within a group stay adjacent.
    if (data.some(s => s.doc_id && s.doc_id.includes("_lot_"))) {
        // Build an ordered list of unique stock_codes as they appear after sorting.
        // The first occurrence of each stock_code defines the group's position.
        const groupOrder = [];
        const seen = new Set();
        data.forEach(s => {
            if (!seen.has(s.stock_code)) {
                seen.add(s.stock_code);
                groupOrder.push(s.stock_code);
            }
        });

        // Bucket rows by stock_code, preserving intra-group order (primary first).
        const buckets = {};
        data.forEach(s => {
            if (!buckets[s.stock_code]) buckets[s.stock_code] = [];
            buckets[s.stock_code].push(s);
        });

        // Within each bucket, put the primary lot (no '_lot_' suffix) first.
        Object.values(buckets).forEach(bucket => {
            bucket.sort((a, b) => {
                const aIsLot = a.doc_id && a.doc_id.includes("_lot_");
                const bIsLot = b.doc_id && b.doc_id.includes("_lot_");
                if (aIsLot && !bIsLot) return 1;
                if (!aIsLot && bIsLot) return -1;
                return 0;
            });
        });

        // Flatten back: group by group in the sorted order.
        data = groupOrder.flatMap(code => buckets[code] || []);
    }
    renderStocksTable(data);
    updateSortIcons();
}

function updateSortIcons() {
    document.querySelectorAll("th.sortable").forEach(th => {
        const icon = th.querySelector("i");
        if (th.dataset.sort === _currentSortColumn) {
            icon.className = _currentSortDirection === "asc" ? "fa-solid fa-sort-up" : "fa-solid fa-sort-down";
            th.classList.add("active-sort");
        } else {
            icon.className = "fa-solid fa-sort";
            th.classList.remove("active-sort");
        }
    });
}

function renderStocksTable(stocks) {
    const tableBody = document.getElementById("stock-table-body");

    if (stocks.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="10" class="text-center text-muted" style="padding: 3rem 0;">
                    <i class="fa-solid fa-folder-open" style="font-size: 2.5rem; display: block; margin-bottom: 0.75rem; opacity: 0.5;"></i>
                    Your portfolio is empty. Add a stock or upload an Excel sheet to begin!
                </td>
            </tr>
        `;
        return;
    }

    tableBody.innerHTML = "";

    // Compute total portfolio investment and current value for weight % calculation.
    // Always use the FULL (unfiltered) dataset so the % reflects the real portfolio share,
    // not the share within the current search/filter result.
    const _allStocks = (_currentStocksData && _currentStocksData.length > 0) ? _currentStocksData : stocks;
    const totalPortfolioInvested = _allStocks.reduce((sum, s) => sum + (s.buying_price * s.quantity), 0);
    const totalPortfolioCurrentValue = _allStocks.reduce((sum, s) => sum + (s.current_value != null ? s.current_value : s.buying_price * s.quantity), 0);

    // Build grouped sequence numbers: same stock_code gets the same sequence number
    const seqMap = {};
    let seqCounter = 0;
    stocks.forEach(stock => {
        const key = stock.stock_code;
        if (!(key in seqMap)) {
            seqCounter++;
            seqMap[key] = seqCounter;
        }
    });

    stocks.forEach((stock, index) => {
        const row = document.createElement("tr");
        row.setAttribute("data-symbol", stock.symbol);
        if (stock.doc_id) row.setAttribute("data-doc-id", stock.doc_id);

        // Formatted cells
        const buyPrice = stock.buying_price;
        const qty = stock.quantity;
        const currentPrice = stock.current_price;

        const isError = stock.status === "error";

        let currentPriceText = "—";
        let currentValText = "—";
        let gainLossText = "—";
        let gainLossPctText = "";
        let gainLossClass = "";
        let todayReturnText = "—";
        let todayReturnPctText = "";
        let todayReturnClass = "";

        if (!isError && currentPrice !== null) {
            currentPriceText = `₹${currentPrice.toFixed(2)}`;
            currentValText = `₹${stock.current_value.toFixed(2)}`;

            const gl = stock.gain_loss;
            const glPct = stock.gain_loss_pct;
            gainLossClass = gl >= 0 ? "gain-val" : "loss-val";
            const sign = gl >= 0 ? "+" : "";

            gainLossText = `${sign}₹${gl.toFixed(2)}`;
            gainLossPctText = `(${sign}${glPct.toFixed(2)}%)`;

            const tr = stock.today_return_val;
            const trPct = stock.today_change_pct;
            if (tr !== null && tr !== undefined) {
                todayReturnClass = tr >= 0 ? "gain-val" : "loss-val";
                const trSign = tr >= 0 ? "+" : "";
                todayReturnText = `${trSign}₹${tr.toFixed(2)}`;
                todayReturnPctText = `(${trSign}${trPct.toFixed(2)}%)`;
            }
        } else if (isError) {
            currentPriceText = `<span class="loss-val" title="${stock.error}"><i class="fa-solid fa-circle-exclamation"></i> Failed</span>`;
        }

        const investAmt = buyPrice * qty;
        const investValText = `₹${investAmt.toFixed(2)}`;
        const weightPct = totalPortfolioInvested > 0 ? (investAmt / totalPortfolioInvested * 100).toFixed(1) : '0.0';

        // SMA status badges
        let smaBadges = "";
        const smaIndicators = [
            { name: "20", val: stock.sma20 },
            { name: "50", val: stock.sma50 },
            { name: "100", val: stock.sma100 },
            { name: "200", val: stock.sma200 }
        ];

        if (isError || currentPrice === null) {
            smaBadges = `<span class="tag na">N/A</span>`;
        } else {
            smaIndicators.forEach(sma => {
                if (sma.val === null) {
                    smaBadges += `<span class="tag na">${sma.name} SMA</span> `;
                } else {
                    const diff = currentPrice - sma.val;
                    const statusClass = diff >= 0 ? "above" : "below";
                    const titleStr = `${sma.name} SMA: ₹${sma.val.toFixed(2)}`;
                    smaBadges += `<span class="tag ${statusClass}" title="${titleStr}">${sma.name} SMA</span> `;
                }
            });
        }

        const baseSymbol = stock.symbol.replace('.NS', '').replace('.BO', '');
        const tvExchange = stock.symbol.endsWith(".BO") ? "BSE" : "NSE";
        const tvUrl = `https://in.tradingview.com/chart/?symbol=${tvExchange}%3A${baseSymbol}`;
        const screenerUrl = `https://www.screener.in/company/${baseSymbol}/`;
        const mastertrackerUrl = `https://mastertracker.financiallyfree.in/val/${baseSymbol}`;

        const displayTitle = stock.company_name || stock.symbol;
        const seqNum = seqMap[stock.stock_code] || (index + 1);
        row.innerHTML = `
            <td class="text-center seq-num">${seqNum}</td>
            <td>
                <div class="ticker-cell">
                    <div class="symbol-title-row">
                        <div class="editable-cell symbol-editable" data-field="symbol" data-symbol="${stock.symbol}" data-doc-id="${stock.doc_id || ''}" data-stock-code="${stock.stock_code}" data-exchange="${stock.exchange}" data-company-name="${stock.company_name || stock.stock_code}" data-tag="${stock.tag || ''}" data-row-color="${stock.row_color || ''}" data-buy-date="${stock.buy_date || ''}" title="Click to edit details">
                            <span class="symbol-text editable-display">${displayTitle}</span>
                            <i class="fa-solid fa-pen-to-square edit-pencil"></i>
                        </div>
                        <div class="stock-icons">
                            <a href="${tvUrl}" target="_blank" class="external-link" title="TradingView">
                                <img src="https://in.tradingview.com/favicon.ico" alt="TV" class="external-icon">
                            </a>
                            <a href="${screenerUrl}" target="_blank" class="external-link" title="Screener">
                                <img src="https://www.screener.in/favicon.ico" alt="Scr" class="external-icon">
                            </a>
                            <a href="${mastertrackerUrl}" target="_blank" class="external-link" title="Master Tracker">
                                <img src="https://images.moneycontrol.com/images/favicon-1/favicon.ico" alt="MT" class="external-icon">
                            </a>
                        </div>
                    </div>
                    <span class="exchange-text">${stock.exchange === "BSE" ? "BSE India" : stock.exchange === "NSE" ? "NSE India" : stock.exchange}${stock.buy_date ? ` &bull; Bought: ${stock.buy_date}` : ''}</span>
                </div>
            </td>
            <td class="text-right font-bold editable-cell" data-field="quantity" data-symbol="${stock.symbol}" data-value="${qty}" title="Click to edit quantity">
                <span class="editable-display">${qty}</span>
                <i class="fa-solid fa-pen-to-square edit-pencil"></i>
            </td>
            <td class="text-right editable-cell" data-field="price" data-symbol="${stock.symbol}" data-value="${buyPrice.toFixed(4)}" title="Click to edit buy price">
                <span class="editable-display">₹${buyPrice.toFixed(2)}</span>
                <i class="fa-solid fa-pen-to-square edit-pencil"></i>
            </td>
            <td class="text-right">${currentPriceText}</td>
            <td class="text-right">
                <div>${investValText}</div>
                <div style="font-size: 0.78rem; margin-top: 0.15rem; color: var(--text-muted);">(${weightPct}% of portfolio)</div>
            </td>
            <td class="text-right ${gainLossClass}">
                <div>${currentValText}</div>
                <div style="font-size: 0.78rem; margin-top: 0.15rem; color: var(--text-muted);">${(!isError && stock.current_value != null && totalPortfolioCurrentValue > 0) ? '(' + (stock.current_value / totalPortfolioCurrentValue * 100).toFixed(1) + '% of portfolio)' : ''}</div>
            </td>
            <td class="text-right ${todayReturnClass}">
                <div>${todayReturnText}</div>
                <div style="font-size: 0.78rem; margin-top: 0.15rem;">${todayReturnPctText}</div>
            </td>
            <td class="text-right ${gainLossClass}">
                <div>${gainLossText}</div>
                <div style="font-size: 0.78rem; margin-top: 0.15rem;">${gainLossPctText}</div>
            </td>
            <td class="text-center">
                ${stock.tag ? `<span class="tag-pill">${stock.tag}</span>` : `<span class="text-muted" style="opacity: 0.5;">-</span>`}
            </td>
            <td class="text-center">
                <div class="indicator-tags">${smaBadges}</div>
            </td>
            <td class="text-center" style="cursor: default;">
                <button class="btn btn-danger btn-delete-stock" data-symbol="${stock.symbol}" data-doc-id="${stock.doc_id || ''}">
                    <i class="fa-solid fa-trash"></i> Delete
                </button>
            </td>
        `;

        // Apply row highlight color if set
        if (stock.row_color) {
            row.style.background = `${stock.row_color}22`;
            row.style.borderLeft = `3px solid ${stock.row_color}`;
        }

        // Row redirection to detail panel
        row.addEventListener("click", (e) => {
            // Prevent navigating if user clicked the delete button or an editable cell
            if (e.target.closest(".btn-delete-stock") || e.target.closest(".editable-cell") || e.target.closest(".external-link")) {
                return;
            }
            openStockDetails(stock.symbol);
        });

        // Wire up inline editing so clicking anywhere in the cell triggers it
        row.querySelectorAll("td").forEach(td => {
            const cell = td.classList.contains("editable-cell") ? td : td.querySelector(".editable-cell");
            if (cell) {
                td.addEventListener("click", (e) => {
                    if (e.target.closest("a") || e.target.closest("button")) return;
                    e.stopPropagation();
                    activateInlineEdit(cell);
                });
            }
        });

        tableBody.appendChild(row);
    });

    // Register delete event handlers
    const deleteBtns = tableBody.querySelectorAll(".btn-delete-stock");
    deleteBtns.forEach(btn => {
        btn.addEventListener("click", async (e) => {
            e.stopPropagation();
            const symbol = btn.getAttribute("data-symbol");
            const docId = btn.getAttribute("data-doc-id") || null;
            if (confirm(`Are you sure you want to remove '${symbol}' from your portfolio?`)) {
                await deleteStockHolding(symbol, docId);
            }
        });
    });

    applyColumnVisibility();
}

// ==========================================
// MODAL LOGIC FOR EDITING STOCK DETAILS
// ==========================================
function openEditStockModal(cell) {
    // Extract data from cell
    const symbol = cell.dataset.symbol;
    const docId = cell.dataset.docId || '';
    const stockCode = cell.dataset.stockCode;
    const exchange = cell.dataset.exchange;
    const companyName = cell.dataset.companyName;
    const tag = cell.dataset.tag;
    const rowColor = cell.dataset.rowColor || '';
    const buyDate = cell.dataset.buyDate || '';

    // Fill Modal Form
    document.getElementById("edit-original-symbol").value = symbol;
    document.getElementById("edit-doc-id").value = docId;
    document.getElementById("edit-company-name").value = companyName || "";
    document.getElementById("edit-stock-code").value = stockCode || "";
    document.getElementById("edit-stock-tag").value = tag || "";
    document.getElementById("edit-row-color").value = rowColor;

    const editBuyDateInput = document.getElementById("edit-buy-date");
    if (editBuyDateInput) {
        editBuyDateInput.value = buyDate || new Date().toISOString().split("T")[0];
    }

    // Reflect swatch selection
    applySwatchSelection(rowColor);

    const exSelect = document.getElementById("edit-exchange");
    if (exchange === "BSE") exSelect.value = "BSE";
    else exSelect.value = "NSE";

    // Show Modal
    document.getElementById("edit-stock-modal").classList.remove("hidden");
}

function closeEditStockModal() {
    document.getElementById("edit-stock-modal").classList.add("hidden");
    document.getElementById("edit-stock-form").reset();
}

document.getElementById("btn-close-edit-modal")?.addEventListener("click", closeEditStockModal);
document.getElementById("btn-cancel-edit-modal")?.addEventListener("click", closeEditStockModal);

document.getElementById("edit-stock-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const originalSymbol = document.getElementById("edit-original-symbol").value;
    const newCompanyName = document.getElementById("edit-company-name").value.trim();
    const newStockCode = document.getElementById("edit-stock-code").value.trim().toUpperCase();
    const newExchange = document.getElementById("edit-exchange").value;

    if (!newStockCode) {
        showToast("Stock Code cannot be empty", "error");
        return;
    }

    // To update, we still need current price and qty because the PUT endpoint requires them.
    // Use doc-id to find the EXACT row for this lot — using data-symbol alone would match
    // the first row in the DOM for duplicate stocks (same symbol, different lots), causing
    // the wrong qty/price to be sent and overwriting the target lot with another lot's data.
    const editDocId = document.getElementById("edit-doc-id").value || '';
    let targetRow = null;
    if (editDocId) {
        targetRow = document.querySelector(`tr[data-doc-id='${editDocId}']`);
    }
    if (!targetRow) {
        // Fallback: find by symbol (safe when there is only one lot)
        const fallbackCell = document.querySelector(`.editable-cell[data-symbol='${originalSymbol}'][data-field='symbol']`);
        if (!fallbackCell) return;
        targetRow = fallbackCell.closest("tr");
    }

    const qtyCell = targetRow.querySelector(".editable-cell[data-field='quantity']");
    const priceCell = targetRow.querySelector(".editable-cell[data-field='price']");

    const currentQty = parseFloat(qtyCell.dataset.value);
    const currentPrice = parseFloat(priceCell.dataset.value);
    const newTag = document.getElementById("edit-stock-tag").value.trim();
    const newRowColor = document.getElementById("edit-row-color").value.trim();
    const newBuyDate = document.getElementById("edit-buy-date")?.value?.trim() || "";

    const requestBody = {
        price: currentPrice,
        quantity: currentQty,
        company_name: newCompanyName,
        stock_code: newStockCode,
        exchange: newExchange,
        tag: newTag || null,
        row_color: newRowColor || null,
        doc_id: document.getElementById("edit-doc-id").value || null,
        buy_date: newBuyDate || null
    };

    const saveBtn = document.getElementById("btn-save-edit-modal");
    const originalText = saveBtn.innerText;
    saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
    saveBtn.disabled = true;

    try {
        const response = await fetch(`/api/stocks/${encodeURIComponent(originalSymbol)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(requestBody)
        });

        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.detail || "Failed to update.");
        }

        closeEditStockModal();
        showToast("Stock details updated!", "success");

        // ── Instant visual update: apply color immediately without waiting for the slow API refresh ──
        // Use doc-id to target the specific row; fall back to symbol for single-lot stocks.
        const docIdForUpdate = requestBody.doc_id;
        const updatedRow = docIdForUpdate
            ? document.querySelector(`tr[data-doc-id='${docIdForUpdate}']`)
            : document.querySelector(`tr[data-symbol='${originalSymbol}']`);
        if (updatedRow) {
            if (newRowColor) {
                updatedRow.style.background = `${newRowColor}22`;
                updatedRow.style.borderLeft = `3px solid ${newRowColor}`;
            } else {
                updatedRow.style.background = '';
                updatedRow.style.borderLeft = '';
            }
        }

        // Patch in-memory cache so sort/filter re-renders keep the color and buy date
        if (_currentStocksData) {
            // Match by doc_id for lot-specific stocks; fall back to symbol for legacy single-lot stocks
            const cached = docIdForUpdate
                ? _currentStocksData.find(s => s.doc_id === docIdForUpdate)
                : _currentStocksData.find(s => s.symbol === originalSymbol);
            if (cached) {
                cached.row_color = newRowColor || null;
                cached.company_name = newCompanyName || cached.company_name;
                cached.tag = newTag || null;
                if (newBuyDate) cached.buy_date = newBuyDate;
            }
            // Also update the data attributes on the symbol cell of the specific row
            const symbolCell = updatedRow ? updatedRow.querySelector(`.editable-cell[data-field='symbol']`) : null;
            if (symbolCell) {
                symbolCell.dataset.rowColor = newRowColor || '';
                if (newBuyDate) symbolCell.dataset.buyDate = newBuyDate;
            }
        }

        fetchAndRenderStocks(); // full refresh in background (updates prices etc.)


    } catch (error) {
        showToast("Update failed: " + error.message, "error");
    } finally {
        saveBtn.innerText = originalText;
        saveBtn.disabled = false;
    }
});


let _lastInvested = 0;
let _lastCurrentVal = 0;
let _lastSmallcap = 0;

// ==========================================
// ROW COLOR SWATCH INITIALISATION
// ==========================================
const ROW_COLOR_PRESETS = [
    { label: 'Indigo',   hex: '#6366f1' },
    { label: 'Violet',   hex: '#8b5cf6' },
    { label: 'Rose',     hex: '#f43f5e' },
    { label: 'Amber',    hex: '#f59e0b' },
    { label: 'Emerald',  hex: '#10b981' },
    { label: 'Sky',      hex: '#0ea5e9' },
    { label: 'Teal',     hex: '#14b8a6' },
    { label: 'Orange',   hex: '#f97316' },
    { label: 'Lime',     hex: '#84cc16' },
    { label: 'Pink',     hex: '#ec4899' },
    { label: 'Cyan',     hex: '#06b6d4' },
    { label: 'Red',      hex: '#ef4444' },
];

function applySwatchSelection(selectedHex) {
    const container = document.getElementById('row-color-swatches');
    if (!container) return;
    container.querySelectorAll('.color-swatch').forEach(sw => {
        if (sw.dataset.hex) {
            const active = sw.dataset.hex === selectedHex;
            sw.style.outline = active ? '2px solid #fff' : 'none';
            sw.style.boxShadow = active ? `0 0 0 3px ${sw.dataset.hex}` : 'none';
        }
    });
    const clearBtn = container.querySelector('.color-swatch-clear');
    if (clearBtn) {
        clearBtn.style.outline = !selectedHex ? '2px solid var(--text-muted)' : 'none';
    }
}

(function initColorSwatches() {
    const container = document.getElementById('row-color-swatches');
    if (!container) return;

    // Clear / None pill
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'color-swatch color-swatch-clear';
    clearBtn.title = 'No color';
    clearBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    clearBtn.style.cssText = [
        'width:28px', 'height:28px', 'border-radius:50%', 'border:1.5px solid var(--border)',
        'background:var(--surface)', 'color:var(--text-muted)', 'cursor:pointer',
        'display:flex', 'align-items:center', 'justify-content:center',
        'font-size:0.8rem', 'transition:transform 0.15s,box-shadow 0.15s'
    ].join(';');
    clearBtn.addEventListener('mouseenter', () => { clearBtn.style.transform = 'scale(1.15)'; });
    clearBtn.addEventListener('mouseleave', () => { clearBtn.style.transform = 'scale(1)'; });
    clearBtn.addEventListener('click', () => {
        document.getElementById('edit-row-color').value = '';
        applySwatchSelection('');
    });
    container.appendChild(clearBtn);

    // Preset swatches
    ROW_COLOR_PRESETS.forEach(({ label, hex }) => {
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = 'color-swatch';
        sw.dataset.hex = hex;
        sw.title = label;
        sw.style.cssText = [
            `width:28px`, `height:28px`, `border-radius:50%`, `border:none`,
            `background:${hex}`, `cursor:pointer`,
            `transition:transform 0.15s,box-shadow 0.15s`, `flex-shrink:0`
        ].join(';');
        sw.addEventListener('mouseenter', () => { sw.style.transform = 'scale(1.2)'; });
        sw.addEventListener('mouseleave', () => { sw.style.transform = 'scale(1)'; });
        sw.addEventListener('click', () => {
            document.getElementById('edit-row-color').value = hex;
            applySwatchSelection(hex);
        });
        container.appendChild(sw);
    });
})();

function updateSummaryHeader(stocks) {
    let totalInvested = 0;
    let totalCurrent = 0;
    let successfulFetches = 0;
    let totalTodayReturn = 0;

    stocks.forEach(stock => {
        const investVal = stock.buying_price * stock.quantity;
        totalInvested += investVal;

        if (stock.status === "success" && stock.current_value !== null) {
            totalCurrent += stock.current_value;
            successfulFetches++;
            if (stock.today_return_val !== null) {
                totalTodayReturn += stock.today_return_val;
            }
        } else {
            // Fallback to investment value for calculation if ticker failed
            totalCurrent += investVal;
        }
    });

    _lastInvested = totalInvested;
    _lastCurrentVal = totalCurrent;

    const totalReturn = totalCurrent - totalInvested;
    const totalReturnPct = totalInvested > 0 ? (totalReturn / totalInvested * 100) : 0.0;
    const prevTotalCurrent = totalCurrent - totalTodayReturn;
    const todayReturnPct = prevTotalCurrent > 0 ? (totalTodayReturn / prevTotalCurrent * 100) : 0.0;

    document.getElementById("total-investment").textContent = isValuesMasked ? "₹******" : `₹${totalInvested.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    document.getElementById("total-current-value").textContent = isValuesMasked ? "₹******" : `₹${totalCurrent.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    // Total Return Formatting
    const returnValEl = document.getElementById("total-return");
    const returnPctEl = document.getElementById("total-return-pct");
    const returnIconWrapper = document.getElementById("return-icon-wrapper");
    const sign = totalReturn >= 0 ? "+" : "-";

    returnValEl.textContent = `${sign}₹${Math.abs(totalReturn).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    returnPctEl.textContent = `(${totalReturn >= 0 ? '+' : ''}${totalReturnPct.toFixed(2)}%)`;

    // Today's Return Formatting
    const todayReturnValEl = document.getElementById("today-return-val");
    const todayReturnPctEl = document.getElementById("today-return-pct");
    const todayReturnIconWrapper = document.getElementById("today-return-icon-wrapper");
    const todaySign = totalTodayReturn >= 0 ? "+" : "-";

    if (todayReturnValEl) {
        todayReturnValEl.textContent = `${todaySign}₹${Math.abs(totalTodayReturn).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        todayReturnPctEl.textContent = `(${totalTodayReturn >= 0 ? '+' : ''}${todayReturnPct.toFixed(2)}%)`;
    }

    // Adjust colors for Total Return
    if (totalReturn >= 0) {
        returnValEl.className = "value gain-val";
        returnPctEl.className = "percentage gain-val";
        returnIconWrapper.parentNode.className = "summary-card return-rate";
        returnIconWrapper.innerHTML = '<i class="fa-solid fa-arrow-trend-up"></i>';
    } else {
        returnValEl.className = "value loss-val";
        returnPctEl.className = "percentage loss-val";
        returnIconWrapper.parentNode.className = "summary-card return-rate loss";
        returnIconWrapper.innerHTML = '<i class="fa-solid fa-arrow-trend-down"></i>';
    }

    // Adjust colors for Today's Return
    if (todayReturnValEl) {
        if (totalTodayReturn >= 0) {
            todayReturnValEl.className = "value gain-val";
            todayReturnPctEl.className = "percentage gain-val";
            todayReturnIconWrapper.parentNode.className = "summary-card today-return";
            todayReturnIconWrapper.innerHTML = '<i class="fa-solid fa-calendar-day"></i>';
        } else {
            todayReturnValEl.className = "value loss-val";
            todayReturnPctEl.className = "percentage loss-val";
            todayReturnIconWrapper.parentNode.className = "summary-card today-return loss";
            todayReturnIconWrapper.innerHTML = '<i class="fa-solid fa-calendar-minus"></i>';
        }
    }
}

async function fetchMarketIndex() {
    const symbol = '^CNXSC';
    try {
        const response = await fetch(`/api/market-index/${encodeURIComponent(symbol)}`);
        if (!response.ok) throw new Error("Failed to fetch index");

        const data = await response.json();

        const valEl = document.getElementById("smallcap-val");
        const pctEl = document.getElementById("smallcap-pct");
        const iconWrapper = document.getElementById("smallcap-icon-wrapper");
        if (!valEl || !pctEl || !iconWrapper) return;

        const currentVal = data.current_value;
        const change = data.change;
        const changePct = data.change_pct;

        _lastSmallcap = currentVal;

        valEl.textContent = currentVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        pctEl.textContent = `(${change >= 0 ? '+' : ''}${changePct.toFixed(2)}%)`;

        if (change >= 0) {
            valEl.className = "value gain-val";
            pctEl.className = "percentage gain-val";
            iconWrapper.parentNode.className = "summary-card index-smallcap";
        } else {
            valEl.className = "value loss-val";
            pctEl.className = "percentage loss-val";
            iconWrapper.parentNode.className = "summary-card index-smallcap loss";
        }

    } catch (error) {
        console.error("Error fetching Nifty Smallcap:", error);
        const valEl = document.getElementById("smallcap-val");
        if (valEl) valEl.textContent = "Error";
    }
}

async function saveDailySnapshot() {
    if (_lastInvested === 0 || _lastCurrentVal === 0 || _lastSmallcap === 0) return;
    try {
        await fetch("/api/stats/snapshot", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                total_invested: _lastInvested,
                current_value: _lastCurrentVal,
                nifty_smallcap_100: _lastSmallcap
            })
        });
    } catch (e) {
        console.error("Failed to save daily snapshot", e);
    }
}

let _trendsChartInstance = null;
// Store raw data for tooltip real-value display
let _trendsRawData = { invested: [], current: [], smallcap: [], dates: [] };
// Full unfiltered API data cache
let _trendsAllData = [];

async function fetchAndRenderTrends() {
    try {
        const response = await fetch("/api/stats/history");
        if (!response.ok) throw new Error("Failed to fetch historical stats");
        _trendsAllData = await response.json();

        if (_trendsAllData.length === 0) return;

        // Seed date inputs with full range bounds
        const firstDate = _trendsAllData[0].date.slice(0, 10);
        const lastDate  = _trendsAllData[_trendsAllData.length - 1].date.slice(0, 10);
        const fromInput = document.getElementById('trends-date-from');
        const toInput   = document.getElementById('trends-date-to');
        if (fromInput && !fromInput.value) {
            fromInput.min = firstDate;
            fromInput.max = lastDate;
            fromInput.value = firstDate;
        }
        if (toInput && !toInput.value) {
            toInput.min = firstDate;
            toInput.max = lastDate;
            toInput.value = lastDate;
        }

        // Wire up filter controls once
        initTrendsFilter();

        // Default: render ALL
        applyTrendsFilter('ALL');

    } catch (e) {
        console.error("Failed to render trends chart", e);
    }
}

function initTrendsFilter() {
    // Preset buttons
    document.querySelectorAll('.trends-preset-btn').forEach(btn => {
        // Remove old listeners by replacing node clone trick
        const fresh = btn.cloneNode(true);
        btn.parentNode.replaceChild(fresh, btn);
        fresh.addEventListener('click', () => {
            document.querySelectorAll('.trends-preset-btn').forEach(b => b.classList.remove('active'));
            fresh.classList.add('active');
            applyTrendsFilter(fresh.dataset.preset);
        });
    });

    // Apply button for custom date range
    const applyBtn = document.getElementById('trends-apply-btn');
    if (applyBtn) {
        const freshApply = applyBtn.cloneNode(true);
        applyBtn.parentNode.replaceChild(freshApply, applyBtn);
        freshApply.addEventListener('click', () => {
            // Clear preset active state — this is a custom range
            document.querySelectorAll('.trends-preset-btn').forEach(b => b.classList.remove('active'));
            applyTrendsFilter('CUSTOM');
        });
    }
}

function presetDates(preset) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let fromDate = new Date(today);

    switch (preset) {
        case '1W': fromDate.setDate(today.getDate() - 7);   break;
        case '1M': fromDate.setMonth(today.getMonth() - 1); break;
        case '3M': fromDate.setMonth(today.getMonth() - 3); break;
        case '6M': fromDate.setMonth(today.getMonth() - 6); break;
        case '1Y': fromDate.setFullYear(today.getFullYear() - 1); break;
        case 'ALL':
        default:
            fromDate = null; // no lower bound
    }
    return { fromDate, toDate: today };
}

function applyTrendsFilter(preset) {
    if (!_trendsAllData.length) return;

    let filtered;
    const fromInput = document.getElementById('trends-date-from');
    const toInput   = document.getElementById('trends-date-to');
    const rangeEl   = document.getElementById('trends-active-range');

    if (preset === 'CUSTOM') {
        const fromVal = fromInput?.value;
        const toVal   = toInput?.value;
        const from = fromVal ? new Date(fromVal) : null;
        const to   = toVal   ? new Date(toVal)   : null;
        if (to) to.setHours(23, 59, 59);

        filtered = _trendsAllData.filter(d => {
            const dt = new Date(d.date);
            if (from && dt < from) return false;
            if (to   && dt > to)   return false;
            return true;
        });

        // Update date pickers to reflect selection
        if (fromInput && fromVal) fromInput.value = fromVal;
        if (toInput   && toVal)   toInput.value   = toVal;

        if (rangeEl) {
            rangeEl.innerHTML = fromVal && toVal
                ? `Showing: <span>${fmtDateLabel(fromVal)}</span> → <span>${fmtDateLabel(toVal)}</span> (${filtered.length} pts)`
                : '';
        }
    } else {
        const { fromDate, toDate } = presetDates(preset);
        filtered = _trendsAllData.filter(d => {
            const dt = new Date(d.date);
            if (fromDate && dt < fromDate) return false;
            if (dt > toDate) return false;
            return true;
        });

        // Sync date pickers to match preset range
        if (filtered.length) {
            const firstFiltered = filtered[0].date.slice(0, 10);
            const lastFiltered  = filtered[filtered.length - 1].date.slice(0, 10);
            if (fromInput) fromInput.value = firstFiltered;
            if (toInput)   toInput.value   = lastFiltered;
        }

        if (rangeEl) {
            const label = preset === 'ALL'
                ? `All available data <span>(${filtered.length} pts)</span>`
                : `Last <span>${preset}</span> — ${filtered.length} data pts`;
            rangeEl.innerHTML = label;
        }
    }

    if (!filtered.length) {
        if (rangeEl) rangeEl.innerHTML = '<span style="color:var(--danger)">No data in selected range</span>';
        return;
    }

    renderTrendsChart(filtered);
}

function fmtDateLabel(isoStr) {
    return new Date(isoStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function renderTrendsChart(data) {
    const labels = data.map(d =>
        new Date(d.date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })
    );

    const rawInvested = data.map(d => d.total_invested);
    const rawCurrent  = data.map(d => d.current_value);
    const rawSmallcap = data.map(d => d.nifty_smallcap_100);
    const rawDates    = data.map(d => d.date);

    // Store raw for tooltip
    _trendsRawData = { invested: rawInvested, current: rawCurrent, smallcap: rawSmallcap, dates: rawDates };

    // ── Normalize: rebase to 100 at first non-zero point → gives % change from start ──
    function normalize(arr) {
        const base = arr.find(v => v && v !== 0) || 1;
        return arr.map(v => v != null ? parseFloat(((v / base) * 100).toFixed(4)) : null);
    }

    // Only 2 lines: % change in portfolio value and % change in Nifty SmallCap 100
    const normCurrent  = normalize(rawCurrent);
    const normSmallcap = normalize(rawSmallcap);

    const ctx = document.getElementById('trendsChart').getContext('2d');

    if (_trendsChartInstance) {
        _trendsChartInstance.destroy();
    }

    // ── Custom external tooltip renderer ────────────────────────────────────
    const externalTooltipHandler = (context) => {
        const { chart, tooltip } = context;

        let tooltipEl = document.getElementById('trends-custom-tooltip');
        if (!tooltipEl) {
            tooltipEl = document.createElement('div');
            tooltipEl.id = 'trends-custom-tooltip';
            tooltipEl.style.cssText = [
                'position:absolute',
                'z-index:9999',
                'pointer-events:none',
                'transition:opacity 0.15s ease, left 0.07s ease, top 0.07s ease',
                'background:rgba(10,17,35,0.97)',
                'border:1px solid rgba(99,102,241,0.35)',
                'border-radius:12px',
                'padding:14px 16px',
                'min-width:220px',
                'box-shadow:0 8px 32px rgba(0,0,0,0.6)',
                'font-family:Inter,sans-serif',
            ].join(';');
            chart.canvas.parentNode.appendChild(tooltipEl);
        }

        if (tooltip.opacity === 0) {
            tooltipEl.style.opacity = '0';
            return;
        }

        tooltipEl.style.opacity = '1';

        const idx = tooltip.dataPoints?.[0]?.dataIndex;
        if (idx == null) return;

        const date       = rawDates[idx];
        const invested   = rawInvested[idx];
        const current    = rawCurrent[idx];
        const smallcap   = rawSmallcap[idx];
        const portNorm   = normCurrent[idx];
        const scNorm     = normSmallcap[idx];

        const portPct    = portNorm  != null ? (portNorm  - 100).toFixed(2) : null;
        const scPct      = scNorm    != null ? (scNorm    - 100).toFixed(2) : null;

        const pctColor   = (pct) => pct >= 0 ? '#10b981' : '#ef4444';
        const pctSign    = (pct) => pct >= 0 ? '+' : '';
        const fmtINR     = (v) => v != null ? '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 }) : '—';
        const fmtPts     = (v) => v != null ? v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' pts' : '—';
        const fmtDate    = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

        tooltipEl.innerHTML = `
            <div style="font-size:0.78rem;color:#94a3b8;margin-bottom:10px;letter-spacing:0.5px;text-transform:uppercase;font-weight:600;">
                ${fmtDate(date)}
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:16px;">
                    <span style="display:flex;align-items:center;gap:6px;font-size:0.82rem;color:#cbd5e1;">
                        <span style="width:10px;height:10px;border-radius:50%;background:#8b5cf6;display:inline-block;"></span>
                        Portfolio Value
                    </span>
                    <span style="font-weight:700;color:#f8fafc;font-size:0.9rem;">${fmtINR(current)}</span>
                </div>
                ${portPct != null ? `<div style="text-align:right;font-size:0.78rem;color:${pctColor(portPct)};font-weight:600;margin-top:-4px;">${pctSign(portPct)}${portPct}% from start</div>` : ''}

                <div style="border-top:1px solid rgba(255,255,255,0.07);margin:2px 0;"></div>

                <div style="display:flex;justify-content:space-between;align-items:center;gap:16px;">
                    <span style="display:flex;align-items:center;gap:6px;font-size:0.82rem;color:#cbd5e1;">
                        <span style="width:10px;height:10px;border-radius:50%;background:#94a3b8;display:inline-block;"></span>
                        Total Invested
                    </span>
                    <span style="font-weight:600;color:#e2e8f0;font-size:0.88rem;">${fmtINR(invested)}</span>
                </div>

                <div style="border-top:1px solid rgba(255,255,255,0.07);margin:2px 0;"></div>

                <div style="display:flex;justify-content:space-between;align-items:center;gap:16px;">
                    <span style="display:flex;align-items:center;gap:6px;font-size:0.82rem;color:#cbd5e1;">
                        <span style="width:10px;height:10px;border-radius:50%;background:#10b981;display:inline-block;"></span>
                        Nifty SmallCap 100
                    </span>
                    <span style="font-weight:700;color:#f8fafc;font-size:0.9rem;">${fmtPts(smallcap)}</span>
                </div>
                ${scPct != null ? `<div style="text-align:right;font-size:0.78rem;color:${pctColor(scPct)};font-weight:600;margin-top:-4px;">${pctSign(scPct)}${scPct}% from start</div>` : ''}
            </div>
        `;

        // Position tooltip near cursor, clamp to chart bounds
        const canvasRect  = chart.canvas.getBoundingClientRect();
        const parentRect  = chart.canvas.parentNode.getBoundingClientRect();
        const ttWidth     = tooltipEl.offsetWidth || 240;
        let   leftPos     = tooltip.caretX + 16;
        if (leftPos + ttWidth > (parentRect.right - parentRect.left)) {
            leftPos = tooltip.caretX - ttWidth - 16;
        }
        tooltipEl.style.left = leftPos + 'px';
        tooltipEl.style.top  = Math.max(0, tooltip.caretY - 40) + 'px';
    };

    _trendsChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: '% Change — Portfolio Value',
                    data: normCurrent,
                    borderColor: '#8b5cf6',
                    backgroundColor: 'rgba(139, 92, 246, 0.10)',
                    borderWidth: 2.5,
                    tension: 0.35,
                    pointRadius: 0,
                    pointHoverRadius: 6,
                    pointHoverBackgroundColor: '#8b5cf6',
                    pointHoverBorderColor: '#fff',
                    pointHoverBorderWidth: 2,
                    fill: { target: 'origin', above: 'rgba(139,92,246,0.07)', below: 'rgba(239,68,68,0.07)' },
                },
                {
                    label: '% Change — Nifty SmallCap 100',
                    data: normSmallcap,
                    borderColor: '#10b981',
                    backgroundColor: 'rgba(16, 185, 129, 0.07)',
                    borderWidth: 2,
                    tension: 0.35,
                    pointRadius: 0,
                    pointHoverRadius: 6,
                    pointHoverBackgroundColor: '#10b981',
                    pointHoverBorderColor: '#fff',
                    pointHoverBorderWidth: 2,
                    fill: false,
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false,
            },
            plugins: {
                legend: {
                    position: 'top',
                    labels: {
                        color: '#e2e8f0',
                        font: { family: "'Inter', sans-serif", size: 12, weight: '500' },
                        usePointStyle: true,
                        pointStyleWidth: 14,
                        padding: 22
                    }
                },
                tooltip: {
                    enabled: false,
                    external: externalTooltipHandler,
                    mode: 'index',
                    intersect: false,
                }
            },
            scales: {
                x: {
                    grid: { color: 'rgba(255, 255, 255, 0.04)' },
                    ticks: { color: '#64748b', font: { size: 11, family: "'Inter',sans-serif" }, maxTicksLimit: 12 }
                },
                y: {
                    type: 'linear',
                    display: true,
                    position: 'left',
                    grid: { color: 'rgba(255, 255, 255, 0.04)' },
                    ticks: {
                        color: '#64748b',
                        font: { size: 11 },
                        callback(val) {
                            const pct  = (val - 100).toFixed(1);
                            const sign = parseFloat(pct) >= 0 ? '+' : '';
                            return `${sign}${pct}%`;
                        }
                    },
                    title: {
                        display: true,
                        text: '% Change from Start',
                        color: '#64748b',
                        font: { size: 11 }
                    }
                }
            }
        }
    });
}


async function deleteStockHolding(symbol, docId) {
    try {
        let url = `/api/stocks/${encodeURIComponent(symbol)}`;
        const params = new URLSearchParams();
        if (docId) params.append("doc_id", docId);

        // Capture current market price and gain/loss at time of deletion (match exact lot when docId is present)
        const stock = _currentStocksData ? _currentStocksData.find(s => docId ? s.doc_id === docId : s.symbol === symbol) : null;
        if (stock) {
            if (stock.current_price != null && !isNaN(stock.current_price)) {
                params.append("selling_price", stock.current_price);
            }
            if (stock.gain_loss != null && !isNaN(stock.gain_loss)) {
                params.append("gross_gain", stock.gain_loss);
            }
        }

        if (params.toString()) {
            url += `?${params.toString()}`;
        }

        const response = await fetch(url, {
            method: "DELETE"
        });

        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.detail || "Failed to delete stock");
        }

        showToast(`Archived ${symbol} to Sold Stocks History`, "success");
        fetchAndRenderStocks();
        if (typeof fetchAndRenderSoldStocks === "function") {
            fetchAndRenderSoldStocks();
        }
    } catch (error) {
        showToast("Error deleting stock: " + error.message, "error");
    }
}

/* Inline Editing for Qty and Buy Price */

// Track the currently-active inline editor so we can cancel it on outside clicks
let _activeEditCell = null;

function activateInlineEdit(cell) {
    if (cell.classList.contains("editing")) return; // already active

    const field = cell.dataset.field; // 'quantity' | 'price' | 'symbol'

    if (field === "symbol") {
        // Open dedicated Edit Stock Modal
        openEditStockModal(cell);
        return;
    }

    if (_activeEditCell && _activeEditCell !== cell) {
        cancelInlineEdit(_activeEditCell);
    }

    const symbol = cell.dataset.symbol;
    const isQty = field === "quantity";
    const rawValue = parseFloat(cell.dataset.value);

    // Build the inline input element
    const input = document.createElement("input");
    input.type = "number";
    input.className = "inline-edit-input";
    input.value = isQty ? rawValue : rawValue.toFixed(4);

    input.step = "any";
    input.min = isQty ? "0.0001" : "0.01";
    input.setAttribute("data-original", input.value);

    // Save button
    const saveBtn = document.createElement("button");
    saveBtn.className = "inline-edit-btn save";
    saveBtn.innerHTML = '<i class="fa-solid fa-check"></i>';
    saveBtn.title = "Save";

    // Cancel button
    const cancelBtn = document.createElement("button");
    cancelBtn.className = "inline-edit-btn cancel";
    cancelBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    cancelBtn.title = "Cancel";

    // Swap cell content
    cell.innerHTML = "";
    const wrapper = document.createElement("div");
    wrapper.className = "inline-edit-wrapper";
    wrapper.appendChild(input);
    wrapper.appendChild(saveBtn);
    wrapper.appendChild(cancelBtn);
    cell.appendChild(wrapper);
    cell.classList.add("editing");
    _activeEditCell = cell;

    input.focus();
    input.select();

    // Commit on Enter / Tab
    input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); commitInlineEdit(cell, symbol); }
        if (e.key === "Escape") { e.preventDefault(); cancelInlineEdit(cell); }
        if (e.key === "Tab") { commitInlineEdit(cell, symbol); }
    });

    saveBtn.addEventListener("click", (e) => { e.stopPropagation(); commitInlineEdit(cell, symbol); });
    cancelBtn.addEventListener("click", (e) => { e.stopPropagation(); cancelInlineEdit(cell); });
}

function cancelInlineEdit(cell) {
    if (!cell.classList.contains("editing")) return;
    const field = cell.dataset.field;
    const isQty = field === "quantity";

    const rawValue = parseFloat(cell.dataset.value);
    const displayHtml = `<span class="editable-display">${isQty ? rawValue : "\u20B9" + rawValue.toFixed(2)}</span>`;

    cell.classList.remove("editing");
    cell.innerHTML = `${displayHtml}<i class="fa-solid fa-pen-to-square edit-pencil"></i>`;
    _activeEditCell = null;
}

async function commitInlineEdit(cell, symbol) {
    if (!cell.classList.contains("editing")) return;

    const field = cell.dataset.field;
    const isQty = field === "quantity";
    const input = cell.querySelector(".inline-edit-input");

    let newValue = parseFloat(input.value);
    if (isNaN(newValue) || newValue <= 0) {
        input.classList.add("input-error");
        showToast("Please enter a valid positive number.", "error");
        input.focus();
        return;
    }
    const original = parseFloat(input.dataset.original);
    if (newValue === original) {
        cancelInlineEdit(cell);
        return;
    }

    // Get the sibling cell values so we can send both price + qty to the PUT endpoint
    const row = cell.closest("tr");
    const qtyCell = row.querySelector(".editable-cell[data-field='quantity']");
    const priceCell = row.querySelector(".editable-cell[data-field='price']");
    const symbolCell = row.querySelector(".editable-cell[data-field='symbol']");

    let currentQty = parseFloat(qtyCell.dataset.value);
    let currentPrice = parseFloat(priceCell.dataset.value);

    if (isQty) currentQty = newValue;
    else currentPrice = newValue;

    const requestBody = {
        price: currentPrice,
        quantity: currentQty,
        company_name: symbolCell.dataset.companyName,
        stock_code: symbolCell.dataset.stockCode,
        exchange: symbolCell.dataset.exchange,
        tag: symbolCell.dataset.tag || null,
        row_color: symbolCell.dataset.rowColor || null,
        doc_id: symbolCell.dataset.docId || null,
        buy_date: symbolCell.dataset.buyDate || null
    };

    // Show saving state
    const saveBtn = cell.querySelector(".inline-edit-btn.save");
    if (saveBtn) { saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>'; saveBtn.disabled = true; }

    try {
        const response = await fetch(`/api/stocks/${encodeURIComponent(symbol)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(requestBody)
        });

        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.detail || "Failed to update.");
        }

        // Update the data-value attribute so future edits use the new value
        cell.dataset.value = newValue.toString();

        cell.classList.remove("editing");
        _activeEditCell = null;

        // Update display text inline without full table refresh
        let displayHtml = "";
        const displayVal = isQty ? newValue : `\u20B9${newValue.toFixed(2)}`;
        displayHtml = `<span class="editable-display">${displayVal}</span>`;

        cell.innerHTML = `${displayHtml}<i class="fa-solid fa-pen-to-square edit-pencil"></i>`;

        // Re-wire the click event on the updated cell
        cell.addEventListener("click", (e) => { e.stopPropagation(); activateInlineEdit(cell); });

        showToast(`${isQty ? "quantity" : "buy price"} updated!`, "success");

        // Full refresh so calculated columns update
        fetchAndRenderStocks();

    } catch (error) {
        showToast("Update failed: " + error.message, "error");
        if (saveBtn) { saveBtn.innerHTML = '<i class="fa-solid fa-check"></i>'; saveBtn.disabled = false; }
    }
}

// Close any open inline editor when clicking outside the table
document.addEventListener("click", (e) => {
    if (_activeEditCell && !_activeEditCell.contains(e.target)) {
        cancelInlineEdit(_activeEditCell);
    }
});

/* 3. Add/Update Transactions Form */
function initForms() {
    const form = document.getElementById("stock-form");
    if (!form) return;

    const buyDateInput = document.getElementById("stock-buy-date");
    if (buyDateInput && !buyDateInput.value) {
        buyDateInput.value = new Date().toISOString().split("T")[0];
    }

    form.addEventListener("reset", () => {
        setTimeout(() => {
            if (buyDateInput) {
                buyDateInput.value = new Date().toISOString().split("T")[0];
            }
        }, 10);
    });

    // ── Mode toggle logic ───────────────────────────────────────────────────
    const modeToggle = document.getElementById("stock-mode-toggle");
    const hintText = document.getElementById("stock-form-hint");
    const HINT_ADD = "A new row will be added for this stock. If it already exists, both entries will appear separately in your portfolio.";
    const HINT_UPDATE = "If the stock symbol already exists, its quantity will increase and the buying price will update to a weighted average.";

    if (modeToggle) {
        // Use 'change' on the radio inputs instead of 'click' on the label wrapper.
        // Clicking a <label> that contains a radio fires TWO click events on the label
        // (the direct user click + the synthetic bubbled click from the radio input),
        // which can desync the .active class. 'change' fires exactly once per selection.
        modeToggle.querySelectorAll('input[type="radio"]').forEach(radio => {
            radio.addEventListener("change", () => {
                modeToggle.querySelectorAll(".mode-option").forEach(l => l.classList.remove("active"));
                radio.closest(".mode-option").classList.add("active");
                if (hintText) {
                    hintText.textContent = radio.value === "update" ? HINT_UPDATE : HINT_ADD;
                }
            });
        });
    }

    form.addEventListener("submit", async (e) => {
        e.preventDefault();

        const companyName = document.getElementById("stock-company-name").value.trim();
        const stockCode = document.getElementById("stock-code").value.trim().toUpperCase();
        const exchange = document.getElementById("stock-exchange").value;
        const buyDate = document.getElementById("stock-buy-date")?.value?.trim() || "";
        const price = parseFloat(document.getElementById("stock-price").value);
        const qty = parseFloat(document.getElementById("stock-qty").value);
        const tag = document.getElementById("stock-tag").value.trim();

        // Read selected mode from the radio toggle
        const modeRadio = document.querySelector('input[name="stock-mode"]:checked');
        const mode = modeRadio ? modeRadio.value : "add";

        const submitBtn = document.getElementById("btn-submit-stock");
        const originalBtnHTML = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<div class="spinner" style="width:16px;height:16px;border-width:2px;display:inline-block;vertical-align:middle;margin-right:8px;"></div> Saving...';

        try {
            const response = await fetch("/api/stocks", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ company_name: companyName, stock_code: stockCode, exchange: exchange, price, quantity: qty, tag: tag || null, mode, buy_date: buyDate || null })
            });

            if (!response.ok) {
                const err = await response.json();
                throw new Error(err.detail || "Failed to save stock holding.");
            }

            const result = await response.json();
            const actionText = result.action === "merged"
                ? "merged (increased quantity & average price updated)"
                : "added as a new holding";

            showToast(`Stock ${result.stock_code} successfully ${actionText}!`, "success");

            form.reset();
            if (buyDateInput) {
                buyDateInput.value = new Date().toISOString().split("T")[0];
            }
            // Reset mode toggle back to Add
            if (modeToggle) {
                modeToggle.querySelectorAll(".mode-option").forEach(l => l.classList.remove("active"));
                const addLabel = modeToggle.querySelector('[data-mode="add"]');
                if (addLabel) {
                    addLabel.classList.add("active");
                    addLabel.querySelector("input").checked = true;
                }
                if (hintText) hintText.textContent = HINT_ADD;
            }
            switchView("dashboard-view");
        } catch (error) {
            showToast("Error saving stock: " + error.message, "error");
        } finally {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalBtnHTML;
        }
    });
}

/* 4. Excel Import - Drag and Drop Zone */
function initUpload() {
    const dropzone = document.getElementById("dropzone");
    const fileInput = document.getElementById("excel-file-input");
    const resultBox = document.getElementById("upload-result");

    if (!dropzone) return;

    // Open file browser on dropzone click
    dropzone.addEventListener("click", () => fileInput.click());

    // Visual indicators on dragover
    ["dragenter", "dragover"].forEach(eventName => {
        dropzone.addEventListener(eventName, (e) => {
            e.preventDefault();
            dropzone.classList.add("dragover");
        }, false);
    });

    ["dragleave", "drop"].forEach(eventName => {
        dropzone.addEventListener(eventName, (e) => {
            e.preventDefault();
            dropzone.classList.remove("dragover");
        }, false);
    });

    // Catch files dropped
    dropzone.addEventListener("drop", (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files.length) {
            handleFileUpload(files[0]);
        }
    });

    // Catch files selected from browser
    fileInput.addEventListener("change", (e) => {
        if (fileInput.files.length) {
            handleFileUpload(fileInput.files[0]);
        }
    });
}

async function handleFileUpload(file) {
    const resultBox = document.getElementById("upload-result");

    if (!file.name.endsWith(".xlsx") && !file.name.endsWith(".xls")) {
        showToast("Invalid file format. Please upload an Excel sheet (.xlsx, .xls).", "error");
        return;
    }

    const formData = new FormData();
    formData.append("file", file);

    showToast(`Uploading ${file.name}...`, "info");

    try {
        const response = await fetch("/api/stocks/upload", {
            method: "POST",
            body: formData
        });

        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.detail || "Upload error");
        }

        const stats = await response.json();

        // Populate results template
        let skippedHTML = "";
        if (stats.skipped > 0 && stats.skipped_details.length > 0) {
            skippedHTML = `
                <div class="skipped-items-list">
                    <h5>Skipped Tickers (${stats.skipped}):</h5>
                    <ul>
                        ${stats.skipped_details.map(item => `<li>${item}</li>`).join("")}
                    </ul>
                </div>
            `;
        }

        resultBox.innerHTML = `
            <h4><i class="fa-solid fa-circle-check"></i> File Imported Successfully</h4>
            <div class="upload-stats-summary">
                <div class="upload-stat-item">
                    <div class="label">New Added</div>
                    <div class="val gain-val">${stats.added}</div>
                </div>
                <div class="upload-stat-item">
                    <div class="label">Merged</div>
                    <div class="val text-main" style="color:var(--primary-hover);">${stats.merged}</div>
                </div>
                <div class="upload-stat-item">
                    <div class="label">Errors Skipped</div>
                    <div class="val loss-val">${stats.skipped}</div>
                </div>
            </div>
            ${skippedHTML}
        `;

        resultBox.classList.remove("hidden");
        showToast("Excel spreadsheet merged successfully!", "success");
        fetchAndRenderStocks();

    } catch (error) {
        showToast("Failed to parse Excel: " + error.message, "error");
        resultBox.innerHTML = `
            <h4 class="loss-val"><i class="fa-solid fa-circle-exclamation"></i> Import Failed</h4>
            <p style="font-size:0.85rem;color:var(--text-muted);">${error.message}</p>
        `;
        resultBox.classList.remove("hidden");
    }
}

/* 5. Detail View, Historical Fetch, and Chart.js superimposition */
function initDetails() {
    // Back button
    const backBtn = document.getElementById("btn-back-dashboard");
    if (backBtn) {
        backBtn.addEventListener("click", () => {
            switchView("dashboard-view");
        });
    }

    // Timeframe selector triggers
    const timeBtns = document.querySelectorAll(".time-btn");
    timeBtns.forEach(btn => {
        btn.addEventListener("click", () => {
            timeBtns.forEach(b => b.classList.remove("active"));
            btn.classList.add("active");

            currentPeriod = btn.getAttribute("data-period");
            if (currentSymbol) {
                loadHistoryChart(currentSymbol, currentPeriod);
            }
        });
    });
}

function openStockDetails(symbol) {
    currentSymbol = symbol;

    // Set headers text
    document.getElementById("detail-symbol").textContent = symbol;
    document.getElementById("detail-exchange").textContent = symbol.endsWith(".BO")
        ? "BSE India Listed"
        : symbol.endsWith(".NS")
            ? "NSE India Listed"
            : "Global / US Market";

    document.getElementById("detail-price").textContent = "Loading...";

    // Reset time selector back to 1 Year default
    const timeBtns = document.querySelectorAll(".time-btn");
    timeBtns.forEach(btn => {
        if (btn.getAttribute("data-period") === "1y") {
            btn.classList.add("active");
        } else {
            btn.classList.remove("active");
        }
    });
    currentPeriod = "1y";

    switchView("details-view");
    loadHistoryChart(symbol, currentPeriod);
}

async function loadHistoryChart(symbol, period) {
    const canvas = document.getElementById("stockHistoryChart");
    if (!canvas) return;

    // Show spinner in details block or toast
    showToast(`Loading analysis chart for ${symbol}...`, "info");

    try {
        const response = await fetch(`/api/stocks/${symbol}/history?period=${period}`);
        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.detail || "Failed to fetch historical indicators.");
        }

        const data = await response.json();

        // Update Price in Header
        const lastPrice = data.prices[data.prices.length - 1];
        if (lastPrice !== null && lastPrice !== undefined) {
            document.getElementById("detail-price").textContent = `₹${lastPrice.toFixed(2)}`;
        } else {
            document.getElementById("detail-price").textContent = `N/A`;
        }

        // Process UI values for moving averages card
        updateSMACards(data);

        // Render News
        renderNews(data.news);

        // Draw the Chart
        renderChart(data);

        // Render new panels
        renderStockDetails(data.company_info || {});
        renderAboutCompany(data.company_info || {});

    } catch (error) {
        showToast("Error loading chart: " + error.message, "error");
        console.error(error);
    }
}

function updateSMACards(data) {
    const lastPrice = data.prices[data.prices.length - 1];
    const lastSMA20 = data.sma20[data.sma20.length - 1];
    const lastSMA50 = data.sma50[data.sma50.length - 1];
    const lastSMA100 = data.sma100[data.sma100.length - 1];
    const lastSMA200 = data.sma200[data.sma200.length - 1];

    // Elements update helper
    const setSMAInfo = (smaName, smaVal, indicatorEl, valueEl) => {
        if (smaVal === null) {
            valueEl.textContent = "N/A";
            indicatorEl.textContent = "Insufficient Data";
            indicatorEl.className = "status-indicator";
        } else {
            valueEl.textContent = `₹${smaVal.toFixed(2)}`;
            const isAbove = lastPrice >= smaVal;
            indicatorEl.textContent = isAbove ? "Above" : "Below";
            indicatorEl.className = `status-indicator ${isAbove ? "above" : "below"}`;
        }
    };

    setSMAInfo("20", lastSMA20, document.getElementById("sma20-indicator"), document.getElementById("sma20-val"));
    setSMAInfo("50", lastSMA50, document.getElementById("sma50-indicator"), document.getElementById("sma50-val"));
    setSMAInfo("100", lastSMA100, document.getElementById("sma100-indicator"), document.getElementById("sma100-val"));
    setSMAInfo("200", lastSMA200, document.getElementById("sma200-indicator"), document.getElementById("sma200-val"));

    // Verdict calculation
    let verdict = "";
    const name = data.symbol;

    if (lastSMA20 !== null && lastSMA50 !== null && lastSMA100 !== null && lastSMA200 !== null) {
        const above20 = lastPrice >= lastSMA20;
        const above50 = lastPrice >= lastSMA50;
        const above100 = lastPrice >= lastSMA100;
        const above200 = lastPrice >= lastSMA200;

        if (above20 && above50 && above100 && above200) {
            verdict = `<i class="fa-solid fa-circle-check" style="color:var(--success);"></i> <strong>Strong Bullish Trend:</strong> The current market price of ${name} is trading above its 20-day, 50-day, 100-day, and 200-day Simple Moving Averages. This indicates high positive long-term momentum.`;
        } else if (!above20 && !above50 && !above100 && !above200) {
            verdict = `<i class="fa-solid fa-circle-xmark" style="color:var(--danger);"></i> <strong>Bearish Trend:</strong> The current market price of ${name} is trading below its 20-day, 50-day, 100-day, and 200-day Simple Moving Averages. This indicates strong negative momentum.`;
        } else {
            let aboves = [];
            if (above20) aboves.push("20-Day");
            if (above50) aboves.push("50-Day");
            if (above100) aboves.push("100-Day");
            if (above200) aboves.push("200-Day");

            verdict = `<i class="fa-solid fa-circle-half-stroke" style="color:var(--warning);"></i> <strong>Neutral/Consolidating:</strong> The stock is in a mixed phase, trading above its ${aboves.join(", ")} SMA but below the others. This often indicates consolidation.`;
        }
    } else {
        verdict = `<i class="fa-solid fa-circle-question"></i> <strong>Insufficient History:</strong> Not enough historical data to generate a complete moving averages verdict (200 trading days required for long-term SMA).`;
    }

    document.getElementById("sma-summary-verdict").innerHTML = verdict;

    // Update RSI
    const lastRSI = data.rsi && data.rsi.length > 0 ? data.rsi[data.rsi.length - 1] : null;
    const rsiValEl = document.getElementById("rsi-val");
    const rsiIndEl = document.getElementById("rsi-indicator");

    if (lastRSI === null) {
        rsiValEl.textContent = "N/A";
        rsiIndEl.textContent = "Insufficient Data";
        rsiIndEl.className = "status-indicator";
    } else {
        rsiValEl.textContent = lastRSI.toFixed(2);
        if (lastRSI > 60) {
            rsiIndEl.textContent = "Overbought (Bearish) / Buy zone";
            rsiIndEl.className = "status-indicator below"; // red
        } else if (lastRSI < 50) {
            rsiIndEl.textContent = "Sell Now";
            rsiIndEl.className = "status-indicator above"; // green
        } else {
            rsiIndEl.textContent = "Neutral";
            rsiIndEl.className = "status-indicator"; // default
        }
    }

    // Update Bollinger Bands
    const lastBBUpper = data.bb_upper && data.bb_upper.length > 0 ? data.bb_upper[data.bb_upper.length - 1] : null;
    const lastBBLower = data.bb_lower && data.bb_lower.length > 0 ? data.bb_lower[data.bb_lower.length - 1] : null;
    const bbValEl = document.getElementById("bb-val");
    const bbIndEl = document.getElementById("bb-indicator");

    if (lastBBUpper === null || lastBBLower === null) {
        bbValEl.textContent = "N/A";
        bbIndEl.textContent = "Insufficient Data";
        bbIndEl.className = "status-indicator";
    } else {
        bbValEl.innerHTML = `Upper: ₹${lastBBUpper.toFixed(2)}<br>Lower: ₹${lastBBLower.toFixed(2)}`;
        if (lastPrice > lastBBUpper) {
            bbIndEl.textContent = "Upside Breakout";
            bbIndEl.className = "status-indicator above";
        } else if (lastPrice < lastBBLower) {
            bbIndEl.textContent = "Downside Breakout";
            bbIndEl.className = "status-indicator below";
        } else {
            bbIndEl.textContent = "Inside Range";
            bbIndEl.className = "status-indicator";
        }
    }
}

function renderNews(newsItems) {
    const newsContainer = document.getElementById("stock-news-list");
    if (!newsItems || newsItems.length === 0) {
        newsContainer.innerHTML = `<p class="text-muted">No recent news available for this stock.</p>`;
        return;
    }

    let html = '<div class="news-grid">';
    newsItems.forEach(item => {
        // Format the date if available
        let dateStr = "";
        if (item.time) {
            try {
                const dateObj = new Date(item.time);
                dateStr = dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
            } catch (e) {
                dateStr = item.time;
            }
        }

        html += `
            <a href="${item.link}" target="_blank" class="news-item">
                <div class="news-content">
                    <h5 class="news-title">${item.title}</h5>
                    <div class="news-meta">
                        <span class="news-publisher">${item.publisher}</span>
                        ${dateStr ? `<span class="news-date">${dateStr}</span>` : ''}
                    </div>
                </div>
                <i class="fa-solid fa-arrow-up-right-from-square news-icon"></i>
            </a>
        `;
    });
    html += '</div>';
    newsContainer.innerHTML = html;
}

function renderChart(data) {
    const ctx = document.getElementById("stockHistoryChart").getContext("2d");

    // Destroy previous chart instance if exists to clean memory
    if (historyChartInstance) {
        historyChartInstance.destroy();
    }

    // Premium Chart.js Line configuration
    historyChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: data.dates,
            datasets: [
                {
                    label: 'Close Price (₹)',
                    data: data.prices,
                    borderColor: '#818cf8',
                    borderWidth: 2.5,
                    pointRadius: 0,
                    pointHoverRadius: 6,
                    pointBackgroundColor: '#818cf8',
                    fill: true,
                    // Soft transparent gradient below the main price line
                    backgroundColor: (context) => {
                        const chart = context.chart;
                        const { ctx, chartArea } = chart;
                        if (!chartArea) return null;

                        const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
                        gradient.addColorStop(0, 'rgba(129, 140, 248, 0.15)');
                        gradient.addColorStop(1, 'rgba(129, 140, 248, 0.0)');
                        return gradient;
                    },
                    tension: 0.15
                },
                {
                    label: '20-Day SMA',
                    data: data.sma20,
                    borderColor: '#60a5fa',
                    borderWidth: 1.5,
                    borderDash: [5, 5],
                    pointRadius: 0,
                    pointHoverRadius: 0,
                    fill: false,
                    tension: 0.1
                },
                {
                    label: '50-Day SMA',
                    data: data.sma50,
                    borderColor: '#2dd4bf',
                    borderWidth: 1.5,
                    borderDash: [5, 5],
                    pointRadius: 0,
                    pointHoverRadius: 0,
                    fill: false,
                    tension: 0.1
                },
                {
                    label: '100-Day SMA',
                    data: data.sma100,
                    borderColor: '#f59e0b',
                    borderWidth: 1.5,
                    borderDash: [5, 5],
                    pointRadius: 0,
                    pointHoverRadius: 0,
                    fill: false,
                    tension: 0.1
                },
                {
                    label: '200-Day SMA',
                    data: data.sma200,
                    borderColor: '#ec4899',
                    borderWidth: 1.8,
                    borderDash: [3, 3],
                    pointRadius: 0,
                    pointHoverRadius: 0,
                    fill: false,
                    tension: 0.1
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false,
            },
            plugins: {
                legend: {
                    position: 'top',
                    labels: {
                        color: '#9ca3af',
                        font: {
                            family: 'Inter',
                            size: 11
                        },
                        boxWidth: 20
                    }
                },
                tooltip: {
                    mode: 'index',
                    intersect: false,
                    backgroundColor: 'rgba(15, 23, 42, 0.9)',
                    titleColor: '#fff',
                    bodyColor: '#f3f4f6',
                    borderColor: 'rgba(255,255,255,0.08)',
                    borderWidth: 1,
                    padding: 10,
                    bodyFont: {
                        family: 'Inter'
                    },
                    titleFont: {
                        family: 'Outfit',
                        weight: 'bold'
                    },
                    callbacks: {
                        label: function (context) {
                            let label = context.dataset.label || '';
                            if (label) {
                                label += ': ';
                            }
                            if (context.parsed.y !== null) {
                                label += '₹' + context.parsed.y.toFixed(2);
                            }
                            return label;
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: {
                        color: 'rgba(255, 255, 255, 0.03)',
                        borderColor: 'transparent'
                    },
                    ticks: {
                        color: '#9ca3af',
                        font: {
                            family: 'Inter',
                            size: 10
                        },
                        maxRotation: 0,
                        autoSkip: true,
                        maxTicksLimit: 10
                    }
                },
                y: {
                    grid: {
                        color: 'rgba(255, 255, 255, 0.04)',
                        borderColor: 'transparent'
                    },
                    ticks: {
                        color: '#9ca3af',
                        font: {
                            family: 'Inter',
                            size: 10
                        },
                        callback: function (value) {
                            return '₹' + value;
                        }
                    }
                }
            }
        }
    });
}

/* ============================================================
   Stock Details Metrics Panel
   ============================================================ */
function fmtINR(val) {
    if (val === null || val === undefined) return '—';
    if (val >= 1e12) return '₹' + (val / 1e12).toFixed(2) + ' Lakh Cr';
    if (val >= 1e7) return '₹' + (val / 1e7).toFixed(2) + ' Cr';
    if (val >= 1e5) return '₹' + (val / 1e5).toFixed(2) + ' L';
    return '₹' + val.toFixed(2);
}

function fmtVolume(val) {
    if (val === null || val === undefined) return '—';
    if (val >= 1e7) return (val / 1e7).toFixed(2) + ' Cr';
    if (val >= 1e5) return (val / 1e5).toFixed(2) + ' L';
    if (val >= 1e3) return (val / 1e3).toFixed(1) + 'K';
    return String(val);
}

function fmtPct(val) {
    if (val === null || val === undefined) return '—';
    return (val * 100).toFixed(2) + '%';
}

function fmtNum(val, decimals = 2) {
    if (val === null || val === undefined) return '—';
    return Number(val).toFixed(decimals);
}

function renderStockDetails(info) {
    const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val ?? '—';
    };

    set('metric-52wk-high', info.fiftyTwoWeekHigh != null ? `₹${fmtNum(info.fiftyTwoWeekHigh)}` : '—');
    set('metric-52wk-low', info.fiftyTwoWeekLow != null ? `₹${fmtNum(info.fiftyTwoWeekLow)}` : '—');
    set('metric-market-cap', info.marketCap != null ? fmtINR(info.marketCap) : '—');
    set('metric-pe', info.trailingPE != null ? fmtNum(info.trailingPE) : '—');
    set('metric-eps', info.trailingEps != null ? `₹${fmtNum(info.trailingEps)}` : '—');
    set('metric-dividend', info.dividendYield != null ? fmtPct(info.dividendYield) : 'None');
    set('metric-beta', info.beta != null ? fmtNum(info.beta) : '—');
    set('metric-volume', info.averageVolume != null ? fmtVolume(info.averageVolume) : '—');
    set('metric-pb', info.priceToBook != null ? fmtNum(info.priceToBook) : '—');
    set('metric-profit-margin', info.profitMargins != null ? fmtPct(info.profitMargins) : '—');
    set('metric-roe', info.returnOnEquity != null ? fmtPct(info.returnOnEquity) : '—');
    set('metric-de', info.debtToEquity != null ? fmtNum(info.debtToEquity) : '—');

    // Colour the 52-wk high tile green, low tile red
    const highTile = document.getElementById('metric-52h');
    if (highTile) highTile.querySelector('.metric-icon').style.background = 'var(--success-light)';
    if (highTile) highTile.querySelector('.metric-icon').style.color = 'var(--success)';
}

/* ============================================================
   About Company Panel
   ============================================================ */
function renderAboutCompany(info) {
    // Company name
    const nameEl = document.getElementById('about-company-name');
    if (nameEl) nameEl.textContent = info.longName || '—';

    // Meta pills: sector, industry, location
    const metaEl = document.getElementById('about-company-meta');
    if (metaEl) {
        let pills = '';
        if (info.sector) pills += `<span class="about-pill about-pill-sector"><i class="fa-solid fa-layer-group"></i> ${info.sector}</span>`;
        if (info.industry) pills += `<span class="about-pill about-pill-industry"><i class="fa-solid fa-industry"></i> ${info.industry}</span>`;
        const loc = [info.city, info.country].filter(Boolean).join(', ');
        if (loc) pills += `<span class="about-pill about-pill-location"><i class="fa-solid fa-location-dot"></i> ${loc}</span>`;
        metaEl.innerHTML = pills || '<span class="text-muted" style="font-size:0.85rem;">—</span>';
    }

    // Right-side: employees + website
    const rightEl = document.getElementById('about-company-right');
    if (rightEl) {
        let rightHTML = '';
        if (info.fullTimeEmployees) {
            const emp = Number(info.fullTimeEmployees).toLocaleString('en-IN');
            rightHTML += `<div class="about-stat"><i class="fa-solid fa-users"></i><span>${emp} Employees</span></div>`;
        }
        if (info.website) {
            rightHTML += `<a href="${info.website}" target="_blank" class="about-website-link"><i class="fa-solid fa-globe"></i> ${info.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a>`;
        }
        rightEl.innerHTML = rightHTML;
    }

    // Business Summary – split into short preview + full text with toggle
    const bio = info.longBusinessSummary || '';
    const shortEl = document.getElementById('about-bio-short');
    const fullEl = document.getElementById('about-bio-full');
    const readBtn = document.getElementById('about-read-more-btn');

    // Determine truncation threshold (≈3 sentences or 400 chars)
    const truncLen = 450;
    const sentences = bio.split('. ');
    let shortBio = '';
    let fullBio = '';

    if (!bio) {
        if (shortEl) shortEl.textContent = 'No company description available.';
        if (fullEl) fullEl.classList.add('hidden');
        if (readBtn) readBtn.classList.add('hidden');
        return;
    }

    if (bio.length <= truncLen) {
        shortBio = bio;
    } else {
        // Take first ~3 sentences
        let accum = '';
        let cutAt = 0;
        for (let i = 0; i < sentences.length; i++) {
            accum += sentences[i] + '. ';
            if (accum.length > truncLen || i >= 2) { cutAt = i; break; }
        }
        shortBio = sentences.slice(0, cutAt + 1).join('. ').trim();
        fullBio = bio; // will show the full text on expand
    }

    if (shortEl) shortEl.textContent = shortBio;
    if (fullEl) fullEl.textContent = fullBio;

    if (fullBio && readBtn) {
        readBtn.classList.remove('hidden');
        let expanded = false;

        // Remove old listener by cloning
        const freshBtn = readBtn.cloneNode(true);
        readBtn.parentNode.replaceChild(freshBtn, readBtn);

        freshBtn.addEventListener('click', () => {
            expanded = !expanded;
            if (expanded) {
                if (shortEl) shortEl.classList.add('hidden');
                if (fullEl) fullEl.classList.remove('hidden');
                freshBtn.innerHTML = 'Show less <i class="fa-solid fa-chevron-up"></i>';
            } else {
                if (shortEl) shortEl.classList.remove('hidden');
                if (fullEl) fullEl.classList.add('hidden');
                freshBtn.innerHTML = 'Read more <i class="fa-solid fa-chevron-down"></i>';
            }
        });
    } else if (readBtn) {
        readBtn.classList.add('hidden');
    }
}

/* ============================================================
   Portfolio Validator
   ============================================================ */

// Store the full result set so filter tabs can re-render without re-fetching.
let _validateData = null;
let _vSortCol     = 'seq';   // default: original order
let _vSortDir     = 'asc';

function initValidate() {
    const dropzone  = document.getElementById('validate-dropzone');
    const fileInput = document.getElementById('validate-file-input');
    if (!dropzone || !fileInput) return;

    // Drag & drop — accept multiple files
    dropzone.addEventListener('dragover',  e => { e.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone.addEventListener('dragleave', ()  => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', e => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        const files = [...e.dataTransfer.files].filter(f => f.name.match(/\.(xlsx|xls)$/i));
        if (files.length) {
            showValidateFileChips(files);
            handleValidateUploads(files);
        } else {
            showToast('Please drop .xlsx or .xls files only.', 'error');
        }
    });

    // Browse button — multiple
    fileInput.addEventListener('change', () => {
        const files = [...fileInput.files];
        if (files.length) {
            showValidateFileChips(files);
            handleValidateUploads(files);
        }
        fileInput.value = ''; // reset so same file can be re-selected
    });

    // Filter tabs
    document.querySelectorAll('.vf-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.vf-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            if (_validateData) renderValidateTable(_validateData, tab.dataset.filter);
        });
    });

    // Column sort headers
    document.querySelectorAll('.vs-sortable').forEach(th => {
        th.addEventListener('click', () => {
            const col = th.dataset.vsort;
            if (_vSortCol === col) {
                _vSortDir = _vSortDir === 'asc' ? 'desc' : 'asc';
            } else {
                _vSortCol = col;
                _vSortDir = 'asc';
            }
            updateVSortIcons();
            const activeFilter = document.querySelector('.vf-tab.active');
            if (_validateData) renderValidateTable(_validateData, activeFilter ? activeFilter.dataset.filter : 'all');
        });
    });
}

function updateVSortIcons() {
    document.querySelectorAll('.vs-sortable').forEach(th => {
        const icon = th.querySelector('i.fa-solid');
        if (!icon) return;
        icon.className = 'fa-solid fa-sort';    // reset
        if (th.dataset.vsort === _vSortCol) {
            icon.className = `fa-solid ${_vSortDir === 'asc' ? 'fa-sort-up' : 'fa-sort-down'} vs-sort-active`;
        }
        th.classList.toggle('vs-th-active', th.dataset.vsort === _vSortCol);
    });
}

/* Show file chips in the dropzone with per-file status icons */
function showValidateFileChips(files) {
    const container = document.getElementById('validate-file-list');
    if (!container) return;
    container.classList.remove('hidden');
    container.innerHTML = '';
    files.forEach((f, i) => {
        const chip = document.createElement('div');
        chip.className = 'vfc-chip';
        chip.id = `vfc-${i}`;
        chip.innerHTML = `
            <i class="fa-solid fa-file-excel vfc-icon-file"></i>
            <span class="vfc-name">${f.name}</span>
            <i class="fa-solid fa-clock vfc-status" id="vfc-status-${i}" title="Pending"></i>
        `;
        container.appendChild(chip);
    });
}

function setChipStatus(idx, status) {
    const icon = document.getElementById(`vfc-status-${idx}`);
    if (!icon) return;
    icon.className = `fa-solid vfc-status vfc-${status}`;
    const map = { pending: 'fa-clock', loading: 'fa-spinner fa-spin', done: 'fa-circle-check', error: 'fa-circle-xmark' };
    icon.className = `fa-solid ${map[status] || 'fa-clock'} vfc-status vfc-${status}`;
}

/* Upload all files in parallel, merge results */
async function handleValidateUploads(files) {
    const resultsEl = document.getElementById('validate-results');
    resultsEl.classList.add('hidden');
    showToast(`Validating ${files.length} file${files.length > 1 ? 's' : ''}...`, 'info');

    // Launch all requests concurrently
    const promises = files.map((file, idx) => validateSingleFile(file, idx));
    const results  = await Promise.allSettled(promises);

    // Merge all successful results into one unified dataset
    const merged = {
        rows:        [],
        not_in_file: [],
        summary:     { total_in_file: 0, match: 0, mismatch: 0, not_in_db: 0, not_in_file: 0 }
    };

    let anySuccess = false;
    results.forEach((res, idx) => {
        if (res.status === 'fulfilled' && res.value) {
            anySuccess = true;
            const d    = res.value;
            const fname = files[idx].name;

            // Tag every row with source filename and push to raw list
            d.rows.forEach(r => merged.rows.push({ ...r, _source_file: fname }));
            d.not_in_file.forEach(r => merged.not_in_file.push({ ...r, _source: 'not_in_file', _source_file: '(DB only)' }));
        }
    });

    if (!anySuccess) {
        showToast('All files failed validation. Check the column format.', 'error');
        return;
    }

    // ── Deduplicate rows by stock_code ──────────────────────────────────────
    // Same stock across multiple files → one row.
    // qty_file is SUMMED, price_file is WEIGHTED-AVERAGED,
    // then status is RE-EVALUATED against DB values.
    const QTY_TOL   = 0.01;  // absolute units

    const rowMap = new Map(); // stock_code → { row, totalQty, weightedPriceSum }

    merged.rows.forEach(r => {
        const key      = r.stock_code;
        const fileQty  = r.qty_file   != null ? Number(r.qty_file)   : 0;
        const filePrice = r.price_file != null ? Number(r.price_file) : 0;

        if (!rowMap.has(key)) {
            rowMap.set(key, {
                row:               { ...r },
                totalQty:          fileQty,
                weightedPriceSum:  filePrice * fileQty,
            });
        } else {
            const entry = rowMap.get(key);

            // Sum quantities from all files
            entry.totalQty         += fileQty;
            entry.weightedPriceSum += filePrice * fileQty;

            // Merge source file label (e.g. "A.xlsx + B.xlsx")
            if (!entry.row._source_file.includes(r._source_file)) {
                entry.row._source_file += ' + ' + r._source_file;
            }
        }
    });

    // Finalise each merged row: apply summed qty, averaged price, re-evaluate status
    merged.rows = [...rowMap.values()].map(({ row, totalQty, weightedPriceSum }) => {
        row.qty_file = Math.round(totalQty);   // qty is always an integer

        // Weighted-average price (fall back to original if qty is 0)
        row.price_file = totalQty > 0
            ? weightedPriceSum / totalQty
            : row.price_file;

        // Re-evaluate status against DB values
        if (row.price_db != null) {
            const PRICE_TOL = 0.02; // ±2% tolerance
            const mismatches = [];

            if (row.price_file != null) {
                const dbPrice = Number(row.price_db);
                const filePrice = Number(row.price_file);
                if (dbPrice > 0) {
                    if (Math.abs(filePrice - dbPrice) / dbPrice > PRICE_TOL) {
                        mismatches.push('price');
                    }
                } else if (Math.abs(filePrice - dbPrice) > 0.01) {
                    mismatches.push('price');
                }
            }
            if (row.qty_db != null && Math.abs(row.qty_file - row.qty_db) > QTY_TOL) {
                mismatches.push('qty');
            }

            row.mismatches = mismatches;
            if      (mismatches.length === 0) row.status = 'match';
            else if (mismatches.length === 1) row.status = `${mismatches[0]}_mismatch`;
            else                              row.status = 'multi_mismatch';
        }
        // If price_db is null the stock is not in DB — status stays 'not_in_db'

        return row;
    });

    // ── Deduplicate not_in_file (same DB record from multiple file results) ─
    const seenNIF = new Set();
    merged.not_in_file = merged.not_in_file.filter(r => {
        if (seenNIF.has(r.stock_code)) return false;
        seenNIF.add(r.stock_code);
        return true;
    });

    // ── Recompute summary from deduplicated rows ─────────────────────────────
    merged.summary.total_in_file = merged.rows.length;
    merged.summary.match         = merged.rows.filter(r => r.status === 'match').length;
    merged.summary.mismatch      = merged.rows.filter(r => r.status !== 'match' && r.status !== 'not_in_db').length;
    merged.summary.not_in_db     = merged.rows.filter(r => r.status === 'not_in_db').length;
    merged.summary.not_in_file   = merged.not_in_file.length;

    _validateData = merged;
    renderValidateResults(merged);
    showToast(`Validation complete! Processed ${files.length} file${files.length > 1 ? 's' : ''}.`, 'success');
}

async function validateSingleFile(file, idx) {
    setChipStatus(idx, 'loading');
    const formData = new FormData();
    formData.append('file', file);
    try {
        const resp = await fetch('/api/stocks/validate', { method: 'POST', body: formData });
        if (!resp.ok) {
            const err = await resp.json();
            throw new Error(err.detail || 'Validation failed.');
        }
        const data = await resp.json();
        setChipStatus(idx, 'done');
        return data;
    } catch (err) {
        setChipStatus(idx, 'error');
        showToast(`Error in "${file.name}": ${err.message}`, 'error');
        return null;
    }
}


function renderValidateResults(data) {
    const resultsEl = document.getElementById('validate-results');
    resultsEl.classList.remove('hidden');

    // Summary counts
    document.getElementById('vs-match-count').textContent   = data.summary.match;
    document.getElementById('vs-mismatch-count').textContent = data.summary.mismatch;
    document.getElementById('vs-notdb-count').textContent   = data.summary.not_in_db;
    document.getElementById('vs-notfile-count').textContent = data.summary.not_in_file;

    // Reset filter tabs to 'all'
    document.querySelectorAll('.vf-tab').forEach(t => t.classList.remove('active'));
    const allTab = document.querySelector('.vf-tab[data-filter="all"]');
    if (allTab) allTab.classList.add('active');

    renderValidateTable(data, 'all');
}

function renderValidateTable(data, filter) {
    const tbody = document.getElementById('validate-table-body');
    tbody.innerHTML = '';

    // Build the full list to display: rows from file + not_in_file rows
    let rows = [];

    if (filter === 'not_in_file') {
        data.not_in_file.forEach(r => {
            rows.push({ ...r, _source: 'not_in_file' });
        });
    } else {
        data.rows.forEach(r => {
            if (filter === 'all')                                               rows.push(r);
            else if (filter === 'mismatch' && r.status !== 'match' && r.status !== 'not_in_db') rows.push(r);
            else if (filter === 'not_in_db' && r.status === 'not_in_db')       rows.push(r);
        });
    }

    // ── Sort ──────────────────────────────────────────────────────────────────
    if (_vSortCol && _vSortCol !== 'seq') {
        const dir = _vSortDir === 'asc' ? 1 : -1;
        const numericCols = new Set(['price_file', 'price_db', 'qty_file', 'qty_db']);

        rows.sort((a, b) => {
            let va = a[_vSortCol];
            let vb = b[_vSortCol];

            if (numericCols.has(_vSortCol)) {
                va = va != null ? Number(va) : -Infinity;
                vb = vb != null ? Number(vb) : -Infinity;
                return (va - vb) * dir;
            }
            // String sort (stock_code, company_name, status)
            va = String(va ?? '').toLowerCase();
            vb = String(vb ?? '').toLowerCase();
            return va < vb ? -dir : va > vb ? dir : 0;
        });
    }
    // 'seq' (default) keeps the original insertion order.

    if (rows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="10" class="text-center" style="padding:2.5rem;color:var(--text-muted);">
            <i class="fa-solid fa-inbox" style="font-size:2rem;display:block;margin-bottom:0.5rem;opacity:0.4;"></i>
            No records match this filter.
        </td></tr>`;
        return;
    }

    rows.forEach((r, idx) => {
        const tr = document.createElement('tr');

        // Determine status info
        let statusBadge, rowClass = '';
        if (r._source === 'not_in_file') {
            statusBadge = `<span class="validate-badge vb-notfile"><i class="fa-solid fa-file-circle-xmark"></i> Not in File</span>`;
            rowClass = 'vr-notfile';
        } else if (r.status === 'match') {
            statusBadge = `<span class="validate-badge vb-match"><i class="fa-solid fa-circle-check"></i> Match</span>`;
        } else if (r.status === 'not_in_db') {
            statusBadge = `<span class="validate-badge vb-notdb"><i class="fa-solid fa-circle-question"></i> Not in DB</span>`;
            rowClass = 'vr-notdb';
        } else {
            const labels = (r.mismatches || []).map(m => m === 'price' ? 'Price' : 'Qty').join(' + ');
            statusBadge = `<span class="validate-badge vb-mismatch"><i class="fa-solid fa-triangle-exclamation"></i> ${labels} Mismatch</span>`;
            rowClass = 'vr-mismatch';
        }

        // Helper: wrap a cell value in a highlight span if it's a mismatch field
        const h = (val, isMismatch) => isMismatch
            ? `<span class="validate-diff">${val}</span>`
            : val;

        const priceMismatch = r.mismatches && r.mismatches.includes('price');
        const qtyMismatch   = r.mismatches && r.mismatches.includes('qty');

        const fmt  = v => (v != null ? `₹${Number(v).toFixed(2)}` : '—');
        const fmtQ = v => (v != null ? Math.round(Number(v)) : '—');

        if (r._source === 'not_in_file') {
            // Only DB columns available
            const sfLabel = r._source_file || '(DB only)';
            tr.innerHTML = `
                <td class="text-center">${idx + 1}</td>
                <td><strong>${r.stock_code}</strong></td>
                <td>${r.company_name || '—'}</td>
                <td class="text-center">${statusBadge}</td>
                <td class="text-right text-muted">—</td>
                <td class="text-right">${fmt(r.price_db)}</td>
                <td class="text-right text-muted">—</td>
                <td class="text-right">${fmtQ(r.qty_db)}</td>
                <td class="text-center">${r.exchange_db || '—'}</td>
                <td class="text-center"><span class="vfc-source-tag">${sfLabel}</span></td>
            `;
        } else {
            const sfLabel = r._source_file || '—';
            tr.innerHTML = `
                <td class="text-center">${idx + 1}</td>
                <td><strong>${r.stock_code}</strong></td>
                <td>${r.company_name || '—'}</td>
                <td class="text-center">${statusBadge}</td>
                <td class="text-right ${priceMismatch ? 'vr-mismatch-cell' : ''}">${h(fmt(r.price_file), priceMismatch)}</td>
                <td class="text-right ${priceMismatch ? 'vr-mismatch-cell' : ''}">${h(fmt(r.price_db), priceMismatch)}</td>
                <td class="text-right ${qtyMismatch ? 'vr-mismatch-cell' : ''}">${h(fmtQ(r.qty_file), qtyMismatch)}</td>
                <td class="text-right ${qtyMismatch ? 'vr-mismatch-cell' : ''}">${h(fmtQ(r.qty_db), qtyMismatch)}</td>
                <td class="text-center">${r.exchange_file || r.exchange_db || '—'}</td>
                <td class="text-center"><span class="vfc-source-tag">${sfLabel}</span></td>
            `;
        }

        if (rowClass) tr.classList.add(rowClass);
        tbody.appendChild(tr);
    });
}

/* ==========================================================================
   SOLD STOCKS HISTORY SYSTEM
   ========================================================================== */

let _soldStocksData = [];
let _activeDaysFilter = { type: 'all' };
let _soldSearchQuery = '';
let _soldSortColumn = 'sold_ts';
let _soldSortDirection = 'desc';
let _currentTaxConfig = { stcg_rate: 0.20, ltcg_rate: 0.12, threshold_days: 365 };
let _activeSoldEditEl = null;

function formatTaxPct(rate) {
    const val = Number((rate * 100).toFixed(2));
    return Number.isInteger(val) ? String(val) : String(val);
}

function updateSoldTaxLabels() {
    const stcgPct = formatTaxPct(_currentTaxConfig.stcg_rate ?? 0.20);
    const ltcgPct = formatTaxPct(_currentTaxConfig.ltcg_rate ?? 0.12);
    const threshold = Number(_currentTaxConfig.threshold_days || 365);

    const pill = document.getElementById("tax-rates-summary-pill");
    if (pill) {
        pill.textContent = `STCG ${stcgPct}% | LTCG ${ltcgPct}%`;
    }

    const stcgBtn = document.getElementById("sold-preset-stcg");
    if (stcgBtn) {
        stcgBtn.textContent = `< ${threshold} Days (STCG - ${stcgPct}%)`;
    }
    const ltcgBtn = document.getElementById("sold-preset-ltcg");
    if (ltcgBtn) {
        ltcgBtn.textContent = `≥ ${threshold} Days (LTCG - ${ltcgPct}%)`;
    }
    const m612Btn = document.getElementById("sold-preset-m6-12");
    if (m612Btn) {
        if (threshold > 181) {
            m612Btn.textContent = `181 – ${threshold - 1} Days`;
            m612Btn.style.display = "";
        } else {
            m612Btn.style.display = "none";
        }
    }
}

function initSoldStocks() {
    // 1. Quick preset buttons
    const presetBtns = document.querySelectorAll(".sold-preset-btn");
    presetBtns.forEach(btn => {
        btn.addEventListener("click", () => {
            presetBtns.forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            const filterType = btn.getAttribute("data-filter");
            _activeDaysFilter = { type: 'preset', preset: filterType };

            // Clear custom inputs when preset is chosen
            const minInput = document.getElementById("sold-filter-min-days");
            const maxInput = document.getElementById("sold-filter-max-days");
            if (minInput) minInput.value = "";
            if (maxInput) maxInput.value = "";

            applySoldFilterAndRender();
        });
    });

    // 2. Custom Range Inputs (Days Held)
    const btnApplyDays = document.getElementById("btn-apply-days-filter");
    if (btnApplyDays) {
        btnApplyDays.addEventListener("click", () => {
            const minVal = document.getElementById("sold-filter-min-days").value;
            const maxVal = document.getElementById("sold-filter-max-days").value;
            const minDays = minVal !== "" ? parseInt(minVal, 10) : null;
            const maxDays = maxVal !== "" ? parseInt(maxVal, 10) : null;

            if (minDays != null && maxDays != null && minDays > maxDays) {
                showToast("Min days cannot be greater than Max days", "warning");
                return;
            }

            presetBtns.forEach(b => b.classList.remove("active"));
            _activeDaysFilter = { type: 'custom', min: minDays, max: maxDays };
            applySoldFilterAndRender();
        });
    }

    const btnResetDays = document.getElementById("btn-reset-days-filter");
    if (btnResetDays) {
        btnResetDays.addEventListener("click", () => {
            const minInput = document.getElementById("sold-filter-min-days");
            const maxInput = document.getElementById("sold-filter-max-days");
            if (minInput) minInput.value = "";
            if (maxInput) maxInput.value = "";

            presetBtns.forEach(b => b.classList.remove("active"));
            const allBtn = document.querySelector(".sold-preset-btn[data-filter='all']");
            if (allBtn) allBtn.classList.add("active");

            _activeDaysFilter = { type: 'all' };
            applySoldFilterAndRender();
        });
    }

    // 3. Search box
    const searchInput = document.getElementById("sold-search-input");
    if (searchInput) {
        searchInput.addEventListener("input", (e) => {
            _soldSearchQuery = e.target.value.trim().toLowerCase();
            applySoldFilterAndRender();
        });
    }

    // 4. Refresh button
    const btnRefresh = document.getElementById("btn-refresh-sold-history");
    if (btnRefresh) {
        btnRefresh.addEventListener("click", () => {
            fetchAndRenderSoldStocks();
        });
    }

    // 5. Tax Config Modal Wiring
    const btnOpenTax = document.getElementById("btn-open-tax-config");
    const taxModal = document.getElementById("tax-config-modal");
    const btnCloseTax = document.getElementById("btn-close-tax-modal");
    const btnCancelTax = document.getElementById("btn-cancel-tax-modal");
    const taxForm = document.getElementById("tax-config-form");

    if (btnOpenTax && taxModal) {
        btnOpenTax.addEventListener("click", () => {
            document.getElementById("tax-stcg-rate").value = (_currentTaxConfig.stcg_rate * 100).toFixed(1);
            document.getElementById("tax-ltcg-rate").value = (_currentTaxConfig.ltcg_rate * 100).toFixed(1);
            document.getElementById("tax-threshold-days").value = _currentTaxConfig.threshold_days || 365;
            taxModal.classList.remove("hidden");
        });
    }

    const closeTaxModal = () => {
        if (taxModal) taxModal.classList.add("hidden");
    };

    if (btnCloseTax) btnCloseTax.addEventListener("click", closeTaxModal);
    if (btnCancelTax) btnCancelTax.addEventListener("click", closeTaxModal);

    if (taxForm) {
        taxForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const stcgInput = parseFloat(document.getElementById("tax-stcg-rate").value);
            const ltcgInput = parseFloat(document.getElementById("tax-ltcg-rate").value);
            const thresholdInput = parseInt(document.getElementById("tax-threshold-days").value, 10);

            if (isNaN(stcgInput) || isNaN(ltcgInput) || isNaN(thresholdInput)) {
                showToast("Please enter valid numeric tax rates", "warning");
                return;
            }

            try {
                const response = await fetch("/api/tax-config", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        stcg_rate: stcgInput / 100,
                        ltcg_rate: ltcgInput / 100,
                        threshold_days: thresholdInput
                    })
                });

                if (!response.ok) {
                    const err = await response.json();
                    throw new Error(err.detail || "Failed to update tax rates");
                }

                _currentTaxConfig = await response.json();
                updateSoldTaxLabels();
                closeTaxModal();
                showToast("Tax configuration updated successfully!", "success");
                fetchAndRenderSoldStocks();
            } catch (err) {
                showToast("Error updating tax configuration: " + err.message, "error");
            }
        });
    }

    // 5b. Edit Sold Stock Modal Wiring
    initEditSoldStockModal();

    // 6. Table Sorting
    const sortHeaders = document.querySelectorAll("[data-sold-sort]");
    sortHeaders.forEach(th => {
        th.addEventListener("click", () => {
            const col = th.getAttribute("data-sold-sort");
            if (_soldSortColumn === col) {
                _soldSortDirection = _soldSortDirection === "asc" ? "desc" : "asc";
            } else {
                _soldSortColumn = col;
                _soldSortDirection = col === "company_name" ? "asc" : "desc";
            }

            // Update header icons
            sortHeaders.forEach(h => {
                const icon = h.querySelector("i");
                if (icon) {
                    if (h === th) {
                        icon.className = _soldSortDirection === "asc" ? "fa-solid fa-sort-up" : "fa-solid fa-sort-down";
                    } else {
                        icon.className = "fa-solid fa-sort";
                    }
                }
            });

            applySoldFilterAndRender();
        });
    });
}

async function fetchAndRenderSoldStocks() {
    try {
        const [stocksRes, taxRes] = await Promise.all([
            fetch("/api/stocks/history/sold"),
            fetch("/api/tax-config")
        ]);

        if (taxRes.ok) {
            _currentTaxConfig = await taxRes.json();
            updateSoldTaxLabels();
        }

        if (stocksRes.ok) {
            _soldStocksData = await stocksRes.json();
            applySoldFilterAndRender();
        }
    } catch (error) {
        console.error("Error fetching sold stocks history:", error);
        showToast("Failed to load sold stocks history: " + error.message, "error");
    }
}

function applySoldFilterAndRender() {
    let filtered = [..._soldStocksData];
    const threshold = _currentTaxConfig.threshold_days || 365;

    // 1. Days Held filter
    if (_activeDaysFilter.type === 'preset') {
        const p = _activeDaysFilter.preset;
        if (p === 'stcg') {
            filtered = filtered.filter(s => (s.days_held || 0) < threshold);
        } else if (p === 'ltcg') {
            filtered = filtered.filter(s => (s.days_held || 0) >= threshold);
        } else if (p === 'under30') {
            filtered = filtered.filter(s => (s.days_held || 0) < 30);
        } else if (p === 'm1-6') {
            filtered = filtered.filter(s => (s.days_held || 0) >= 30 && (s.days_held || 0) <= 180);
        } else if (p === 'm6-12') {
            filtered = filtered.filter(s => (s.days_held || 0) > 180 && (s.days_held || 0) < threshold);
        }
    } else if (_activeDaysFilter.type === 'custom') {
        const { min, max } = _activeDaysFilter;
        if (min != null) {
            filtered = filtered.filter(s => (s.days_held || 0) >= min);
        }
        if (max != null) {
            filtered = filtered.filter(s => (s.days_held || 0) <= max);
        }
    }

    // 2. Search query filter
    if (_soldSearchQuery) {
        filtered = filtered.filter(s => {
            const name = (s.company_name || '').toLowerCase();
            const code = (s.stock_code || '').toLowerCase();
            const symbol = (s.symbol || '').toLowerCase();
            return name.includes(_soldSearchQuery) || code.includes(_soldSearchQuery) || symbol.includes(_soldSearchQuery);
        });
    }

    // 3. Sorting
    const numericSoldCols = new Set(['sold_ts', 'quantity', 'days_held', 'gross_gain', 'real_gain']);
    filtered.sort((a, b) => {
        if (numericSoldCols.has(_soldSortColumn)) {
            const numA = Number(a[_soldSortColumn] ?? 0);
            const numB = Number(b[_soldSortColumn] ?? 0);
            return _soldSortDirection === 'asc' ? numA - numB : numB - numA;
        }
        const strA = String(a[_soldSortColumn] ?? '');
        const strB = String(b[_soldSortColumn] ?? '');
        const cmp = strA.localeCompare(strB);
        if (cmp !== 0) {
            return _soldSortDirection === 'asc' ? cmp : -cmp;
        }
        // Tie-break by sold_ts (newest first)
        return Number(b.sold_ts ?? 0) - Number(a.sold_ts ?? 0);
    });

    // 4. Update Summary KPI Cards
    updateSoldSummaryCards(filtered);

    // 5. Update Status Text
    const statusEl = document.getElementById("sold-filter-status");
    if (statusEl) {
        if (_soldStocksData.length === 0) {
            statusEl.textContent = "0 sold stocks recorded";
        } else {
            statusEl.textContent = `Showing ${filtered.length} of ${_soldStocksData.length} sold stocks`;
        }
    }

    // 6. Render rows or empty state
    renderSoldTable(filtered);
}

function updateSoldSummaryCards(items) {
    const totalCount = items.length;
    const totalInvested = items.reduce((sum, s) => sum + (parseFloat(s.investment_value) || 0), 0);
    const totalValue = items.reduce((sum, s) => sum + (parseFloat(s.selling_value) || 0), 0);
    const totalGrossGain = items.reduce((sum, s) => sum + (parseFloat(s.gross_gain) || 0), 0);
    const totalTax = items.reduce((sum, s) => sum + (parseFloat(s.tax_deducted) || 0), 0);
    const totalRealGain = items.reduce((sum, s) => sum + (parseFloat(s.real_gain) || 0), 0);

    const grossGainPct = totalInvested > 0 ? (totalGrossGain / totalInvested * 100) : 0.0;
    const realGainPct = totalInvested > 0 ? (totalRealGain / totalInvested * 100) : 0.0;

    const countEl = document.getElementById("sold-count-badge");
    const investedEl = document.getElementById("sold-total-invested");
    const valueEl = document.getElementById("sold-total-value");
    const grossEl = document.getElementById("sold-gross-gain");
    const grossPctEl = document.getElementById("sold-gross-gain-pct");
    const taxEl = document.getElementById("sold-total-tax");
    const realEl = document.getElementById("sold-real-gain");
    const realSubEl = document.getElementById("sold-real-gain-sub");

    const fmtInr = (n) => "₹" + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    if (countEl) countEl.textContent = `${totalCount} ${totalCount === 1 ? 'Lot' : 'Lots'}`;
    if (investedEl) investedEl.textContent = fmtInr(totalInvested);
    if (valueEl) valueEl.textContent = fmtInr(totalValue);

    if (grossEl) {
        grossEl.textContent = (totalGrossGain < 0 ? "-" : "+") + fmtInr(totalGrossGain);
        grossEl.style.color = totalGrossGain >= 0 ? "var(--success)" : "var(--danger)";
    }
    if (grossPctEl) {
        grossPctEl.textContent = `(${totalGrossGain >= 0 ? '+' : ''}${grossGainPct.toFixed(2)}%)`;
        grossPctEl.style.color = totalGrossGain >= 0 ? "var(--success)" : "var(--danger)";
    }

    if (taxEl) taxEl.textContent = fmtInr(totalTax);

    if (realEl) {
        realEl.textContent = (totalRealGain < 0 ? "-" : "+") + fmtInr(totalRealGain);
        realEl.style.color = totalRealGain >= 0 ? "var(--success)" : "var(--danger)";
    }
    if (realSubEl) {
        realSubEl.textContent = `${totalRealGain >= 0 ? '+' : ''}${realGainPct.toFixed(2)}% net post-tax`;
        realSubEl.style.color = totalRealGain >= 0 ? "var(--success)" : "var(--danger)";
    }
}

function renderSoldTable(items) {
    const tbody = document.getElementById("sold-table-body");
    const emptyState = document.getElementById("sold-empty-state");
    const emptyMsg = document.getElementById("sold-empty-message");

    if (!tbody) return;
    _activeSoldEditEl = null;
    tbody.innerHTML = "";

    if (items.length === 0) {
        if (emptyState) {
            emptyState.classList.remove("hidden");
            if (_soldStocksData.length === 0) {
                if (emptyMsg) emptyMsg.textContent = "When you delete stocks from your active portfolio, their records and holding performance will appear here automatically.";
            } else {
                if (emptyMsg) emptyMsg.textContent = "No sold stocks match the selected holding period range or search criteria. Try selecting 'Show All' or clearing the custom filter.";
            }
        }
        return;
    }

    if (emptyState) emptyState.classList.add("hidden");

    const fmtInr = (n) => "₹" + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const formatDateStr = (dateStr) => {
        if (!dateStr || ["nan", "none", "", "nat"].includes(String(dateStr).toLowerCase().trim())) return "—";
        try {
            const clean = String(dateStr).split("T")[0];
            const [y, m, d] = clean.split("-");
            if (y && m && d) {
                const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
                const mIdx = parseInt(m, 10) - 1;
                if (mIdx >= 0 && mIdx < 12) {
                    return `${parseInt(d, 10)} ${months[mIdx]} ${y}`;
                }
            }
            return clean;
        } catch {
            return dateStr;
        }
    };

    const thresholdDays = Number(_currentTaxConfig.threshold_days || 365);

    items.forEach((stock, idx) => {
        const tr = document.createElement("tr");
        tr.setAttribute("data-sold-id", stock.id);

        const grossGainVal = Number(stock.gross_gain || 0);
        const grossGainPct = Number(stock.gross_gain_pct || 0);
        const realGainVal = Number(stock.real_gain || 0);
        const taxDeductedVal = Number(stock.tax_deducted || 0);
        const buyPriceVal = Number(stock.buying_price || 0);
        const sellPriceVal = Number(stock.selling_price || 0);
        const qtyVal = Number(stock.quantity || 0);
        const daysHeldVal = Number(stock.days_held || 0);

        const grossPositive = grossGainVal >= 0;
        const realPositive = realGainVal >= 0;

        const grossClass = grossPositive ? "positive" : "negative";
        const realClass = realPositive ? "positive" : "negative";

        const grossPrefix = grossGainVal < 0 ? "-" : "+";
        const realPrefix = realGainVal < 0 ? "-" : "+";

        const effectiveTaxRate = stock.tax_rate != null ? Number(stock.tax_rate) : (stock.tax_type === 'LTCG' ? (_currentTaxConfig.ltcg_rate ?? 0.12) : (_currentTaxConfig.stcg_rate ?? 0.20));
        const taxRatePct = formatTaxPct(effectiveTaxRate);
        const isStcg = (stock.tax_type || '').toUpperCase() === 'STCG' || daysHeldVal < thresholdDays;

        const taxBadge = isStcg
            ? `<span class="tax-badge tax-badge-stcg" title="Short-Term Capital Gain (&lt; ${thresholdDays} days): ${taxRatePct}% tax deduction on gain"><i class="fa-solid fa-hourglass-half"></i> STCG (${taxRatePct}%)</span>`
            : `<span class="tax-badge tax-badge-ltcg" title="Long-Term Capital Gain (≥ ${thresholdDays} days): ${taxRatePct}% tax deduction on gain"><i class="fa-solid fa-calendar-check"></i> LTCG (${taxRatePct}%)</span>`;

        const buyDateDisplay = formatDateStr(stock.buy_date);
        const soldDateDisplay = formatDateStr(stock.sold_date);

        // Required columns: Stock Name, Total Holding Period, Gross Gain, Real Gain (Net after Tax)
        tr.innerHTML = `
            <td class="text-center col-seq">${idx + 1}</td>
            <td>
                <div class="stock-name-cell">
                    <strong>${stock.company_name || stock.stock_code}</strong>
                    <div style="display: flex; gap: 0.4rem; align-items: center; margin-top: 0.15rem;">
                        <span class="stock-code-pill">${stock.stock_code}</span>
                        <span class="exchange-text">${stock.exchange || 'NSE'}</span>
                        ${stock.tag ? `<span class="tag-pill" style="font-size: 0.7rem; padding: 1px 6px;">${stock.tag}</span>` : ''}
                    </div>
                </div>
            </td>
            <td class="text-center">
                <div style="font-size: 0.85rem; font-weight: 500;">${soldDateDisplay}</div>
                <div class="date-range-sub"><i class="fa-solid fa-cart-shopping" style="font-size: 0.7rem;"></i> Bought: ${buyDateDisplay}</div>
            </td>
            <td class="text-right">
                <div style="font-weight: 600;">
                    <span class="sold-inline-editable" data-id="${stock.id}" data-field="quantity" data-value="${qtyVal}" title="Click to edit quantity">
                        <span>Qty: ${qtyVal}</span>
                        <i class="fa-solid fa-pen-to-square edit-pencil"></i>
                    </span>
                </div>
                <div class="prices-qty-sub sold-price-group">
                    <span class="sold-inline-editable" data-id="${stock.id}" data-field="buying_price" data-value="${buyPriceVal}" title="Click to edit buy price">
                        <span>Buy: ₹${buyPriceVal.toFixed(2)}</span>
                        <i class="fa-solid fa-pen-to-square edit-pencil"></i>
                    </span>
                    <span>&bull;</span>
                    <span class="sold-inline-editable" data-id="${stock.id}" data-field="selling_price" data-value="${sellPriceVal}" title="Click to edit sell price">
                        <span>Sell: ₹${sellPriceVal.toFixed(2)}</span>
                        <i class="fa-solid fa-pen-to-square edit-pencil"></i>
                    </span>
                </div>
            </td>
            <td class="text-center">
                <div class="holding-period-cell">
                    <span class="holding-period-text">${stock.holding_period_formatted || '(0 Years, 0 Months, 0 Days)'}</span>
                    <span class="badge-days sold-inline-editable" data-id="${stock.id}" data-field="days_held" data-value="${daysHeldVal}" title="Click to edit holding days">
                        <i class="fa-solid fa-clock"></i> ${daysHeldVal} ${daysHeldVal === 1 ? 'day' : 'days'}
                        <i class="fa-solid fa-pen-to-square edit-pencil"></i>
                    </span>
                </div>
            </td>
            <td class="text-center">
                ${taxBadge}
            </td>
            <td class="text-right ${grossClass}">
                <div style="font-weight: 700;">${grossPrefix}${fmtInr(grossGainVal)}</div>
                <div style="font-size: 0.78rem; margin-top: 0.15rem;">${grossGainPct >= 0 ? '+' : ''}${grossGainPct.toFixed(2)}%</div>
            </td>
            <td class="text-right ${realClass}" style="background: rgba(16, 185, 129, 0.04);">
                <div class="real-gain-cell">
                    <div style="font-weight: 700; font-size: 1.02rem;">${realPrefix}${fmtInr(realGainVal)}</div>
                    <div class="tax-deducted-sub">${taxDeductedVal > 0 ? 'Tax: -' + fmtInr(taxDeductedVal) : 'No tax deduction'}</div>
                </div>
            </td>
            <td class="text-center">
                <div class="sold-actions-cell">
                    <button class="btn-icon-action btn-edit-sold" data-id="${stock.id}" title="Edit buy/sell price, qty & holding days">
                        <i class="fa-solid fa-pen-to-square"></i>
                    </button>
                    <button class="btn-icon-action btn-restore" data-id="${stock.id}" data-symbol="${stock.symbol}" title="Restore stock back to active portfolio">
                        <i class="fa-solid fa-arrow-rotate-left"></i>
                    </button>
                    <button class="btn-icon-action btn-delete-perm" data-id="${stock.id}" data-symbol="${stock.symbol}" title="Permanently delete from history">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            </td>
        `;

        // Wire inline editing for buy price, sell price, qty, and holding days
        tr.querySelectorAll(".sold-inline-editable").forEach(el => {
            el.addEventListener("click", (e) => {
                if (e.target.closest(".inline-edit-btn") || e.target.closest(".inline-edit-input")) return;
                e.stopPropagation();
                activateSoldInlineEdit(el);
            });
        });

        // Wire action buttons
        const btnEdit = tr.querySelector(".btn-edit-sold");
        if (btnEdit) {
            btnEdit.addEventListener("click", (e) => {
                e.stopPropagation();
                openEditSoldStockModal(btnEdit.getAttribute("data-id"));
            });
        }

        const btnRestore = tr.querySelector(".btn-restore");
        if (btnRestore) {
            btnRestore.addEventListener("click", async (e) => {
                e.stopPropagation();
                const id = btnRestore.getAttribute("data-id");
                const sym = btnRestore.getAttribute("data-symbol");
                if (confirm(`Restore '${sym}' back to your active portfolio?`)) {
                    await handleRestoreSoldStock(id, sym);
                }
            });
        }

        const btnDel = tr.querySelector(".btn-delete-perm");
        if (btnDel) {
            btnDel.addEventListener("click", async (e) => {
                e.stopPropagation();
                const id = btnDel.getAttribute("data-id");
                const sym = btnDel.getAttribute("data-symbol");
                if (confirm(`Permanently remove '${sym}' historical record? This cannot be undone.`)) {
                    await handlePermanentDeleteSoldStock(id, sym);
                }
            });
        }

        tbody.appendChild(tr);
    });
}

function activateSoldInlineEdit(el) {
    if (el.classList.contains("editing")) return;

    if (_activeSoldEditEl && _activeSoldEditEl !== el) {
        cancelSoldInlineEdit(_activeSoldEditEl);
    }

    const itemId = el.getAttribute("data-id");
    const field = el.getAttribute("data-field"); // buying_price | selling_price | quantity | days_held
    const originalVal = Number(el.getAttribute("data-value") || 0);
    const isDays = field === "days_held";
    const originalHtml = el.innerHTML;
    el.dataset.originalHtml = originalHtml;

    const input = document.createElement("input");
    input.type = "number";
    input.className = "inline-edit-input";
    input.value = isDays ? String(Math.round(originalVal)) : String(originalVal);
    input.step = isDays ? "1" : "any";
    input.min = isDays ? "0" : "0.0001";

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "inline-edit-btn save";
    saveBtn.innerHTML = '<i class="fa-solid fa-check"></i>';
    saveBtn.title = "Save";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "inline-edit-btn cancel";
    cancelBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    cancelBtn.title = "Cancel";

    const wrapper = document.createElement("div");
    wrapper.className = "inline-edit-wrapper";
    wrapper.appendChild(input);
    wrapper.appendChild(saveBtn);
    wrapper.appendChild(cancelBtn);

    el.innerHTML = "";
    el.appendChild(wrapper);
    el.classList.add("editing");
    _activeSoldEditEl = el;

    input.focus();
    input.select();

    const commit = async () => {
        const raw = input.value.trim();
        const parsed = isDays ? parseInt(raw, 10) : parseFloat(raw);
        const invalid = raw === "" || isNaN(parsed) || (isDays ? (parsed < 0 || !Number.isInteger(Number(raw))) : parsed <= 0);
        if (invalid) {
            input.classList.add("input-error");
            setTimeout(() => input.classList.remove("input-error"), 400);
            showToast(isDays ? "Holding days must be a non-negative whole number" : "Value must be greater than 0", "warning");
            return;
        }

        if (parsed === originalVal) {
            cancelSoldInlineEdit(el);
            return;
        }

        const record = _soldStocksData.find(s => s.id === itemId);
        if (!record) {
            cancelSoldInlineEdit(el);
            return;
        }

        const payload = {
            buying_price: Number(record.buying_price),
            selling_price: Number(record.selling_price),
            quantity: Number(record.quantity),
            sold_date: record.sold_date || null,
            buy_date: record.buy_date || null,
        };
        if (isDays) {
            payload.days_held = parsed;
        } else {
            payload[field] = parsed;
        }

        saveBtn.disabled = true;
        cancelBtn.disabled = true;
        input.disabled = true;

        try {
            const updated = await saveSoldStockUpdate(itemId, payload);
            if (updated) {
                _activeSoldEditEl = null;
            }
        } catch (err) {
            saveBtn.disabled = false;
            cancelBtn.disabled = false;
            input.disabled = false;
            input.focus();
        }
    };

    saveBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        commit();
    });
    cancelBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        cancelSoldInlineEdit(el);
    });
    input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            commit();
        } else if (e.key === "Escape") {
            e.preventDefault();
            cancelSoldInlineEdit(el);
        }
    });
}

function cancelSoldInlineEdit(el) {
    if (!el) return;
    if (el.dataset.originalHtml !== undefined) {
        el.innerHTML = el.dataset.originalHtml;
    }
    el.classList.remove("editing");
    if (_activeSoldEditEl === el) {
        _activeSoldEditEl = null;
    }
}

function _addDaysIso(isoDateStr, deltaDays) {
    const clean = String(isoDateStr || "").split("T")[0];
    const [y, m, d] = clean.split("-").map(Number);
    if (!y || !m || !d) return null;
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + deltaDays);
    return dt.toISOString().split("T")[0];
}

function _diffDaysIso(startIso, endIso) {
    const s = String(startIso || "").split("T")[0].split("-").map(Number);
    const e = String(endIso || "").split("T")[0].split("-").map(Number);
    if (s.length !== 3 || e.length !== 3 || s.some(isNaN) || e.some(isNaN)) return null;
    const ds = Date.UTC(s[0], s[1] - 1, s[2]);
    const de = Date.UTC(e[0], e[1] - 1, e[2]);
    return Math.round((de - ds) / 86400000);
}

function updateEditSoldModalPreview() {
    const buyPrice = parseFloat(document.getElementById("edit-sold-buy-price")?.value) || 0;
    const sellPrice = parseFloat(document.getElementById("edit-sold-sell-price")?.value) || 0;
    const qty = parseFloat(document.getElementById("edit-sold-qty")?.value) || 0;
    const daysVal = parseInt(document.getElementById("edit-sold-holding-days")?.value, 10);
    const daysHeld = isNaN(daysVal) ? 0 : Math.max(0, daysVal);

    const threshold = Number(_currentTaxConfig.threshold_days || 365);
    const isStcg = daysHeld < threshold;
    const rate = isStcg ? Number(_currentTaxConfig.stcg_rate ?? 0.20) : Number(_currentTaxConfig.ltcg_rate ?? 0.12);
    const grossGain = (sellPrice - buyPrice) * qty;
    const taxDeducted = grossGain > 0 ? grossGain * rate : 0;
    const realGain = grossGain - taxDeducted;

    const fmtInr = (n) => "₹" + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const grossEl = document.getElementById("preview-sold-gross");
    const typeEl = document.getElementById("preview-sold-tax-type");
    const taxEl = document.getElementById("preview-sold-tax");
    const realEl = document.getElementById("preview-sold-real");

    if (grossEl) {
        grossEl.textContent = (grossGain < 0 ? "-" : "+") + fmtInr(grossGain);
        grossEl.style.color = grossGain >= 0 ? "var(--success)" : "var(--danger)";
    }
    if (typeEl) {
        typeEl.textContent = `${isStcg ? "STCG" : "LTCG"} (${formatTaxPct(rate)}%)`;
        typeEl.style.color = isStcg ? "var(--warning)" : "var(--success)";
    }
    if (taxEl) {
        taxEl.textContent = taxDeducted > 0 ? "-" + fmtInr(taxDeducted) : "₹0.00";
        taxEl.style.color = taxDeducted > 0 ? "var(--danger)" : "var(--text-muted)";
    }
    if (realEl) {
        realEl.textContent = (realGain < 0 ? "-" : "+") + fmtInr(realGain);
        realEl.style.color = realGain >= 0 ? "var(--success)" : "var(--danger)";
    }
}

function openEditSoldStockModal(itemId) {
    const record = _soldStocksData.find(s => s.id === itemId);
    if (!record) return;

    const modal = document.getElementById("edit-sold-stock-modal");
    if (!modal) return;

    document.getElementById("edit-sold-id").value = record.id;
    document.getElementById("edit-sold-company-label").textContent = record.company_name || record.stock_code;
    document.getElementById("edit-sold-code-badge").textContent = `${record.stock_code || ''} (${record.exchange || 'NSE'})`;
    document.getElementById("edit-sold-buy-price").value = Number(record.buying_price || 0);
    document.getElementById("edit-sold-sell-price").value = Number(record.selling_price || 0);
    document.getElementById("edit-sold-qty").value = Number(record.quantity || 0);
    document.getElementById("edit-sold-holding-days").value = Number(record.days_held || 0);
    document.getElementById("edit-sold-buy-date").value = String(record.buy_date || "").split("T")[0];
    document.getElementById("edit-sold-sold-date").value = String(record.sold_date || "").split("T")[0];

    updateEditSoldModalPreview();
    modal.classList.remove("hidden");
}

function closeEditSoldStockModal() {
    const modal = document.getElementById("edit-sold-stock-modal");
    if (modal) modal.classList.add("hidden");
}

function initEditSoldStockModal() {
    const modal = document.getElementById("edit-sold-stock-modal");
    const form = document.getElementById("edit-sold-stock-form");
    const btnClose = document.getElementById("btn-close-edit-sold-modal");
    const btnCancel = document.getElementById("btn-cancel-edit-sold-modal");

    if (!modal || !form) return;

    if (btnClose) btnClose.addEventListener("click", closeEditSoldStockModal);
    if (btnCancel) btnCancel.addEventListener("click", closeEditSoldStockModal);

    const buyPriceInput = document.getElementById("edit-sold-buy-price");
    const sellPriceInput = document.getElementById("edit-sold-sell-price");
    const qtyInput = document.getElementById("edit-sold-qty");
    const daysInput = document.getElementById("edit-sold-holding-days");
    const buyDateInput = document.getElementById("edit-sold-buy-date");
    const soldDateInput = document.getElementById("edit-sold-sold-date");

    // Price / Qty updates live preview
    [buyPriceInput, sellPriceInput, qtyInput].forEach(el => {
        el?.addEventListener("input", updateEditSoldModalPreview);
    });

    // Holding days changes -> recalculate buy date from sold date
    daysInput?.addEventListener("input", () => {
        const d = parseInt(daysInput.value, 10);
        const soldVal = soldDateInput?.value;
        if (!isNaN(d) && d >= 0 && soldVal) {
            const newBuy = _addDaysIso(soldVal, -d);
            if (newBuy && buyDateInput) buyDateInput.value = newBuy;
        }
        updateEditSoldModalPreview();
    });

    // Buy date or Sold date changes -> recalculate holding days
    const syncDaysFromDates = () => {
        const diff = _diffDaysIso(buyDateInput?.value, soldDateInput?.value);
        if (diff !== null && daysInput) {
            daysInput.value = diff >= 0 ? String(diff) : "0";
        }
        updateEditSoldModalPreview();
    };
    buyDateInput?.addEventListener("change", syncDaysFromDates);
    soldDateInput?.addEventListener("change", syncDaysFromDates);

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const itemId = document.getElementById("edit-sold-id").value;
        const buyingPrice = parseFloat(buyPriceInput.value);
        const sellingPrice = parseFloat(sellPriceInput.value);
        const quantity = parseFloat(qtyInput.value);
        const daysHeld = parseInt(daysInput.value, 10);
        const buyDate = buyDateInput.value;
        const soldDate = soldDateInput.value;

        if (isNaN(buyingPrice) || buyingPrice <= 0 || isNaN(sellingPrice) || sellingPrice <= 0 || isNaN(quantity) || quantity <= 0) {
            showToast("Buy price, sell price, and quantity must be greater than 0", "warning");
            return;
        }
        if (isNaN(daysHeld) || daysHeld < 0) {
            showToast("Holding days must be 0 or greater", "warning");
            return;
        }
        if (buyDate && soldDate && buyDate > soldDate) {
            showToast("Buy date cannot be after sold date", "warning");
            return;
        }

        const saveBtn = document.getElementById("btn-save-edit-sold-modal");
        const origText = saveBtn.textContent;
        saveBtn.disabled = true;
        saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';

        try {
            const updated = await saveSoldStockUpdate(itemId, {
                buying_price: buyingPrice,
                selling_price: sellingPrice,
                quantity: quantity,
                days_held: daysHeld,
                buy_date: buyDate || null,
                sold_date: soldDate || null
            });
            if (updated) {
                closeEditSoldStockModal();
            }
        } finally {
            saveBtn.disabled = false;
            saveBtn.textContent = origText;
        }
    });
}

async function saveSoldStockUpdate(itemId, payload) {
    try {
        const response = await fetch(`/api/stocks/history/sold/${encodeURIComponent(itemId)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.detail || "Failed to update sold stock record");
        }
        const updated = await response.json();
        const idx = _soldStocksData.findIndex(s => s.id === itemId);
        if (idx !== -1) {
            _soldStocksData[idx] = updated;
        } else {
            _soldStocksData.push(updated);
        }
        applySoldFilterAndRender();
        showToast(`Updated ${updated.symbol || updated.stock_code} sold record`, "success");
        return updated;
    } catch (err) {
        showToast("Error updating sold record: " + err.message, "error");
        throw err;
    }
}

async function handleRestoreSoldStock(itemId, symbol) {
    try {
        const response = await fetch(`/api/stocks/history/sold/${encodeURIComponent(itemId)}/restore`, {
            method: "POST"
        });
        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.detail || "Failed to restore stock");
        }
        showToast(`Restored ${symbol} to active portfolio`, "success");
        fetchAndRenderStocks();
        fetchAndRenderSoldStocks();
    } catch (err) {
        showToast("Error restoring stock: " + err.message, "error");
    }
}

async function handlePermanentDeleteSoldStock(itemId, symbol) {
    try {
        const response = await fetch(`/api/stocks/history/sold/${encodeURIComponent(itemId)}`, {
            method: "DELETE"
        });
        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.detail || "Failed to delete record");
        }
        showToast(`Permanently deleted ${symbol} historical record`, "success");
        fetchAndRenderSoldStocks();
    } catch (err) {
        showToast("Error deleting record: " + err.message, "error");
    }
}

