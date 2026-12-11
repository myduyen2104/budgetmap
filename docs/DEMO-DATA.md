# Local demo data

Use this fixture to review the UI with three months of sample activity.

- URL: `http://127.0.0.1:2310/login`
- Username: `budgetmap-demo`
- Password: set a unique `DEMO_USER_PASSWORD` of at least 20 characters in your ignored local `.env` before seeding. Never reuse it on staging or production.
- Seed command: `npm run db:seed:demo`

The seed command is restricted to the local `localhost:5434/budgetmap` database and refuses to run with `NODE_ENV=production`. It requires the local-only password setting and updates the demo account to that password when rerun. Re-running it rebuilds the wallets, categories, monthly plans, transfers and transactions for this dedicated demo user. It leaves every other account untouched. Do not deploy this account or its fixture to a shared or production database. A prior fixed demo password exists in Git history, so treat any account seeded by an older version as compromised: rotate its password, revoke its sessions, or delete the account from every shared environment where it exists.

The fixture covers July, August and September 2026, including monthly rent, support for parents, workplace parking, utilities and phone/data; variable food, coffee, transport, outings, shopping, repairs, healthcare and a one-off traffic fine; different expected budgets; more than 20 actual transactions per month for pagination; and transfers between a bank wallet and cash wallet.
