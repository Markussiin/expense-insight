import {
  buildInsights,
  createBudget,
  createCategory,
  createRule,
  DEFAULT_STATE,
  formatMoney,
  importTransactionsFromCsv,
  normalizeState,
  sampleState
} from "./core.js";
import { clearState, exportState, importState, loadState, saveState } from "./storage.js";

const els = {
  tabs: [...document.querySelectorAll(".tab")],
  views: [...document.querySelectorAll(".view")],
  viewTitle: document.querySelector("#viewTitle"),
  monthSelect: document.querySelector("#monthSelect"),
  categoryFilter: document.querySelector("#categoryFilter"),
  searchInput: document.querySelector("#searchInput"),
  metricGrid: document.querySelector("#metricGrid"),
  cashFlowLabel: document.querySelector("#cashFlowLabel"),
  cashFlowChart: document.querySelector("#cashFlowChart"),
  categoryChart: document.querySelector("#categoryChart"),
  budgetWatch: document.querySelector("#budgetWatch"),
  anomalyList: document.querySelector("#anomalyList"),
  csvText: document.querySelector("#csvText"),
  parseCsv: document.querySelector("#parseCsv"),
  sampleCsv: document.querySelector("#sampleCsv"),
  commitImport: document.querySelector("#commitImport"),
  importPreview: document.querySelector("#importPreview"),
  transactionTable: document.querySelector("#transactionTable"),
  clearTransactions: document.querySelector("#clearTransactions"),
  ruleForm: document.querySelector("#ruleForm"),
  ruleCategory: document.querySelector("#ruleForm [name='categoryId']"),
  ruleList: document.querySelector("#ruleList"),
  budgetForm: document.querySelector("#budgetForm"),
  budgetCategory: document.querySelector("#budgetForm [name='categoryId']"),
  budgetList: document.querySelector("#budgetList"),
  categoryForm: document.querySelector("#categoryForm"),
  loadSample: document.querySelector("#loadSample"),
  exportState: document.querySelector("#exportState"),
  importState: document.querySelector("#importState"),
  resetData: document.querySelector("#resetData")
};

let state = loadState();
let currentView = "dashboard";
let pendingImport = [];
let sampleCsvCache = "";

initialize();

function initialize() {
  bindEvents();
  render();
}

