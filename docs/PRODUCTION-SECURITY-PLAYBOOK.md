# Production Security Playbook

This playbook covers provider controls that cannot be proven from application source. Apply them in the Vercel/GitHub/PostgreSQL provider consoles, then retain screenshots or exported settings with the release record. Do not put provider tokens or database URLs in this repository.

## Vercel Firewall

Create custom rules in the Vercel project Firewall dashboard. First use a log-only action and review live traffic; then publish the rate-limit action. Vercel's `vercel.json` route-level WAF configuration currently supports challenge/deny, while rate limiting is configured as a Firewall rule in the dashboard. Review current plan limits and usage before publishing.

Recommended initial rules:

| Match | Initial limit | Action | Notes |
|---|---:|---|---|
| `POST /api/auth/login` | 30 requests / 10 minutes / source IP | Return 429 or challenge | App limiter separately counts failed attempts by IP and account. Monitor for shared NAT false positives. |
| `POST /api/auth/register` | 5 requests / hour / source IP | Challenge, then 429 if needed | Registration is public; keep normal authenticated API traffic unaffected. |

Do not apply a broad low limit to all `/api/*` requests; dashboards make several API calls together. Leave `/health` available for provider health checks. `/api/notifications/dispatch` separately requires the secret bearer header; retain that application check and monitor QStash retries.

## API origin and trusted proxy

- On Vercel, `vercel.json` sends `/api/*` requests without the gateway header to the web service. Next middleware overwrites both `x-budgetmap-gateway-key` and `x-budgetmap-client-ip`, then the web rewrite makes the internal request to `/api/*`; a request bearing the gateway header is routed to the API service. The API checks the shared random `API_GATEWAY_SECRET` (32+ characters) and rejects direct calls without it. Keep the secret only in server environments; do not expose it as `NEXT_PUBLIC_*`, log it, or send it from browser code. Vercel's routing `has` condition must be tested on a Preview deployment because `vercel dev` does not implement it. Restrict API ingress at the provider as an additional boundary when supported.
- On Vercel, set `BUDGETMAP_TRUST_VERCEL_CLIENT_IP=true`. The web middleware takes the client IP from Vercel's platform-supplied `x-vercel-forwarded-for` header and overwrites any browser-supplied `x-budgetmap-client-ip`. For non-Vercel deployments, leave that flag false, ensure the ingress proxy overwrites forwarded IP headers, and configure `TRUSTED_PROXY_CIDRS` with exact proxy IP/CIDR ranges. Never use a wildcard or hop-count setting; production startup fails without a list on non-Vercel hosts.
- Use `GET /health` only for readiness probes; it deliberately remains callable without the gateway key and returns no secrets or financial data.

## Push subscriptions

The API accepts push endpoints only on the built-in Google FCM, Mozilla, Apple, and Microsoft provider domains. Each user is limited to 10 subscriptions. If a deployment uses another provider, add its exact provider-controlled domain suffix through `PUSH_ALLOWED_ENDPOINT_DOMAINS`; do not add customer-controlled or internal domains.

After publishing, verify allowed login/registration flows, blocked excess requests (429/challenge), rate-limit counters, and firewall logs. Keep the app's own limiter enabled as a second layer. The Vercel Firewall supports rate-limit rules with an explicit follow-up action; use log-only first and review observed traffic before blocking. See [Vercel WAF custom rules](https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules) and [rate-limit rule template](https://vercel.com/templates/vercel-firewall/rate-limit-api-requests-firewall-rule).

## Legacy demo account

The repository history contains an old fixed demo password. The current seed requires `DEMO_USER_PASSWORD`, but that does not rotate an account already in a shared database.

1. Create a temporary PostgreSQL login role with `CONNECT` on the target database, `USAGE` on schema `public`, and `SELECT` on `public."User"` and `public."Session"` only. Provide its URL as `DATABASE_AUDIT_URL` through the provider's secret environment (never `.env`).
2. Run `npm run security:audit-demo -- --confirm-read-only` and record whether `budgetmap-demo` exists and the session-record count.
3. If found in staging/production, use the approved admin account-remediation procedure to rotate the password and revoke all its sessions, or delete the demo account and its sample data. Confirm the change with the read-only audit script.
4. Revoke the temporary audit role after the check.

The audit script requires both an explicit `DATABASE_AUDIT_URL` and confirmation flag. It does not load `.env`, print account IDs, or modify data. Never run it with the runtime superuser when a read-only role is available.

## Database, secrets, backups and logs

- Verify the application connection uses TLS and the provider enforces TLS.
- Verify database and backup encryption at rest, backup retention, access policy, and recovery-region requirements.
- Keep runtime and migration roles separate where supported. The runtime role should not own the schema or have database-admin privileges.
- Store `DATABASE_URL`, `CRON_SECRET`, VAPID private key, and provider credentials in the provider secret manager. Rotate any value that appeared in Git history or logs.
- Set log retention. Redact cookies, authorization headers, push subscription endpoints/keys, passwords, and financial request/response bodies.
- Run a restore drill into an isolated database and validate the restored app before treating backup as a recovery control.
- Record account deletion behavior and backup expiry; application deletion cascades to financial data, sessions, notifications and push subscriptions, while retained backups expire on their configured schedule.

## GitHub controls

The repository now defines GitHub Actions for typecheck, unit/integration suites against a disposable PostgreSQL service, web build, production dependency audit, secret scanning, PR dependency review and Dependabot updates. On GitHub:

1. Confirm Actions are enabled and the `Security and test checks` workflow passes.
2. Protect `main`: require the workflow checks, require review, dismiss stale approvals, block force pushes/deletion, and enforce MFA for maintainers.
3. Enable Dependabot alerts/security updates and secret scanning/push protection when available for the repository visibility/plan. Gitleaks scans commits in CI as a repository-level fallback.
4. Do not add production deployment secrets to CI. This workflow tests only with disposable local PostgreSQL credentials and does not deploy.
