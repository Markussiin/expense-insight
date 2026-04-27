export const DEFAULT_STATE = Object.freeze({
  version: 1,
  settings: {
    currency: "USD"
  },
  categories: [
    { id: "income", name: "Income", color: "#0f766e", kind: "income" },
    { id: "housing", name: "Housing", color: "#7c3aed", kind: "expense" },
    { id: "groceries", name: "Groceries", color: "#2563eb", kind: "expense" },
    { id: "utilities", name: "Utilities", color: "#0891b2", kind: "expense" },
    { id: "transport", name: "Transport", color: "#ea580c", kind: "expense" },
    { id: "subscriptions", name: "Subscriptions", color: "#be123c", kind: "expense" },
    { id: "dining", name: "Dining", color: "#ca8a04", kind: "expense" },
    { id: "shopping", name: "Shopping", color: "#475569", kind: "expense" },
    { id: "uncategorized", name: "Uncategorized", color: "#64748b", kind: "expense" }
  ],
  rules: [
    { id: "rule-payroll", pattern: "payroll", categoryId: "income" },
    { id: "rule-invoice", pattern: "invoice", categoryId: "income" },
    { id: "rule-rent", pattern: "rent", categoryId: "housing" },
    { id: "rule-grocery", pattern: "grocery", categoryId: "groceries" },
    { id: "rule-market", pattern: "market", categoryId: "groceries" },
    { id: "rule-power", pattern: "power", categoryId: "utilities" },
    { id: "rule-utility", pattern: "utility", categoryId: "utilities" },
    { id: "rule-ride", pattern: "rideshare", categoryId: "transport" },
    { id: "rule-subscription", pattern: "subscription", categoryId: "subscriptions" },
    { id: "rule-coffee", pattern: "coffee", categoryId: "dining" },
    { id: "rule-restaurant", pattern: "restaurant", categoryId: "dining" }
  ],
  budgets: [
    { categoryId: "housing", limit: 1400 },
    { categoryId: "groceries", limit: 500 },
    { categoryId: "utilities", limit: 220 },
    { categoryId: "transport", limit: 240 },
    { categoryId: "subscriptions", limit: 80 },
    { categoryId: "dining", limit: 260 },
    { categoryId: "shopping", limit: 300 }
  ],
  transactions: []
});

export function normalizeState(value) {
  const base = clone(DEFAULT_STATE);
  const state = value && typeof value === "object" ? value : {};

  return {
    version: 1,
    settings: {
      ...base.settings,
      ...(state.settings ?? {})
    },
    categories: normalizeCategories(state.categories ?? base.categories),
    rules: normalizeRules(state.rules ?? base.rules),
    budgets: normalizeBudgets(state.budgets ?? base.budgets),
    transactions: Array.isArray(state.transactions) ? state.transactions.map(normalizeTransaction).filter(Boolean) : []
  };
}

export function parseCsv(text) {
  const rows = [];
  let field = "";
  let row = [];
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === "\"" && quoted && next === "\"") {
      field += "\"";
      index += 1;
    } else if (char === "\"") {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(field);
      field = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") {
        index += 1;
      }
      row.push(field);
      if (row.some((item) => item.trim() !== "")) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  row.push(field);
  if (row.some((item) => item.trim() !== "")) {
    rows.push(row);
  }

  if (rows.length === 0) {
    return [];
  }

  const headers = rows[0].map(normalizeHeader);
  return rows.slice(1).map((cells) =>
    Object.fromEntries(headers.map((header, index) => [header, String(cells[index] ?? "").trim()]))
  );
}

export function importTransactionsFromCsv(text, state, now = new Date()) {
  const rows = parseCsv(text);
  const imported = rows.map((row, index) => rowToTransaction(row, state, index, now)).filter(Boolean);
  const existing = new Set(state.transactions.map((item) => item.fingerprint));
  const unique = imported.filter((item) => !existing.has(item.fingerprint));

  return {
    imported,
    unique,
    duplicates: imported.length - unique.length,
    errors: rows.length - imported.length
  };
}

export function rowToTransaction(row, state, index = 0, now = new Date()) {
  const date = parseDate(row.date ?? row.posted ?? row.transaction_date);
  const description = clean(row.description ?? row.memo ?? row.name ?? row.merchant);
  const rawAmount = row.amount ?? row.value ?? row.debit ?? row.credit;
  const amount = parseAmount(rawAmount, row);

  if (!date || !description || !Number.isFinite(amount)) {
    return null;
  }

  const categoryId = categorize(description, amount, state.rules, state.categories);
  const fingerprint = makeFingerprint(date, description, amount);

  return {
    id: `txn-${now.getTime()}-${index}-${fingerprint.slice(0, 10)}`,
    date,
    month: date.slice(0, 7),
    description,
    amount: roundMoney(amount),
    categoryId,
    note: "",
    fingerprint,
    createdAt: now.toISOString()
  };
}