function bindEvents() {
  els.tabs.forEach((tab) => tab.addEventListener("click", () => switchView(tab.dataset.view)));
  [els.monthSelect, els.categoryFilter].forEach((select) => select.addEventListener("change", render));
  els.searchInput.addEventListener("input", render);

  els.sampleCsv.addEventListener("click", async () => {
    els.csvText.value = await getSampleCsv();
    previewCsv();
  });

  els.parseCsv.addEventListener("click", previewCsv);
  els.commitImport.addEventListener("click", () => {
    state.transactions = [...state.transactions, ...pendingImport];
    pendingImport = [];
    els.commitImport.disabled = true;
    els.csvText.value = "";
    persistAndRender();
    switchView("dashboard");
  });

  els.loadSample.addEventListener("click", async () => {
    state = sampleState(await getSampleCsv());
    persistAndRender();
  });

  els.clearTransactions.addEventListener("click", () => {
    if (confirm("Clear all imported transactions?")) {
      state.transactions = [];
      persistAndRender();
    }
  });

  els.ruleForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(els.ruleForm));
    state.rules.push(createRule(data));
    state.transactions = recategorizeTransactions(state);
    els.ruleForm.reset();
    persistAndRender();
  });

  els.budgetForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const budget = createBudget(Object.fromEntries(new FormData(els.budgetForm)));
    state.budgets = [...state.budgets.filter((item) => item.categoryId !== budget.categoryId), budget];
    els.budgetForm.reset();
    persistAndRender();
  });

  els.categoryForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const category = createCategory(Object.fromEntries(new FormData(els.categoryForm)));
    state.categories.push(category);
    els.categoryForm.reset();
    els.categoryForm.querySelector("[name='color']").value = "#2563eb";
    persistAndRender();
  });

  els.exportState.addEventListener("click", () => {
    const blob = new Blob([exportState(state)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "expense-insight-state.json";
    link.click();
    URL.revokeObjectURL(url);
  });

  els.importState.addEventListener("change", async () => {
    const file = els.importState.files[0];
    if (!file) {
      return;
    }
    state = importState(await file.text());
    els.importState.value = "";
    persistAndRender();
  });

  els.resetData.addEventListener("click", () => {
    if (confirm("Reset all app data?")) {
      clearState();
      state = normalizeState(DEFAULT_STATE);
      persistAndRender();
    }
  });
}

function switchView(view) {
  currentView = view;
  els.tabs.forEach((tab) => tab.classList.toggle("is-active", tab.dataset.view === view));
  els.views.forEach((panel) => panel.classList.toggle("is-active", panel.id === `${view}View`));
  els.viewTitle.textContent = view[0].toUpperCase() + view.slice(1);
  render();
}

function persistAndRender() {
  saveState(state);
  render();
}

function render() {
  renderSelectors();
  if (currentView === "dashboard") {
    renderDashboard();
  } else if (currentView === "transactions") {
    renderTransactions();
  } else if (currentView === "rules") {
    renderRules();
  } else if (currentView === "budgets") {
    renderBudgets();
  }
}

function renderSelectors() {
  const insights = buildInsights(state);
  const months = insights.months.length > 0 ? insights.months : [insights.selectedMonth];
  const currentMonth = els.monthSelect.value || insights.selectedMonth;
  els.monthSelect.innerHTML = months.map((month) => `<option value="${month}">${month}</option>`).join("");
  els.monthSelect.value = months.includes(currentMonth) ? currentMonth : months.at(-1);

  const categoryOptions = state.categories.map((category) => `<option value="${category.id}">${escapeHtml(category.name)}</option>`).join("");
  const filterValue = els.categoryFilter.value || "all";
  els.categoryFilter.innerHTML = `<option value="all">All categories</option>${categoryOptions}`;
  els.categoryFilter.value = [...els.categoryFilter.options].some((option) => option.value === filterValue) ? filterValue : "all";
  els.ruleCategory.innerHTML = categoryOptions;
  els.budgetCategory.innerHTML = state.categories
    .filter((category) => category.kind !== "income")
    .map((category) => `<option value="${category.id}">${escapeHtml(category.name)}</option>`)
    .join("");
}

function renderDashboard() {
  const insights = currentInsights();
  els.cashFlowLabel.textContent = insights.selectedMonth;
  els.metricGrid.innerHTML = [
    metric("Income", formatMoney(insights.metrics.income, state.settings.currency), `${insights.metrics.transactionCount} transactions`),
    metric("Expenses", formatMoney(insights.metrics.expenses, state.settings.currency), "cash out"),
    metric("Net", formatMoney(insights.metrics.net, state.settings.currency), `${insights.metrics.savingsRate}% savings rate`),
    metric("Recurring", String(insights.recurring.length), "repeating merchants")
  ].join("");

  drawCashFlowChart(els.cashFlowChart, insights.cashFlow, state.settings.currency);
  drawCategoryChart(els.categoryChart, insights.categoryTotals, state.settings.currency);
  renderBudgetWatch(insights.budgetStatus);
  renderAnomalies(insights.anomalies);
}

function renderBudgetWatch(budgets) {
  if (budgets.length === 0) {
    els.budgetWatch.innerHTML = emptyHtml();
    return;
  }

  els.budgetWatch.innerHTML = budgets
    .slice(0, 8)
    .map(
      (budget) => `
        <article class="stack-item">
          <div>
            <strong>${escapeHtml(budget.name)}</strong>
            <p>${formatMoney(budget.spent, state.settings.currency)} of ${formatMoney(budget.limit, state.settings.currency)}</p>
          </div>
          <div class="progress ${budget.over ? "is-over" : ""}"><span style="width:${Math.round(budget.progress * 100)}%; background:${budget.color}"></span></div>
        </article>
      `
    )
    .join("");
}

function renderAnomalies(anomalies) {
  if (anomalies.length === 0) {
    els.anomalyList.innerHTML = emptyHtml();
    return;
  }

  els.anomalyList.innerHTML = anomalies
    .map(
      (item) => `
        <article class="stack-item">
          <div>
            <strong>${escapeHtml(item.description)}</strong>
            <p>${item.date} · ${escapeHtml(item.category.name)} · ${item.score}x category average</p>
          </div>
          <span class="amount is-expense">${formatMoney(item.amount, state.settings.currency)}</span>
        </article>
      `
    )
    .join("");
}

function renderTransactions() {
  const insights = currentInsights();
  const categories = new Map(state.categories.map((category) => [category.id, category]));

  if (insights.filtered.length === 0) {
    els.transactionTable.innerHTML = emptyHtml();
    return;
  }

  els.transactionTable.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Description</th>
          <th>Category</th>
          <th>Amount</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        ${insights.filtered
          .map((txn) => {
            const category = categories.get(txn.categoryId) ?? { name: "Unknown", color: "#64748b" };
            return `
              <tr>
                <td>${txn.date}</td>
                <td>${escapeHtml(txn.description)}</td>
                <td>
                  <select data-category="${txn.id}">
                    ${state.categories
                      .map((item) => `<option value="${item.id}" ${item.id === txn.categoryId ? "selected" : ""}>${escapeHtml(item.name)}</option>`)
                      .join("")}
                  </select>
                </td>
                <td><span class="amount ${txn.amount < 0 ? "is-expense" : "is-income"}">${formatMoney(txn.amount, state.settings.currency)}</span></td>
                <td><button type="button" data-delete="${txn.id}">Delete</button></td>
              </tr>
            `;
          })
          .join("")}
      </tbody>
    </table>
  `;

  els.transactionTable.querySelectorAll("[data-category]").forEach((select) => {
    select.addEventListener("change", () => {
      state.transactions = state.transactions.map((txn) => (txn.id === select.dataset.category ? { ...txn, categoryId: select.value } : txn));
      persistAndRender();
    });
  });

  els.transactionTable.querySelectorAll("[data-delete]").forEach((button) => {
    button.addEventListener("click", () => {
      state.transactions = state.transactions.filter((txn) => txn.id !== button.dataset.delete);
      persistAndRender();
    });
  });
}

function renderRules() {
  if (state.rules.length === 0) {
    els.ruleList.innerHTML = emptyHtml();
    return;
  }

  const categories = new Map(state.categories.map((category) => [category.id, category]));
  els.ruleList.innerHTML = state.rules
    .map((rule) => {
      const category = categories.get(rule.categoryId) ?? { name: "Unknown", color: "#64748b" };
      return `
        <article class="stack-item">
          <div>
            <strong>${escapeHtml(rule.pattern)}</strong>
            <p><span class="dot" style="background:${category.color}"></span>${escapeHtml(category.name)}</p>
          </div>
          <button type="button" data-rule="${rule.id}">Delete</button>
        </article>
      `;
    })
    .join("");

  els.ruleList.querySelectorAll("[data-rule]").forEach((button) => {
    button.addEventListener("click", () => {
      state.rules = state.rules.filter((rule) => rule.id !== button.dataset.rule);
      persistAndRender();
    });
  });
}

function renderBudgets() {
  const insights = currentInsights();
  els.budgetList.innerHTML = insights.budgetStatus
    .map(
      (budget) => `
        <article class="stack-item">
          <div>
            <strong>${escapeHtml(budget.name)}</strong>
            <p>${formatMoney(budget.remaining, state.settings.currency)} remaining</p>
          </div>
          <div class="progress ${budget.over ? "is-over" : ""}"><span style="width:${Math.round(budget.progress * 100)}%; background:${budget.color}"></span></div>
        </article>
      `
    )
    .join("");
}

function previewCsv() {
  const result = importTransactionsFromCsv(els.csvText.value, state);
  pendingImport = result.unique;
  els.commitImport.disabled = pendingImport.length === 0;
  els.importPreview.innerHTML = `
    <div class="preview-metrics">
      ${metric("Rows", String(result.imported.length), `${result.errors} skipped`)}
      ${metric("Unique", String(result.unique.length), `${result.duplicates} duplicates`)}
    </div>
    ${result.unique.length === 0 ? emptyHtml() : previewTable(result.unique.slice(0, 8))}
  `;
}

function previewTable(rows) {
  return `
    <table>
      <thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Amount</th></tr></thead>
      <tbody>
        ${rows
          .map(
            (row) => `
              <tr>
                <td>${row.date}</td>
                <td>${escapeHtml(row.description)}</td>
                <td>${escapeHtml(categoryName(row.categoryId))}</td>
                <td>${formatMoney(row.amount, state.settings.currency)}</td>
              </tr>
            `
          )
          .join("")}
      </tbody>
    </table>
  `;
}

function currentInsights() {
  return buildInsights(state, {
    month: els.monthSelect.value,
    categoryId: els.categoryFilter.value,
    search: els.searchInput.value
  });
}

function recategorizeTransactions(nextState) {
  return nextState.transactions.map((txn) => ({
    ...txn,
    categoryId: txn.categoryId === "uncategorized" || txn.categoryId === "income"
      ? importTransactionsFromCsv(`${"Date,Description,Amount"}\n${txn.date},"${txn.description.replaceAll("\"", "\"\"")}",${txn.amount}`, nextState).imported[0]?.categoryId ?? txn.categoryId
      : txn.categoryId
  }));
}

