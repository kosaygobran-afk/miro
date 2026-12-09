# Production readiness handoff

For the current branch, remaining engineering work and owner decisions, start with the [December 9 engineering handoff](NEXT_ENGINEERING_HANDOFF.md) and [owner launch guide](OWNER_LAUNCH_GUIDE.md). This file records the earlier implementation passes.

## Implemented in the first pass

- Management and commerce origin handling, user directory refresh, and CEO mutation checks. [Security report](SECURITY_REPORT.md)
- An additive database migration for account-status revocation and private audit events, plus an upgrade regression that preserves historical worker assignments. [Database rollout](DATABASE_ROLLOUT.md)
- Role-price outage handling and public Product schema pricing, canonical alias URLs, preview robots headers and sitemap links. [Audit report](AUDIT_REPORT.md)
- Removal of two tracked Copilot exports from the proposed source, retention of the ignored local files, and redacted credential screening.

The local branch is `release/production-readiness-2026-12-04`. Its source commits are `9fd5286` for transcript tracking, `eb2d902` for management and database privacy, and `7048a8b` for catalog pricing and metadata. The isolated build used installed dependencies matching the committed lockfile.

## Pass 2 progress — 2026-12-04

This is a partial continuation, not completion of the master specification. The checkout began at `e9dd621684fe874a9724d43a1dc21c9feb908308` on the expected branch, with pre-existing uncommitted owner changes. No commit, push, deployment, hosted migration, payment activation, fiscal issuance, email delivery or production record change was made. Current `HEAD` remains the starting commit; the source changes in this pass are uncommitted.

- Outbox: `/api/commerce/jobs` now processes bounded sequential jobs, default five with a 45-second budget, configurable only within hard caps of ten jobs and 50 seconds. Each job is claimed only when processing can start; the existing 120-second lease, idempotent reconciliation paths, auth secrets, `maxDuration`, and once-daily `vercel.json` schedule are unchanged. Unit tests cover the job cap, budget stop, and unauthorized service-role access. PostgreSQL concurrency, lease interruption, queue observability, and production cadence remain open.
- Ingress: IP trust is Vercel-only and validates the address; authenticated management/commerce actors use actor-specific budgets. Anonymous traffic retains IP/session budgets. Outside Vercel, forwarded headers are ignored and anonymous traffic uses the shared `unknown` key; self-hosted ingress needs a reviewed contract before public exposure.
- Verification: focused tests passed; the final full unit suite passed 519/519 with zero skips; lint, typecheck, changed-scope Prettier, editor diagnostics, disposable database verification, and `git diff --check` passed. `npm run format:check` still reports only `src/lib/commerce/payments/payplus.ts`, which was already modified at task start and was intentionally left untouched. `python3 scripts/verify-database.py` passed against its temporary local PostgreSQL cluster, including migration, SQL, upgrade, and concurrency suites. No Playwright, production build/smoke, dependency audit, performance, or accessibility suite was run in this continuation.
- Still not completed: bilingual persisted customer journey; all-role/private-resource and upload/storage review; full management workspace matrix; POS, finance/documents, accessibility, responsive/theme, localization and performance/scalability evidence; provider-neutral integrations, queue monitoring, transactional email implementation, catalog audit, CI/restore rehearsal, and complete legal-page preparation. See [Progress ledger](PROGRESS.md).

## Review follow-up — 2026-12-05

The December 5 review supersedes the pass 2 status below for the user directory, outbox recovery, restore rehearsal and local verification. The application keeps its previous directory behavior until the new SQL function is installed. The new outbox operations require their migrations. Hosted verification and the commerce activation gates still require the rollout owner. [Latest review](../PROJECT_STATUS.md#2026-12-05--release-branch-code-and-security-review)

## Reproduce the checks

From a credential-free checkout with the locked dependencies, PostgreSQL server binaries and the installed Chromium browser, run these checks.

```bash
npm run lint
npm run typecheck
npm run format:check
npm run test:unit
python3 scripts/verify-database.py
python3 scripts/verify-backup-restore.py
npm run scan:secrets
npm audit
npx playwright test -c playwright.recovery.config.ts
NEXT_PUBLIC_SITE_URL=https://miro.example npm run build
git diff --check
```

The browser configuration uses local synthetic Auth and catalog data on ports 3100 and 54331. Run it in an isolated copy without project environment files. The suite uses one worker after concurrent dev renders corrupted the scratch Next.js prerender manifest. Reserve a fresh scratch build directory for a rerun if the generated manifest becomes invalid.

| Check                                           | First-pass result                                                                                                                                                                                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ESLint, TypeScript, Prettier and Git whitespace | Exit 0                                                                                                                                                                                                                                            |
| Unit tests                                      | Exit 0, 514 passed, zero failures or skips                                                                                                                                                                                                        |
| Disposable database                             | Exit 0, 80 migrations, 40 SQL suites, nine concurrency cases and one populated upgrade                                                                                                                                                            |
| Chromium auth, management and SEO               | Exit 0, 33 passed, zero failures or skips                                                                                                                                                                                                         |
| Isolated production build                       | Exit 0, 165 entries generated in the static generation stage                                                                                                                                                                                      |
| Local production smoke                          | Four public routes and authenticated management GET and HEAD returned 200. GET and HEAD sent `private, no-store`. An authenticated Chromium CEO PATCH over loopback HTTPS returned 200 with a matching `Origin` and `Sec-Fetch-Site: same-origin` |
| Dependency audit                                | Exit 0, zero advisories reported                                                                                                                                                                                                                  |

The untouched source reproduced the Users 403 and the worker's 72 ILS price in Product JSON-LD. The database regression reproduced the older worker audit read before the new migration. Intermediate Chromium runs also exposed a scratch dev-manifest error and a too-broad assertion that matched Next's route announcer. A fresh scratch run with one worker passed all cases. The synthetic product fixture reported unavailable optional-offer and contact projections, which are outside that fixture's coverage.

When the owner approves rollout, verify the restored schema and the linked migration ledger first. Publish the reviewed changes through the existing GitHub and Vercel flow in the approved window. Set the approved HTTPS canonical origin, verify the public health endpoint, and repeat the management and request-only smoke checks using disposable actors. If the application is rolled back, select the last tested build compatible with the applied schema and worker isolation. Payment and fiscal activation each require separate owner approval. [Database rollout](DATABASE_ROLLOUT.md) · [Integration readiness](INTEGRATION_READINESS.md)

## Continue the implementation

1. Complete the trusted ingress and per-actor rate-limit review, protected uploads and remaining direct data access checks. Review the worker-pricing and checkout paths on the approved restored schema.
2. Run the bilingual guest-to-management request workflow end to end. Add or verify shopping import, price recalculation, inventory update recovery and management state coverage.
3. Rehearse catalog, accessibility, POS, finance and documents with synthetic records. Continue the local production performance and SEO checks.
4. Implement and verify bounded outbox processing, queue monitoring and provider-neutral integration readiness before any commercial activation.
5. Schedule physical devices, inbox delivery, POS hardware and owner/legal acceptance only with the appropriate owner approval. [Manual acceptance](MANUAL_ACCEPTANCE.md)

The source remains under active development. A request-only pilot depends on approved database rollout and business, legal and operational acceptance. Commercial production additionally requires the provider and fiscal gates. [Launch checklist](LAUNCH_CHECKLIST.md)
