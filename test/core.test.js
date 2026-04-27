import assert from "node:assert/strict";
import test from "node:test";
import {
  buildInsights,
  categorize,
  createBudget,
  createCategory,
  createRule,
  importTransactionsFromCsv,
  normalizeState,
  parseCsv,
  sampleState
} from "../src/core.js";

const csv = `Date,Description,Amount
2026-04-01,ACME Payroll,3200.00
2026-04-02,Rent April,-1200.00
2026-04-03,"Metro Grocery, Downtown",-86.42
2026-04-04,CloudBox Subscription,-12.99
`;

test("parses quoted CSV fields", () => {
  const rows = parseCsv(csv);

  assert.equal(rows.length, 4);
  assert.equal(rows[2].description, "Metro Grocery, Downtown");
});

test("imports unique transactions and applies category rules", () => {
  const state = normalizeState();
  const result = importTransactionsFromCsv(csv, state, new Date("2026-04-27T10:00:00Z"));

  assert.equal(result.imported.length, 4);
  assert.equal(result.unique.length, 4);
  assert.equal(result.errors, 0);
  assert.equal(result.unique[0].categoryId, "income");
  assert.equal(result.unique[2].categoryId, "groceries");

  state.transactions = result.unique;
  const second = importTransactionsFromCsv(csv, state, new Date("2026-04-27T10:00:00Z"));
  assert.equal(second.duplicates, 4);
  assert.equal(second.unique.length, 0);
});

test("categorizes unmatched expenses as uncategorized", () => {
  const state = normalizeState();

  assert.equal(categorize("Unknown Merchant", -10, state.rules, state.categories), "uncategorized");
  assert.equal(categorize("Unknown Refund", 10, state.rules, state.categories), "income");
});

test("builds monthly insights, budgets, and anomalies", () => {
  const state = sampleState(csv, new Date("2026-04-27T10:00:00Z"));
  state.transactions.push({
    id: "txn-airline",
    date: "2026-04-10",
    month: "2026-04",
    description: "Airline Ticket",
    amount: -500,
    categoryId: "transport",
    note: "",
    fingerprint: "airline",
    createdAt: "2026-04-27T10:00:00Z"
  });

  const insights = buildInsights(state, { month: "2026-04" });

  assert.equal(insights.metrics.income, 3200);
  assert.equal(insights.metrics.expenses, 1799.41);
  assert.ok(insights.budgetStatus.some((item) => item.categoryId === "housing" && item.spent === 1200));
  assert.ok(insights.categoryTotals.some((item) => item.id === "transport" && item.spending === 500));
});

test("creates editable domain records", () => {
  const category = createCategory({ name: "Health Care", color: "#123456" }, new Date("2026-04-27T10:00:00Z"));
  const rule = createRule({ pattern: "Pharmacy", categoryId: category.id }, new Date("2026-04-27T10:00:00Z"));
  const budget = createBudget({ categoryId: category.id, limit: "250.50" });

  assert.equal(category.id, "health-care-1777284000000");
  assert.equal(rule.pattern, "pharmacy");
  assert.equal(budget.limit, 250.5);
});

