# Expense Insight

Expense Insight is a local-first CSV expense analyzer for exploring personal transaction exports in the browser. It imports bank-style CSV files, categorizes transactions with editable rules, tracks monthly budgets, and visualizes cash flow, category mix, anomalies, and recurring merchants.

I built this project for fun as a more sophisticated practical app: it has a real UI, data model, import workflow, analytics engine, tests, and direct browser support without a backend.

This app summarizes data locally. It is not financial advice.

## Features

- Paste CSV imports with preview and duplicate detection.
- Bank-style header support for date, description, amount, debit, and credit fields.
- Editable categorization rules.
- Editable categories and monthly budgets.
- Transaction table with filtering, search, category edits, and deletes.
- Dashboard metrics for income, expenses, net cash flow, savings rate, and recurring merchants.
- Canvas charts for monthly cash flow and category mix.
- Budget watchlist with progress indicators.
- Anomaly detection for unusually large category expenses.
- JSON state export/import.
- Direct `index.html` usage through a generated browser bundle.
- Tested core analytics and parsing logic.

## Quick Start

Open `index.html` in a browser.

For checks:

```bash
npm run build
npm test
npm run check
```

No install step is required because the app has no external dependencies.

## CSV Format

The importer accepts a header row and common field names:

```csv
Date,Description,Amount
2026-04-01,ACME Payroll,3200.00
2026-04-02,Rent April,-1200.00
2026-04-03,"Metro Grocery, Downtown",-86.42
```

Supported headers include:

| Meaning | Header examples |
| --- | --- |
| Date | `date`, `posted`, `transaction_date` |
| Description | `description`, `memo`, `name`, `merchant` |
| Amount | `amount`, `value` |
| Debit/Credit | `debit`, `credit` |

Expenses should be negative when using `amount` or `value`. If a CSV uses separate `debit` and `credit` columns, debits are treated as expenses and credits as income.

## Project Layout

```text
index.html                    App shell
src/styles.css                Responsive app styling
src/app.js                    Browser UI, charts, forms, import flow
src/core.js                   CSV parsing, categorization, budgets, analytics
src/storage.js                Local storage and JSON import/export
src/expense-insight.bundle.js Browser bundle for direct index.html usage
scripts/build-browser.js      Bundle generator
samples/bank-export.csv       Sample transaction export
test/core.test.js             Core tests
```

## How It Works

The app separates domain logic from browser rendering. `src/core.js` owns CSV parsing, transaction normalization, categorization, filtering, budget summaries, recurring merchant detection, and anomaly scoring. `src/app.js` handles the UI, canvas charts, local persistence, CSV preview, and interactive edits.

That split keeps the important behavior testable without a browser while allowing the app to run by opening a single HTML file.

## Roadmap

- Saved import profiles for different banks.
- Editable transaction notes and split categories.
- Monthly comparison table.
- Rule suggestions from uncategorized merchants.
- Optional password-protected export.
- PWA support.

## License

MIT

