# Operations

# Operations

Staging is platform-agnostic in this repository: use a managed PostgreSQL staging database, one Node.js 22 API instance, and one Next.js process behind HTTPS. Set `NODE_ENV=production`, a staging-only `DATABASE_URL`, explicit exact `CORS_ORIGIN` (production has no implicit localhost or Vercel origins), and `NEXT_PUBLIC_API_URL`. Set the same random `API_GATEWAY_SECRET` (at least 32 characters) in the web middleware and API runtime. On Vercel, set `BUDGETMAP_TRUST_VERCEL_CLIENT_IP=true`; on other hosts, configure exact `TRUSTED_PROXY_CIDRS`. The API rejects calls that bypass the web gateway, except the non-sensitive `/health` readiness check. Run `npm ci`, `prisma migrate deploy`, then the API `start` script and web `next start`; do not seed staging automatically. Sessions use opaque random tokens stored as hashes; there is no `AUTH_SESSION_SECRET` setting in use.

Use `GET /health` for readiness. It returns 200 only when PostgreSQL is reachable and 503 otherwise, without exposing secrets or stack traces. `enableShutdownHooks()` lets the API stop accepting new work and disconnect Prisma after in-flight requests. Send SIGTERM and allow the process to drain.

Logs must exclude passwords, cookies, tokens, secrets, push endpoints/keys and `DATABASE_URL`. Run PostgreSQL backups and restore drills. Login failures and public registrations are rate-limited in memory; login failures are counted by IP and account. Expired keys are pruned and the map is capped at 10,000 keys. Limits reset on process restart and require a single API instance; do not scale horizontally until a shared store exists. Push endpoints are limited to known provider domains and each account can register at most 10 devices. Run E2E against `budgetmap_test` on host port 5434, never development data; migrate it with `db:test:migrate` first.

For rollback, redeploy the previous application artifact. Treat migrations as forward-only and use a backup plus a reviewed corrective migration for database recovery. Review accepted dependency risks before production release. This MVP is approved for staging/internal deployment, not production release-ready.

## Production security verification

Before production approval, verify these controls in the hosting and database providers; this repository has no provider-specific deployment manifest to enforce them:

See [Production Security Playbook](PRODUCTION-SECURITY-PLAYBOOK.md) for the Vercel Firewall rule plan, safe read-only demo-account audit command, GitHub controls and provider verification steps.

- Serve web and API only over HTTPS. Verify HSTS on both the web and API origins; the API adds HSTS only when `NODE_ENV=production`.
- Store `DATABASE_URL`, `CRON_SECRET`, VAPID private key, and other operational credentials in the platform secret manager. Do not place real values in `.env` files committed or copied into artifacts.
- Require TLS for PostgreSQL connections and encryption at rest for the database and backups. Confirm restore procedures preserve encryption and access controls.
- Use a least-privilege application DB role. Restrict administrative access, audit grants and access logs, and separate migration credentials from runtime credentials where supported.
- Define log retention and deletion rules. Never log credentials, session cookies, push endpoints or push keys, or financial payloads.
- Define the account deletion workflow and verify it removes the user and cascaded financial data, sessions, notifications, and push subscriptions, while backup copies expire according to the documented retention period.
- Check shared environments for the legacy `budgetmap-demo` account. A prior fixed demo password is present in Git history; rotate its password and revoke sessions, or delete the account if it exists outside local development.
- Run and record a restore drill before production approval. Source review cannot establish these provider-side controls.