export function categorize(description, amount, rules, categories) {
  const normalized = description.toLowerCase();
  const match = rules.find((rule) => normalized.includes(rule.pattern.toLowerCase()));

  if (match && categories.some((category) => category.id === match.categoryId)) {
    return match.categoryId;
  }

  return amount > 0 ? "income" : "uncategorized";
}

export function createCategory(input, now = new Date()) {
  const name = clean(input.name);

  if (!name) {
    throw new Error("Category name is required");
  }

  return {
    id: input.id ?? slugify(`${name}-${now.getTime()}`),
    name,
    color: input.color || "#2563eb",
    kind: input.kind ?? "expense"
  };
}

export function createRule(input, now = new Date()) {
  const pattern = clean(input.pattern).toLowerCase();

  if (!pattern) {
    throw new Error("Rule pattern is required");
  }

  if (!input.categoryId) {
    throw new Error("Rule category is required");
  }

  return {
    id: input.id ?? slugify(`rule-${pattern}-${now.getTime()}`),
    pattern,
    categoryId: input.categoryId
  };
}

export function createBudget(input) {
  const limit = Number(input.limit);

  if (!input.categoryId) {
    throw new Error("Budget category is required");
  }

  if (!Number.isFinite(limit) || limit < 0) {
    throw new Error("Budget limit must be zero or greater");
  }

  return {
    categoryId: input.categoryId,
    limit: roundMoney(limit)
  };
}

export function buildInsights(state, filters = {}) {
  const categories = new Map(state.categories.map((category) => [category.id, category]));
  const months = getMonths(state.transactions);
  const selectedMonth = filters.month ?? months.at(-1) ?? currentMonth();
  const filtered = filterTransactions(state.transactions, {
    month: selectedMonth,
    categoryId: filters.categoryId,
    search: filters.search
  });
  const monthTransactions = state.transactions.filter((item) => item.month === selectedMonth);
  const income = sum(monthTransactions.filter((item) => item.amount > 0).map((item) => item.amount));
  const expenses = Math.abs(sum(monthTransactions.filter((item) => item.amount < 0).map((item) => item.amount)));
  const net = income - expenses;
  const categoryTotals = summarizeCategories(monthTransactions, categories);
  const budgetStatus = summarizeBudgets(categoryTotals, state.budgets, categories);
  const cashFlow = summarizeCashFlow(state.transactions, months);
  const anomalies = detectAnomalies(state.transactions, categories, selectedMonth);
  const recurring = detectRecurring(state.transactions);

  return {
    months,
    selectedMonth,
    filtered,
    metrics: {
      income: roundMoney(income),
      expenses: roundMoney(expenses),
      net: roundMoney(net),
      transactionCount: monthTransactions.length,
      savingsRate: income > 0 ? roundMoney((net / income) * 100) : 0
    },
    categoryTotals,
    budgetStatus,
    cashFlow,
    anomalies,
    recurring
  };
}

export function filterTransactions(transactions, filters = {}) {
  const search = clean(filters.search).toLowerCase();
  return transactions
    .filter((item) => !filters.month || item.month === filters.month)
    .filter((item) => !filters.categoryId || filters.categoryId === "all" || item.categoryId === filters.categoryId)
    .filter((item) => !search || `${item.description} ${item.note}`.toLowerCase().includes(search))
    .sort((left, right) => right.date.localeCompare(left.date) || left.description.localeCompare(right.description));
}

export function formatMoney(value, currency = "USD") {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: 2
  }).format(value);
}

export function sampleState(csvText, today = new Date()) {
  const state = normalizeState(DEFAULT_STATE);
  const result = importTransactionsFromCsv(csvText, state, today);
  state.transactions = result.unique;
  return state;
}

function summarizeCategories(transactions, categories) {
  const totals = new Map();

  for (const txn of transactions) {
    totals.set(txn.categoryId, (totals.get(txn.categoryId) ?? 0) + txn.amount);
  }

  return [...totals.entries()]
    .map(([categoryId, amount]) => {
      const category = categories.get(categoryId) ?? { id: categoryId, name: "Unknown", color: "#64748b", kind: "expense" };
      return {
        ...category,
        amount: roundMoney(amount),
        spending: roundMoney(Math.abs(Math.min(amount, 0)))
      };
    })
    .sort((left, right) => right.spending - left.spending);
}