async function getSampleCsv() {
  if (sampleCsvCache) {
    return sampleCsvCache;
  }

  try {
    const response = await fetch("samples/bank-export.csv");
    sampleCsvCache = await response.text();
  } catch {
    sampleCsvCache = [
      "Date,Description,Amount",
      "2026-04-01,ACME Payroll,3200.00",
      "2026-04-02,Rent April,-1200.00",
      "2026-04-03,Metro Grocery Market,-86.42",
      "2026-04-04,City Power Utility,-96.10",
      "2026-04-05,CloudBox Subscription,-12.99",
      "2026-04-06,Brew Lane Coffee,-6.40",
      "2026-04-18,Airline Ticket,-420.00"
    ].join("\n");
  }

  return sampleCsvCache;
}

function drawCashFlowChart(canvas, series, currency) {
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;
  const padding = 40;
  const max = Math.max(...series.flatMap((item) => [item.income, item.expenses]), 100);
  const slot = (width - padding * 2) / Math.max(series.length, 1);
  const bar = Math.max(12, slot / 3);

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#dbe4ee";

  for (let step = 0; step <= 4; step += 1) {
    const y = padding + ((height - padding * 2) * step) / 4;
    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(width - padding, y);
    ctx.stroke();
  }

  series.forEach((item, index) => {
    const x = padding + index * slot + slot / 2 - bar;
    const incomeHeight = ((height - padding * 2) * item.income) / max;
    const expenseHeight = ((height - padding * 2) * item.expenses) / max;
    ctx.fillStyle = "#0f766e";
    roundedRect(ctx, x, height - padding - incomeHeight, bar, incomeHeight, 5);
    ctx.fill();
    ctx.fillStyle = "#be123c";
    roundedRect(ctx, x + bar + 4, height - padding - expenseHeight, bar, expenseHeight, 5);
    ctx.fill();
    ctx.fillStyle = "#475569";
    ctx.font = "12px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(item.month.slice(5), x + bar, height - 14);
  });

  ctx.fillStyle = "#334155";
  ctx.textAlign = "left";
  ctx.fillText(`Max ${formatMoney(max, currency)}`, padding, 20);
}

