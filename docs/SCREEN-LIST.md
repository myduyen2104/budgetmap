# Screen List

## Login

- Purpose: authenticate.
- Main information: email, password.
- Main actions: login, go to register.
- Empty state: none.
- Error state: invalid credentials, rate limit.
- Data dependency: auth API.

## Register

- Purpose: create account.
- Main information: email, password, display name.
- Main actions: register, go to login.
- Empty state: none.
- Error state: duplicate email, validation failure.
- Data dependency: auth API and default category creation.

## Dashboard

- Purpose: answer current financial status quickly.
- Main information: planned income, actual income, actual expense, remaining cash flow, expense budget usage, status table, overspending, recent transactions, one focused chart.
- Main actions: select month, add income/expense, create plan.
- Empty state: no wallet, no plan, no transaction.
- Error state: failed summary or partial data load.
- Data dependency: dashboard, monthly plan, transactions, wallets.

## Transactions

- Purpose: inspect actual activity.
- Main information: date, type, amount, wallet, category, note.
- Main actions: filter, paginate, add, edit, delete.
- Empty state: “Add your first transaction”.
- Error state: invalid filter or load failure.
- Data dependency: transaction, wallet and category data.

## Add/Edit Transaction

- Purpose: record or correct income/expense.
- Main information: type, amount, wallet, category, business date, note.
- Main actions: save, cancel, delete when editing.
- Empty state: none.
- Error state: amount/date/ownership/category/wallet validation.
- Data dependency: active wallets/categories and transaction API.

## Wallets

- Purpose: manage places holding money.
- Main information: name, type, initial/current derived balance, archived state.
- Main actions: create, edit, archive.
- Empty state: “Create your first wallet”.
- Error state: duplicate/invalid name or archive failure.
- Data dependency: wallets and derived transactions.

## Categories

- Purpose: manage income and expense labels.
- Main information: name, type, icon/color optional, active/archived state.
- Main actions: create, edit, archive.
- Empty state: defaults should exist; otherwise prompt creation.
- Error state: invalid type/name or archive failure.
- Data dependency: categories, transaction/allocation history.

## Monthly Plan

- Purpose: enter planned income, carry-over and allocations.
- Main information: planned income, carry-over, planned saving, planned available, expense budgets, total expense allocated, total allocated and unallocated.
- Main actions: create/edit plan, enter planned saving, add/edit/remove expense budget.
- Empty state: “You have not created a plan for this month”.
- Error state: duplicate month, negative input, allocation over available.
- Month plan supports previous/next/current month navigation, an explicit create state for months without a plan, draft allocation editing with cancel/confirmation, and derived budget status.
- Data dependency: monthly plan, active categories and derived actuals.

## Wallet Transfer

- Purpose: move money between two active wallets without creating income or expense.
- Main information: source wallet, destination wallet, amount, date and note.
- Main actions: create, edit and delete transfer.
- Data dependency: wallets and transfer API.

## Monthly Analysis

- Purpose: understand income, spending and change across selected periods.
- Main information: selected-period totals and category movers, transaction counts, category drilldown, 3/6/12-month income/expense/net-flow trend, daily spending heatmap, and category spending distribution.
- Main actions: select both months, switch same-period/full-month comparison, swap months, filter by wallet, inspect category transactions, open a transaction for editing, and open Wrapped.
- Empty state: no plan or no transactions.
- Error state: analytics request failure or unavailable comparison window.
- Data dependency: transactions, wallets and categories; planned amounts remain part of the existing monthly plan view.

## Financial Map

- Purpose: estimate month-end spending from a monthly plan and recorded income/expense activity.
- Main information: projected expense, planned available money, recorded remaining cash flow, wallet balances and a dated income/expense timeline.
- Main actions: select month, open the monthly plan, record a transaction and simulate a planned purchase.
- Empty states distinguish a missing plan, a plan with no recorded income/expense activity, and a plan without positive available money. None is described as financially safe.
- Error state: map request failure with retry; invalid what-if amount is identified beside its input.
- Data dependency: monthly plan, non-deleted income/expense transactions and wallet balances. Wallet transfers do not change monthly income or expense.

## BudgetMap Wrapped

- Purpose: review a month through a short, shareable story.
- Main information: cash-flow summary, spending comparisons, top categories, peak spending day, calendar habits, category changes, and earned/unearned badges with their conditions.
- Main actions: select month, move through eight story cards, hide/show amounts on the summary card, download a PNG locally, or share a PNG when the device supports it.
- Empty state: clear zero-activity and insufficient-history explanations; badges are only earned when their documented data conditions hold.
- Error state: Wrapped data load or local image generation failure.
- Data dependency: actual income/expense transactions and, for budget-related badges only, existing planned category budgets.

## Profile

- Purpose: manage basic user information.
- Main information: username and display name.
- Main actions: update profile, logout.
- Empty state: none.
- Error state: validation or save failure.
- Data dependency: current-user/profile API.
