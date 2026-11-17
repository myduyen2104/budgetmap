# Analytics and BudgetMap Wrapped

## Analytics surfaces

`/analysis` provides:

- Two independently selectable months with **Cùng kỳ** and **Toàn tháng** comparison modes, a swap action, and an optional wallet filter.
- Period totals, category changes, top increasing/decreasing categories, and transaction counts. A category drilldown lists matching expense transactions from both periods and links directly to transaction editing.
- Rolling 3, 6, or 12 month income, expense, and net cash flow trend, with an accessible data table.
- A daily spending calendar that distinguishes recorded spending, days with no recorded expense, and future dates. High spending is a visual cue, not an alert: it requires at least five spending days and a day at least 2.5 times the average of spending days.
- Spending distribution by category, with the largest five categories and a grouped remainder.

## Calculation and data rules

- The server aggregates transaction records with Prisma/PostgreSQL and keeps money as decimal values. JSON amounts are decimal strings; totals are not computed from rounded display labels.
- Only non-deleted `INCOME` and `EXPENSE` transactions are included. Wallet transfers are stored separately and do not count as income or expense.
- Business-month boundaries use `Asia/Ho_Chi_Minh`. A current month stops at today's local business date; future dates are not presented as zero-spending days.
- **Cùng kỳ** compares the same elapsed day count in each month, capped to the shorter month. For the current month, both sides stop at the current local day. **Toàn tháng** compares each full calendar month; current/future periods are marked incomplete or unavailable in the response.
- Wrapped uses same-period comparison while the selected month is in progress and full-calendar-month comparison after it ends. A future month has no comparison result or category-change badge; its prior month is not treated as a zero-spending comparison.
- Percent change is `null` when a meaningful prior-period denominator does not exist. Category contribution is withheld when the total change is less than one currency unit to avoid unstable percentages.
- A period with no recorded expenses is shown as an unobserved period for comparison. The UI does not describe it as spending less or rank its categories as decreased until both periods have recorded expense transactions.
- A wallet filter must refer to a wallet owned by the signed-in user. Category drilldown only accepts expense categories owned by that user and paginates at up to 100 rows.
- A date with no recorded expense means no matching expense entry exists; it does not establish that the user spent nothing.

## Wrapped

`/wrapped?month=YYYY-MM` presents eight navigable cards using actual records: month and period summary, income/expense/net flow, top spending categories, peak expense day, daily averages and recorded activity, comparison with the prior month, category changes and badges, then a share summary. Future-month comparison values are unavailable rather than zero. Every displayed money amount, including badge progress, uses the shared VND formatter.

Badge conditions are returned with their progress so users can tell why they were or were not earned. Budget-related badges use recorded category spending and configured monthly budgets. The app has no actual-savings ledger: `plannedSaving` is disclosed as a plan only and cannot award a savings badge. The comparison insight describes recorded transactions and does not label lower spending as automatically better.

The final card offers a privacy choice. **Ẩn số tiền** omits money amounts in the image while keeping non-financial counts/categories; **Hiện số tiền** includes them. PNG creation uses a browser canvas and local fonts/theme values; it does not upload the report. Download stays on the device. Share uses the browser's native file-sharing capability when supported and otherwise falls back to a download. The image is 1200×1600 pixels and named `budgetmap-wrapped-YYYY-MM.png`.

## API endpoints

All endpoints below require the normal authenticated session and derive user identity from that session:

| Endpoint | Purpose |
|---|---|
| `GET /api/analytics/comparison?monthA=YYYY-MM&monthB=YYYY-MM&mode=same_period\|full_month&walletId=` | Totals, category deltas/movers, and comparison window metadata |
| `GET /api/analytics/trends?months=3\|6\|12&walletId=` | Monthly income, expense, net flow, and counts |
| `GET /api/analytics/daily-spending?month=YYYY-MM&walletId=` | Day-by-day amount, count, recording/future state, and high-spending cue |
| `GET /api/analytics/category-distribution?month=YYYY-MM&walletId=` | Category totals/shares and grouped donut segments |
| `GET /api/analytics/transactions?fromDate=YYYY-MM-DD&toDate=YYYY-MM-DD&categoryIds=&walletId=&page=&pageSize=` | Expense drilldown with bounded pagination |
| `GET /api/analytics/wrapped?month=YYYY-MM` | Wrapped cards, summary, habit metrics, badge conditions/progress, and planned-versus-actual savings disclosure |

Analytics calculations are derived from existing transactions, categories, wallets, and monthly plans. A separate additive idempotency migration stores request keys and hashes for transaction and transfer create requests; it does not alter financial records.
