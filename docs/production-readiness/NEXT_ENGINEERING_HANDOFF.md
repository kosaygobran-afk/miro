# Continue MIRO on another computer

Updated December 9, 2026.

Start from the remote `0.1.9` branch. When this handoff started, `origin/0.1.9` and `origin/main` both pointed to `96e67a0`, the engineering acceptance commit. The package and lockfile identify the application as `0.1.8`. Use the Git branch to find this handoff and the manifest to identify the package version. The companion guide lists work for the business owner, operations, finance and manual QA. [Owner launch guide](OWNER_LAUNCH_GUIDE.md)

## Open the project

On the other computer, run these commands from the repository after checking `git status`. Preserve any local changes before switching branches. In a fresh clone, `git switch 0.1.9` tracks the remote branch.

```sh
git status --short --branch
git fetch origin --prune
git switch 0.1.9
git pull --ff-only origin 0.1.9
node --version
npm ci
```

Use Node 22 and the committed lockfile. Read [AGENTS.md](../../AGENTS.md), the latest entries in the [project log](../PROJECT_STATUS.md), and the relevant installed Next.js guide in `node_modules/next/dist/docs/` before editing application code. Provision local configuration from the example files through the approved secret store. The Git branch is sufficient for credential-free builds and the disposable test harnesses. Use a separate workspace for fixtures and build output if the owner's server is active. [Local environment example](../../.env.example) · [Commerce environment example](../commerce/integration.env.example)

Give the next AI this instruction.

> Read AGENTS.md and this handoff. Compare the current branch and new evidence with the status below. Take the first unfinished engineering item that can run with disposable data, reproduce it, and continue through implementation and verification. Log the outcome, command, environment, and any remaining decision in PROJECT_STATUS.md. Use OWNER_LAUNCH_GUIDE.md for external dependencies and approvals.

## Baseline and evidence

