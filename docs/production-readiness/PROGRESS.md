# Production Readiness Pass 2 Progress

Updated: 2026-12-04

## Checkout

- Branch: `release/production-readiness-2026-12-04`
- Starting commit: `e9dd621684fe874a9724d43a1dc21c9feb908308`
- External-review baseline: `2cab86a8f365ce1f42edcf20bcd39a52b9c5c17d`
- The worktree was already dirty at task start. Existing owner changes were preserved. This pass did not commit, push, deploy, apply hosted migrations, change production records, collect real money, issue fiscal documents or deliver real email.

## Completed In This Pass

| Area               | Change                                                                                                                                                                                                                        | Evidence                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Outbox throughput  | Sequential single-job claims; default five jobs; 45-second default budget; hard caps of ten jobs and 50 seconds; existing 120-second lease retained; daily scheduler unchanged.                                               | `tests/unit/commerce-outbox-worker.test.mjs`; `npm run test:unit`                                                        |
| Outbox operations  | Management-only queue status and failure list; CEO-only single-job requeue with reason and audit; Integrations panel health and recovery controls; route is same-origin and rate-limited.                                     | `supabase/tests/commerce_outbox_observability.sql`; `tests/unit/commerce-outbox-requeue-route.test.mjs`                  |
| Trusted ingress    | Only a validated `x-vercel-forwarded-for` is trusted with `VERCEL=1`; local/self-hosted forwarded headers are ignored.                                                                                                        | `tests/unit/trusted-ingress.test.mjs`; `tests/unit/api-security.test.mjs`                                                |
| Actor limits       | Authenticated management and commerce paths use actor-scoped buckets; anonymous paths retain operation-specific IP/session limits.                                                                                            | `tests/unit/management-runtime.test.mjs`; `tests/unit/commerce-http.test.mjs`; `tests/unit/supabase-resilience.test.mjs` |
| Provider selection | Explicit `COMMERCE_PAYMENT_PROVIDER`; deterministic mock with signed webhook and idempotent refunds; mock rejected in production; PayPlus gates unchanged; readiness returns checks, capabilities and limits without secrets. | `tests/unit/commerce-payment-providers.test.mjs`                                                                         |
| Email templates    | Bilingual enquiry/checkout/password renderers with HTML escaping, locale direction and integer minor units; deterministic mock transport rejected in production.                                                              | `tests/unit/email-templates.test.mjs`                                                                                    |
| User directory     | The page and API use one active-management SQL query for literal search, role and status filters, and bounded pagination. Older schemas keep the verified legacy read until rollout.                                          | `supabase/tests/management_user_search.sql`; `tests/unit/management-runtime.test.mjs`                                    |
| Catalog audit      | Read-only management/service-role report for missing copy/media/alt text, unpriced active products, stock-ledger drift, variant and category mismatches; no mutation path.                                                    | `supabase/tests/catalog_quality_report.sql`; `npm run audit:catalog`                                                     |
| Legal drafts       | Eight bilingual policy pages with a visible owner/legal review notice and fact checklist; footer links; no invented legal facts.                                                                                              | `tests/legal-pages.spec.ts`                                                                                              |
| Backup rehearsal   | Disposable source cluster migrates, `pg_dump`, restores into an empty cluster and checks marker rows and security-definer functions.                                                                                          | `npm run test:restore`                                                                                                   |
| CI                 | Added security (dependency audit + secret scan), disposable PostgreSQL and recovery-browser jobs; existing lint/typecheck/unit/build job retained on Node 22.                                                                 | `.github/workflows/ci.yml`; `node scripts/scan-secrets.mjs`                                                              |
| Formatting         | The pre-existing Prettier failure in `src/lib/commerce/payments/payplus.ts` was corrected; global format check now passes.                                                                                                    | `npm run format:check`                                                                                                   |

## Final Local Evidence

