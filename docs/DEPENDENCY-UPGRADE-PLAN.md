# Dependency Upgrade Plan

The current lockfile uses Next 15.5.29, Vitest 5.1.2, Playwright 1.66.0, and Prisma 6.19.3. On 2026-12-11, `npm audit --include=dev` reported zero vulnerabilities after pinning patched `deepmerge-ts` 8.0.0 and `effect` 3.22.1 under `@prisma/config`. CI audits all dependency scopes.

The GitHub push notification reported 38 Dependabot alerts, but the alert details could not be retrieved because GitHub CLI authentication is invalid. Re-authenticate and review the current alert list before closing or accepting those alerts. Do not infer that GitHub's list has refreshed from the npm audit result alone.

Keep a Prisma 7 migration as a separate planned major change: it requires coordinated changes to Prisma Client generation, connection adapters, runtime construction, and CLI configuration. Upgrade only with integration coverage and a staging deployment. Production remains subject to the release checklist and infrastructure controls.