- The request-only path, role-aware server pricing, worker request isolation migrations, bilingual auth and recovery, upload bounds, queue visibility and CEO requeue, catalog quality totals, legal drafts, and local database restore have landed in source. Local PostgreSQL covered 85 migrations, 44 SQL suites and nine concurrency cases. The December 6 entry records 537 passing unit tests, native iPhone and iPad rail checks, and HTTP/SQL evidence for seven persisted synthetic requests. Earlier disposable browser evidence covers the shopper journey. The latest combined shopper browser run timed out on cold startup. [Acceptance matrix](CURRENT_ACCEPTANCE_MATRIX.md) · [Dated verification](../PROJECT_STATUS.md#product-rail-touch-and-database-verification--2026-12-06)
- GitHub Actions reported success for `96e67a0`, and Vercel reported that its deployment completed. On December 9 the public health endpoint returned HTTP 200 with database readiness true and both commerce configuration and official issuance false. Refresh release status before a rollout. [GitHub Actions run](https://github.com/kosaygobran-afk/miro/actions/runs/47699513377) · [Production health](https://miro-one-omega.vercel.app/api/health)
- This handoff's clean Node 22.23.5 install, production build on Next.js 16.4.6 and disposable database rollout rehearsal passed. A fresh unit run and repeat each passed 535 cases and cancelled two outbox worker cases. Triage the cancellation first.
- Treat the older “uncommitted” statements and snapshots in the readiness records as evidence for their original dates. Ignored screenshots, test reports, generated builds and local binaries must be regenerated on the other computer. Use synthetic customer, financial and catalog fixtures for QA. [Progress ledger](PROGRESS.md) · [Project log](../PROJECT_STATUS.md)

## Engineering work to pick up

| Order | Work                                                            | Where to start and what to verify                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Reproduce and stabilize the outbox abort test                   | From the clean Node 22 install run `node --test tests/unit/commerce-outbox-worker.test.mjs` and `npm run test:unit`. The slow-reconciliation case cancels with `ERR_TEST_FAILURE` because its promise is still pending when the event loop exits. The next unauthorized case is cancelled by the parent. Check the fixture's dependency on the native `AbortSignal.timeout` used by the route. Make abort timing deterministic in the test, then verify timeout and lease deferral, independent authorization coverage and the full suite. [Unit fixture](../../tests/unit/commerce-outbox-worker.test.mjs#L172) · [Jobs route](../../src/app/api/commerce/jobs/route.ts) |
| 2     | Rehearse the database rollout and review private access         | Run the existing release-ledger and restore tests. Prepare a fresh hosted inventory with the database owner and compare grants, ownership predicates and function signatures on restored staging. Verify that a worker sees their own requests and fixed prices, management can see and change the retained historical assignee, and suspension removes private access. Cover private document and expense attachment access, signed URL lifetime, upload and image-worker limits, service-role calls and any non-Vercel ingress plan. [Database rollout](DATABASE_ROLLOUT.md) · [Security review](SECURITY_REPORT.md)                                                    |
| 3     | Close the combined browser run and complete management coverage | Re-run the seeded guest/customer/worker journey in both languages with a ready isolated server. Check cart import, stale prices and stock, optional offers, lost-response retry, no duplicate request or audit, and staff processing. Extend the matrix to valid create/edit/save/reopen, pagination, empty states, conflicts and recovery for catalog, suppliers, inventory, services, requests, Users and settings. Use the normal UI and verify server readback. [Shopper fixture](../../scripts/verify-shopping-journey.mjs) · [Acceptance matrix](CURRENT_ACCEPTANCE_MATRIX.md)                                                                                      |
| 4     | Make catalog quality findings actionable                        | Extend the authorized read-only report from totals to product and variant issue codes and editor links. Cover missing Hebrew/English copy and alt text, inaccessible photos, missing approved prices and specifications, duplicates, warranty and category/stock inconsistencies. Use representative synthetic records and check access and pagination. Leave publication and data corrections to approved catalog workflows. [Current report](../../scripts/audit-catalog.mjs) · [Catalog quality SQL](../../supabase/migrations/20261204040000_catalog_quality_report.sql)                                                                                              |
| 5     | Complete POS, finance and document acceptance                   | Expand the existing checkout, POS and finance fixtures across Chromium and WebKit, and retry Firefox after validating its temporary profile on the new machine. Cover simultaneous stock edits, authorized adjustments, partial and failed tender recovery, expenses, report totals, refund preparation and private downloads. Recheck all eight document types in both languages and paper formats with actual print/PDF geometry. Physical hardware and fiscal approval are in the owner's guide. [POS acceptance](../commerce/POS_AND_ACCEPTANCE.md) · [Document layouts](../commerce/DOCUMENT_LAYOUTS.md)                                                             |
| 6     | Extend automated accessibility and performance coverage         | Exercise public, account, admin and POS routes at phone through desktop widths in both languages and all three themes. Check focus return, keyboard, zoom, rails, error announcements, reduced motion and axe. On a capable Mac, extend native Safari fixtures to shopping, auth, request checkout, management and POS. Collect reproducible cold and warm LCP, CLS and interaction measurements and test synthetic catalogs at 100, 1,000 and 10,000 items locally. Investigate fixture build and hydration timeouts with build/route logs. [iOS runbook](../tooling/IOS_SIMULATOR.md) · [Performance baseline](PERFORMANCE_REPORT.md)                                   |
| 7     | Finish offline integration foundations                          | Complete the remaining bilingual registration, recovery, request-status and support templates and add mock-only idempotent event wiring. Extend provider and queue rehearsals for duplicate delivery, interrupted jobs and unknown outcomes. Prototype worker payment parity only in the local mock after covering server role prices, stock, retries and recovery. Real SMTP, provider selection, fiscal issuance and live payment activation follow the owner gates. [Integration readiness](INTEGRATION_READINESS.md)                                                                                                                                                  |

## Commands and working rules

```sh
npm run lint
npm run typecheck
npm run format:check
npm run test:unit
npm run test:database
npm run test:restore
python3 scripts/verify-database.py --rehearse-018-rollout
npm run scan:secrets
NEXT_PUBLIC_SITE_URL=https://miro.example npm run build
npx playwright test --config=playwright.recovery.config.ts
git diff --check
```

Run the database checks with local PostgreSQL server binaries. Install the lockfile's Playwright browser before browser QA. Run the recovery fixture from an isolated checkout with ports 3100 and 54331 available. The shopper acceptance harness uses local PostgREST. Set `MIRO_POSTGREST_BIN` to a trusted installed executable if it is outside `PATH`. The simulator path requires a Mac with the prerequisites in its runbook. [Database rehearsal](../../scripts/verify-database.py) · [Commerce fixture](../../scripts/verify-commerce-integration.py) · [Recovery configuration](../../playwright.recovery.config.ts)

```sh
SHOPPING_REVIEW=1 python3 scripts/verify-commerce-integration.py
POS_REVIEW=1 POS_ENGINES=chromium python3 scripts/verify-commerce-integration.py
DOCUMENT_PREVIEW_REVIEW=1 COMMERCE_PRODUCTION=1 python3 scripts/verify-commerce-integration.py
```

Keep hosted migration application, provider trials, real emails, fiscal issuance, live financial actions and commercial activation in their owner-approved workflows. Preserve incompatible-migration ordering, server-priced checkout, role isolation, request/audit atomicity and idempotency. Keep environment exports, session transcripts, credentials, private history and generated evidence out of Git. Use [AGENTS.md](../../AGENTS.md) for the feature contracts and [OWNER_LAUNCH_GUIDE.md](OWNER_LAUNCH_GUIDE.md) for the approval and configuration checklist.