| Check                        | Result                                                                                                                      |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| ESLint                       | Exit 0                                                                                                                      |
| TypeScript                   | Exit 0                                                                                                                      |
| Prettier                     | Exit 0                                                                                                                      |
| Unit tests                   | Exit 0, 530 passed, zero failed or skipped                                                                                  |
| Disposable PostgreSQL        | Exit 0, 83 migrations, 43 SQL suites, four concurrency, five optional-concurrency and one upgrade fixture                   |
| Backup and restore rehearsal | Exit 0, source migration, `pg_dump`, empty-cluster restore and marker/function checks                                       |
| Recovery browser suite       | 53 passed, zero failed or skipped (auth, password recovery, management origin, legal pages, product SEO)                    |
| Isolated production build    | Exit 0, fresh source copy, cloned dependencies, reserved example canonical domain                                           |
| Production HTTP smoke        | 12 public routes returned 200; `/api/health` returned 503 with boolean-only body because the isolated build has no database |
| Dependency audit             | Exit 0, zero vulnerabilities                                                                                                |
| Secret scan                  | Exit 0, 1,071 tracked files screened                                                                                        |
| Git whitespace               | Exit 0                                                                                                                      |

## Remaining Engineering Work

| Priority             | Area                                  | Status / next evidence                                                                                                                                                                                                                                             |
| -------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P0 live commerce     | Outbox operations                     | Queue visibility and reviewed requeue are implemented and SQL-tested. Disposable PostgreSQL verified expired leases, retries and quarantine. Hosted interruption and duplicate delivery remain open. Daily cadence remains unsuitable for live commerce.           |
| P1 security          | Ingress and rate limits               | Add a reviewed non-Vercel trusted proxy contract before public self-hosting. Anonymous self-hosted requests currently share `unknown`; review guest abuse controls, limiter retention and IP privacy requirements.                                                 |
| P1 security          | Private data and storage              | Complete service-role call audit, storage policy/signed URL review, upload and image-worker resource limits, cross-account document/attachment checks, and role/status matrix runtime tests.                                                                       |
| P1 customer journey  | Shopping                              | Exercise guest/customer/worker journeys in Hebrew and English with persisted disposable records, including recovery, duplicate submission, stale prices/stock, optional offers and management review.                                                              |
| P1 business software | Management/POS/finance                | Build the workspace operation matrix and verify inventory concurrency, POS software, exact money/tax calculations, refunds preparation, reports and private bilingual document downloads.                                                                          |
| P1 readiness         | Provider and operations               | Provider-neutral contract, deterministic mock, queue health and disabled-state boundaries are implemented. Real provider selection and sandbox remain owner approval.                                                                                              |
| P1 quality           | Accessibility/localization/responsive | Recovery browser coverage now includes legal drafts and public SEO. Run the remaining Chromium/axe suites across locales, themes and representative widths; fix demonstrated defects. Physical devices and manual screen-reader acceptance remain owner-scheduled. |
| P1 scalability       | Performance/catalog                   | The user-directory ceiling is removed. Capture cold/warm production metrics and synthetic 100/1,000/10,000-item catalog behavior before optimizing.                                                                                                                |
| P1 release           | Email/legal/catalog/CI                | Templates, legal drafts, catalog audit, CI jobs and backup rehearsal are implemented. Real SMTP, hosted rollout and final legal wording remain owner actions.                                                                                                      |
| P0 launch            | External approvals                    | Hosted schema rollout, provider/merchant onboarding, fiscal/accountant/legal/privacy approval, real SMTP, commercial hosting and physical hardware/device acceptance remain gated by separate owner approval.                                                      |

## Verification Boundary

Source inspection and local tests do not establish hosted behavior. This pass did not connect to the linked Supabase project, run hosted checks, activate payments or fiscal issuance, deliver email, or test physical devices. The recovery browser suite uses synthetic Auth and catalog data on loopback. The production smoke used an isolated build without a database, so `/api/health` correctly reported `database: false` and the commerce flags false. The full catalog/store smoke suite still requires the owner's approved data fixture. No commit or final review diff has been produced; the branch remains uncommitted and contains pre-existing owner work.
