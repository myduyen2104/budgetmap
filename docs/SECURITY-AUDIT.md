# Security Audit

Release status: MVP release candidate — approved for staging/internal deployment. This is not production release approval; accepted dependency risks and mitigations below remain active.

Current implementation uses Argon2id passwords, opaque hashed sessions, HttpOnly/SameSite cookies, production Secure cookies, expiry/revocation, DTO whitelist/forbidNonWhitelisted validation, ownership-scoped Prisma queries, strict CORS origin, Origin checks for production state-changing cookie requests and security response headers. Login failures are generic and rate-limited in memory. Secrets and database URLs are not logged or committed. For multiple API instances, use a shared rate-limit store.

## Dependency audit (2026-12-11)

The previous dependency table was stale: its package versions and advisory status no longer matched the committed lockfile. The current lockfile was checked with `npm audit --include=dev`; npm reported zero vulnerabilities. Prisma CLI 6.19.3 is retained, with scoped overrides for `@prisma/config` to use patched `deepmerge-ts` 8.0.0 and `effect` 3.22.1. CI runs a full dependency audit, including development and test dependencies.

The push notification from GitHub reported 38 Dependabot alerts, but its individual alert list was not available in this environment because the configured GitHub CLI token is invalid. Treat the npm audit result as evidence about the current npm lockfile only; refresh and inspect the GitHub alert list after GitHub authentication is restored. Production approval still requires the release checklist and hosting/database controls documented in this repository.