function summarizeBudgets(categoryTotals, budgets, categories) {
  return budgets
    .map((budget) => {
      const total = categoryTotals.find((item) => item.id === budget.categoryId);
      const category = categories.get(budget.categoryId) ?? { id: budget.categoryId, name: "Unknown", color: "#64748b" };
      const spent = total?.spending ?? 0;
      return {
        ...category,
        categoryId: budget.categoryId,
        limit: budget.limit,
        spent,
        remaining: roundMoney(budget.limit - spent),
        progress: budget.limit > 0 ? Math.min(spent / budget.limit, 1) : 0,
        over: spent > budget.limit && budget.limit > 0
      };
    })
    .sort((left, right) => right.progress - left.progress);
}

function summarizeCashFlow(transactions, months) {
  return months.map((month) => {
    const monthTransactions = transactions.filter((item) => item.month === month);
    const income = sum(monthTransactions.filter((item) => item.amount > 0).map((item) => item.amount));
    const expenses = Math.abs(sum(monthTransactions.filter((item) => item.amount < 0).map((item) => item.amount)));
    return {
      month,
      income: roundMoney(income),
      expenses: roundMoney(expenses),
      net: roundMoney(income - expenses)
    };
  });
}

function detectAnomalies(transactions, categories, month) {
  const byCategory = new Map();
  for (const txn of transactions.filter((item) => item.amount < 0)) {
    const group = byCategory.get(txn.categoryId) ?? [];
    group.push(Math.abs(txn.amount));
    byCategory.set(txn.categoryId, group);
  }

  return transactions
    .filter((item) => item.month === month && item.amount < 0)
    .map((txn) => {
      const amounts = byCategory.get(txn.categoryId) ?? [];
      const average = amounts.length ? sum(amounts) / amounts.length : 0;
      const score = average > 0 ? Math.abs(txn.amount) / average : 0;
      const category = categories.get(txn.categoryId) ?? { name: "Unknown", color: "#64748b" };
      return {
        ...txn,
        category,
        score: roundMoney(score),
        average: roundMoney(average)
      };
    })
    .filter((item) => item.score >= 1.75 && Math.abs(item.amount) >= 25)
    .sort((left, right) => right.score - left.score)
    .slice(0, 8);
}

function detectRecurring(transactions) {
  const groups = new Map();
  for (const txn of transactions.filter((item) => item.amount < 0)) {
    const merchant = merchantKey(txn.description);
    const group = groups.get(merchant) ?? [];
    group.push(txn);
    groups.set(merchant, group);
  }

  return [...groups.entries()]
    .filter(([, items]) => items.length >= 2)
    .map(([merchant, items]) => ({
      merchant,
      count: items.length,
      average: roundMoney(sum(items.map((item) => Math.abs(item.amount))) / items.length),
      lastSeen: items.map((item) => item.date).sort().at(-1)
    }))
    .sort((left, right) => right.count - left.count || right.average - left.average)
    .slice(0, 8);
}

function parseAmount(value, row) {
  if (row.debit && !row.amount && !row.value) {
    return -Math.abs(parseNumber(row.debit));
  }

  if (row.credit && !row.amount && !row.value) {
    return Math.abs(parseNumber(row.credit));
  }

  return parseNumber(value);
}

function parseNumber(value) {
  const cleaned = String(value ?? "")
    .replace(/\(([^)]+)\)/, "-$1")
    .replace(/[$,\s]/g, "");
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : Number.NaN;
}

function parseDate(value) {
  const raw = clean(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw;
  }

  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizeCategories(categories) {
  return categories.map((item) => createCategory(item, new Date(0)));
}

function normalizeRules(rules) {
  return rules.map((item) => createRule(item, new Date(0)));
}

function normalizeBudgets(budgets) {
  return budgets.map(createBudget);
}

function normalizeTransaction(transaction) {
  try {
    const amount = Number(transaction.amount);
    const date = parseDate(transaction.date);
    if (!date || !Number.isFinite(amount)) {
      return null;
    }
    return {
      id: transaction.id || `txn-${transaction.fingerprint}`,
      date,
      month: date.slice(0, 7),
      description: clean(transaction.description),
      amount: roundMoney(amount),
      categoryId: transaction.categoryId || "uncategorized",
      note: clean(transaction.note),
      fingerprint: transaction.fingerprint || makeFingerprint(date, transaction.description, amount),
      createdAt: transaction.createdAt || new Date(0).toISOString()
    };
  } catch {
    return null;
  }
}

function normalizeHeader(value) {
  return clean(value).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function getMonths(transactions) {
  return [...new Set(transactions.map((item) => item.month))].sort();
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function makeFingerprint(date, description, amount) {
  return `${date}:${clean(description).toLowerCase()}:${roundMoney(amount)}`;
}

function merchantKey(description) {
  return clean(description)
    .toLowerCase()
    .replace(/\b\d+\b/g, "")
    .replace(/[^a-z\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function clean(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

function slugify(value) {
  return clean(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