function drawCategoryChart(canvas, categories, currency) {
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;
  const total = categories.reduce((sum, item) => sum + item.spending, 0);
  let start = -Math.PI / 2;
  const centerX = width / 2;
  const centerY = height / 2 - 10;
  const radius = Math.min(width, height) * 0.28;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, width, height);

  if (total === 0) {
    ctx.fillStyle = "#64748b";
    ctx.font = "15px system-ui";
    ctx.textAlign = "center";
    ctx.fillText("No expense data", centerX, centerY);
    return;
  }

  categories.filter((item) => item.spending > 0).forEach((category) => {
    const angle = (category.spending / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.arc(centerX, centerY, radius, start, start + angle);
    ctx.closePath();
    ctx.fillStyle = category.color;
    ctx.fill();
    start += angle;
  });

  ctx.fillStyle = "#0f172a";
  ctx.font = "700 15px system-ui";
  ctx.textAlign = "center";
  ctx.fillText(formatMoney(total, currency), centerX, centerY + 6);

  categories.filter((item) => item.spending > 0).slice(0, 5).forEach((category, index) => {
    const y = height - 78 + index * 18;
    ctx.fillStyle = category.color;
    ctx.fillRect(20, y - 9, 10, 10);
    ctx.fillStyle = "#475569";
    ctx.font = "13px system-ui";
    ctx.textAlign = "left";
    ctx.fillText(`${category.name} · ${formatMoney(category.spending, currency)}`, 38, y);
  });
}

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function categoryName(categoryId) {
  return state.categories.find((item) => item.id === categoryId)?.name ?? "Unknown";
}

function metric(label, value, detail) {
  return `
    <article class="metric">
      <p>${label}</p>
      <strong>${value}</strong>
      <span>${detail}</span>
    </article>
  `;
}

function emptyHtml() {
  return document.querySelector("#emptyTemplate").innerHTML;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#039;");
}

