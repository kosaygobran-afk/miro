# Operations Plan

## Functional review rollout — 2026-12-19

See the [functional review](FUNCTIONAL_REVIEW_2026-12-19.md) for coverage and open work. Rehearse all four new migrations on a restored staging database in filename order before deploying the matching routes.

- `20261218010000_expense_transitions.sql` wraps the existing commerce writer. Submit, approval and void actions require the saved revision. Reconcile a lost payment response with the original payment key. A posted payment blocks voiding an expense.
- Apply the service and supplier changes below next.
- `20261219010000_storefront_rail_move.sql` installs the service-only rail move. The manager sends the displayed IDs in order and the zero-based index of the first item in the adjacent pair. The database checks the list under lock, normalizes positions and audits one move. A stale list returns a conflict. Reload before trying another move. The editor accepts a maximum of 1,000 entries in this request.

For local checks, use `ENQUIRY_REVIEW=1 python3 scripts/verify-commerce-integration.py` for contact intake and `COMMERCE_FUNCTIONAL=1 python3 scripts/verify-commerce-integration.py` for the shorter bilingual commerce run. The latter checks 1440px Dark and 390px Medium while retaining the business actions. The default runner retains the broader layout matrix. Both modes use temporary PostgreSQL and loopback test services.

## Services and supplier changes — 2026-12-18

Release operations must apply `20261218020000_service_editor_writes.sql` and `20261218030000_supplier_removal.sql` before deploying the corresponding management routes. Both migrations add functions and leave existing data and the legacy slug-based service import intact. Run `npm run test:database` first. After rollout, use disposable staging records for these checks.

- Create a service, then try its slug again. Expect a conflict and verify the original text remains. Clear one description, deactivate, reactivate and move the service. Reload both languages. Confirm the order persists and that an unrelated content section survives. The editor uses `save_managed_service` and `reorder_managed_services` with the signed-in manager's session. Reordering and its audit records commit together.
- Toggle a supplier with a currency other than ILS and check that the currency stays unchanged. Delete an unused test supplier and one linked to a product, variant, serial unit or expense. The service-only `remove_managed_supplier` records an audit event and deactivates linked suppliers to preserve the original references. Only unused suppliers are deleted.
- If a write loses its confirmation, reload the affected records and check the audit history before retrying. Release operations should confirm the new functions are visible to the API before investigating a failed save.

## Worker accounts and pricing — 2026-11-25

A worker is a customer account with a separate catalog role. It uses the same account page, shopping selections and preview checkout as a customer. The former `/[locale]/worker` URL redirects to the account page. Workers have no management permissions and cannot see or update requests belonging to other customers, including requests historically assigned to them. Management retains historical assignments, can clear or reassign them to an active admin or CEO, and cannot create new worker assignments. Product editing → Pricing contains the existing worker role-specific fixed price; the selected variant's explicit price remains authoritative over the role price, and existing public percentage promotions apply to their eligible catalog audience. A worker-only percentage rule is not currently configured here; do not describe public promotions as worker-only.

Apply `20261125100000_worker_customer_access.sql` after the preceding migrations and before deploying the updated app. It guards the installed checkout writer baseline and aborts if it differs, preserves request audit/validation by wrapping the installed manager function, and retains historical rows. Verify worker and customer accounts, role prices, preview checkout ownership, old links and request isolation with disposable actors. Worker online payments remain unavailable until the payment-intent path correctly supports and verifies role pricing; quote requests remain available. This does not enable payments or fiscal issuance.

The subsequent `20261204010000_account_status_privacy.sql` restricts private account reads and saves to active accounts, role pricing to the current active role, and internal audit events to active management. Reconcile the hosted migration ledger and confirm the installed worker ownership policy before approval. [Production database rollout](production-readiness/DATABASE_ROLLOUT.md)

## Development

- Use Next.js dev server with `npm run dev`
- Environment variables stored in .env.local (not committed)
- Supabase local development via Supabase CLI (when needed)

## Verification

- Install dependencies with `npm ci` for CI-style reproducibility.
- Run `npm run format:check`, `npm run lint`, `npm run typecheck` and `npm run build` before handoff.
- Run `npm run test:e2e` for production-backed Playwright smoke coverage. By default it builds and starts its own server on port 3000 and requires that port to be free. Server reuse is opt-in: set `PLAYWRIGHT_REUSE=1` (`reuseExistingServer` in playwright.config.ts) to run against an already-running server instead. On a fresh machine, install the browser cache with `npx playwright install chromium` if Playwright reports a missing executable.
- Confirm no local process is left listening on port 3000 after manual `npm run dev` or `npm run start` checks.

## CEO settings and propagation

Open `/he/admin/settings` or `/en/admin/settings`. Search the directory in either language by control or task. The directory links to existing management workspaces and to the settings forms on the same page.

| Area                        | Where to manage it                                                                                      | Where the saved value is used                                                                                                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Website headings            | **Website page text**                                                                                   | The two Home sections and the openings on Services, About and Contact. Publish both languages together. The default action prepares a draft for review before publication.                                          |
| Photos and design           | **Website images**                                                                                      | Home and Services galleries, public service images, both Home sections, and the Store company logo rail.                                                                                                            |
| Service records             | **Service page content**                                                                                | The public list and published service detail pages. Visibility follows the service record.                                                                                                                          |
| Contact                     | **Public contact details**                                                                              | The public Contact page and shared public contact actions. Saved fields override deployment defaults. Official document contacts are under **Business & integrations**.                                             |
| Catalog                     | **Products, variants and prices**, **Categories**, **Moving product rail**                              | Catalog publishing, categories, role pricing, variant options, rail ordering, promotions and badges.                                                                                                                |
| Stock                       | **Inventory defaults**, **Inventory**                                                                   | New variants inherit the saved threshold when it is omitted. Explicit variant thresholds and existing variants retain their value. Products using the inherited out-of-stock policy follow the saved global policy. |
| Appearance                  | **Glass appearance**, **Animations and appearance version**                                             | The shared public presentation on refresh or the next visit. The glass switch applies to Version 2 Dark for supported surfaces. Active admins can save glass. The CEO controls animation and appearance versions.   |
| Price display and documents | **Tax rates**, **Pricing and currency policy**, **Business & integrations**, **Documents and previews** | The effective tax schedule drives existing storefront net breakdowns and commerce tax calculations. Gross catalog amounts remain in ILS. Official document identity has its own audited revision.                   |
| Accounts and roles          | **Users, roles and access**, **CEO account security**, **Audit**                                        | Role and status changes are enforced on authenticated requests. CEO security actions follow verification and account protection rules.                                                                              |

Customer profile details and saved shopping belong to the signed-in customer. Theme, language and accessibility preferences follow the visitor or device. Deployment credentials, provider activation, draft legal notices, base branding, navigation structure, and fixed page body and interface copy still use their existing release or approval workflows.

**Store category grid artwork** opens the canonical Categories workspace for CEOs. It links to bilingual names and to a separate editor for the grid’s photo and SVG. Apply `20261127010000_storefront_category_artwork.sql` before publishing this control. Verify saves, stale-revision handling and media readback with disposable data, and confirm the existing public `product-media` bucket accepts WebP. Artwork rights and public photo approval belong to the business owner. [Category artwork sizing and behavior](CATALOG_CATEGORIES.md#management)

Release operations applies the five settings migrations from `20261125050000` through `20261125090000` before deploying the new settings UI. Verify with disposable roles and synthetic page text. The business owner approves text and image publication, finance confirms the effective VAT schedule, and QA reviews both languages with a screen reader.

## Deployment

- Build with `npm run build`
- Start with `npm run start`
- Deploy to Vercel or similar Node.js hosting platform
- Set environment variables in deployment platform
- Keep `/` redirecting to `/he` unless the owner explicitly changes the Hebrew-first routing decision.
- Keep legacy `/products` URLs redirected to `/store` so old links do not break after the Store rename.

## Temporary daily commerce scheduler — 2026-10-21

- Owner chose a daily schedule to remove the free-plan cron deployment blocker while postponing the hosting/scheduler upgrade. `vercel.json` invokes `GET /api/commerce/jobs` at `0 2 * * *` (02:00 UTC daily). Hobby may invoke it anywhere from 02:00 to 02:59 UTC; this is 05:00–05:59 in Israel during daylight saving and 04:00–04:59 in winter.
- Configure server-only `CRON_SECRET` with at least 32 characters in Vercel Production. Vercel sends it as a bearer token; missing/invalid credentials must still return 401. External schedulers may use the existing separate `COMMERCE_JOB_AUTH_SECRET`. Never put either value in Git or browser code.
- This temporary cadence is for preview/development. The worker expires at most 500 intents and claims one outbox job per invocation. Cleanup can wait until the next daily run, and queued payment/refund reconciliation or document work can take multiple days when backlogged. Do not activate live commerce on this schedule. No payment/fiscal settings are enabled by changing cron frequency.
- Before live commerce, complete the checklist in [Future upgrades](FUTURE_UPGRADES.md): restore a monitored five-minute cadence through a supporting Vercel plan or an authenticated external scheduler and verify capacity/backlog recovery. A daily expression resolves the cron-frequency restriction; Vercel Hobby's personal/noncommercial-use restriction still needs owner review before business launch.
- After publishing this configuration, verify the exact deployed commit, the production alias and Cron dashboard schedule/authentication. A local build does not confirm a successful Vercel deployment. References: [cron limits and scheduling precision](https://vercel.com/docs/cron-jobs/usage-and-pricing), [Hobby plan eligibility](https://vercel.com/docs/plans/hobby).

## Database

- Use Supabase managed PostgreSQL
- Migrations stored in supabase/migrations/
- Run migrations with Supabase CLI: `supabase db push`

## Backup and Restore

- Supabase provides automated backups
- Point-in-time recovery available
- Manual backup via `pg_dump` if needed

## Logs and Monitoring

- Access logs via hosting platform (Vercel, etc.)
- Error logging to be implemented
- No third-party analytics in initial phase

## Recovery Requirements

- Documented runbook for database restore
- Procedure for revoking access and recovering CEO account
- Rollback plan for application releases

## Website release 0.0.2

- The website release was isolated from unfinished canvas/dashboard work already in the shared workspace. Do not include those uncommitted modules or their package changes in storefront commits without separately fixing and validating them.
- Run `DESIGN_BASE_URL=http://127.0.0.1:<port> node scripts/verify-design.mjs` against a production server for responsive/theme/catalog regression review. It writes local screenshots to `/tmp/miro-design-review` by default.
- If port 3000 is occupied, run smoke checks with both `PORT=<port>` and `PLAYWRIGHT_BASE_URL=http://127.0.0.1:<port>`; the URL alone does not change the server port.
- A `next start` server can outlive its `npm` wrapper PID. Stop verification servers with `pkill -f 'next start'` (and confirm with `lsof -iTCP:<port>`) before starting a new one, or tests may silently hit a stale build.
- Current catalog reads return `error: "unavailable"` when upstream reads fail; the public pages show a bilingual retry state rather than demo products, an empty-search message or an outage-induced 404. See the catalog connectivity runbook below. Live reads and authentication require a configured environment; never commit environment secrets.

## Console verification scripts

- Management pages check the verified session, current account status and database role on the server. Signed-out visitors and inactive accounts go to the localized sign-in page. Active customers and workers see a localized access restriction with a link to their account. Keep the role check in new admin pages as well as the shell, and enforce the action's capability separately in its API. The restriction UI uses Next.js `forbidden()`. A streamed HTML response can retain HTTP 200 after its headers have been sent.
- Run `ACCESS_REVIEW=1 COMMERCE_PRODUCTION=1 python3 scripts/verify-commerce-integration.py` for the local browser and API regressions. It uses disposable PostgreSQL data and synthetic sessions for both shopping roles, both management roles, an inactive admin and a visitor.
- `node scripts/verify-admin-console.mjs` runs a production-backed smoke test of the CEO/admin console. It creates a disposable confirmed admin account in the configured Supabase project via a private server key, signs in through the UI, visits every admin page in English plus the Hebrew admin shell, and asserts clean renders (no error patterns, no page/console errors, admin nav visible, RTL direction) and settings navigation. It deletes the disposable account in `finally`.
  - Requires `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or `NEXT_PUBLIC_SUPABASE_ANON_KEY`) and `SUPABASE_SECRET_KEY` in the environment or `.env.local`, Playwright's Chromium, and a running production server at `ADMIN_BASE_URL` (default `http://127.0.0.1:3105`; start it with `npm run build && npm run start -- --port 3105`).
  - Exits non-zero on any failure, including missing Supabase credentials — a silent pass is never acceptable. To skip intentionally (e.g. a machine without credentials), pass `--allow-skip`, which prints a skip notice and exits 0.
- `ROLE_BASE_URL=https://<deployment> node scripts/verify-role-workflows.mjs` creates disposable customer and worker accounts, checks their permitted pages and Admin/inventory API isolation, then deletes both accounts. It requires the same local `SUPABASE_SECRET_KEY`. Use an opt-in target because it temporarily writes to the connected Auth database.
- `python3 scripts/verify-bootstrap-ceo.py` is a read-only check of the bootstrap CEO state. It inspects `user_roles`/`profiles` for the `ceo` role, reports whether the bootstrap owner account holds the CEO role, and confirms the CEO SQL functions (`add_ceo`, `delete_own_ceo_account`, `manage_account`, `delete_user_account`, `require_recent_ceo_password`, `active_app_role`) exist. It requires `NEXT_PUBLIC_SUPABASE_URL` and the publishable (or anon) key plus the `supabase` Python package (`pip install supabase`); it uses only the anon key, so visibility into `auth.users` is limited and it never modifies the database. Missing credentials exit non-zero; the checks print a report of found/missing state with manual bootstrap steps when no CEO exists yet.

## Phase 2 account operations

- Password recovery regression check: `npx playwright test --config=playwright.recovery.config.ts` builds/runs port 3100 against an isolated Supabase protocol double on port 54331. It does not send email or modify real users. Run `npm run build` afterward to restore the production build using the actual local environment.
- Live recovery integration check: with `npm run dev` on port 3000 and the private service key in ignored local configuration, run `node scripts/verify-recovery.mjs`. This opt-in check creates one disposable confirmed account in the configured Supabase project, generates links without sending email, verifies both locales and both loopback hostnames including password changes/sign-in, and deletes the account in `finally`. It also checks development Strict Mode; preserve the shared initialization promise in the reset component. It does not prove inbox delivery or replace the owner's fresh-email PKCE check.
- Recovery requests (including resend) must include `/auth/callback?next=/<locale>/reset-password`. In Supabase Auth URL Configuration, allow this callback on every supported origin and retain a Site URL pointing to this app. Preserve the SDK-added `sb_flow_id` query parameter. Standard reset email templates should retain `{{ .ConfirmationURL }}`; a custom token-hash template may use `/auth/verify?token_hash={{ .TokenHash }}&type=recovery&locale=he` on the correct app origin. Avoid a bare Site URL link that discards all recovery credentials.
- PKCE email links need the browser cookies from the reset request. Missing/expired credentials now show a fresh-link action; do not bypass verification. The homepage fallback handles returned PKCE codes and legacy `#type=recovery` sessions. Verify actual inbox links with the owner after release; automated protocol tests do not validate hosted Supabase settings or SMTP delivery.
- Recovery redirects must preserve the browser's Host, and legacy implicit tokens must be imported explicitly because this SDK's browser client uses PKCE. Configuration references: [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls) and [email templates](https://supabase.com/docs/guides/auth/auth-email-templates).

- Live Supabase Site URL (verified 2026-09-22): `https://miro-kosaygobran-afks-projects.vercel.app/`. `miro-one-omega.vercel.app` also has a legacy callback allowlist entry; it is not the current Site URL. Confirmation and recovery return through `/auth/callback` to a localized account/reset route.
- Local Auth redirects allow `http://localhost:3000/**` and `http://127.0.0.1:3000/**`. A bare `/auth/callback` entry does not cover the application's query-bearing recovery URL. Preserve these local entries and retest redirect acceptance if URL settings change. Old emailed links do not automatically pick up corrected redirect destinations; request fresh ones.
- Keep `127.0.0.1` in Next.js `allowedDevOrigins` alongside the automatically allowed localhost hostname; the installed Next.js version otherwise rejects that origin's development HMR connection and can leave the recovery page loading.
- Customers sign up through `/he/signup` or `/en/signup`; verify email before login. Staff use the same login. CEO/admin authorization is enforced on the server and in database functions.
- CEO security controls are in `/he/admin` and `/en/admin`. Change the temporary password after initial login. Email changes require confirmation; verify inbox delivery with the owner before launch. Add another CEO only after that person has an active, verified account. No CEO can demote/block another CEO; self-deletion requires another active CEO and recent password verification.
- No service-role key is required for the regular account, request, staff or CEO interfaces. Administrative bootstrap credentials belong only in trusted, ignored local/server configuration.
- Run `python3 scripts/verify-database.py` to create a disposable PostgreSQL instance, replay all migrations and test access rules. It needs PostgreSQL server binaries and never connects to the linked database.
- Run `npx supabase@latest db push --linked --dry-run` before a reviewed migration rollout. Validate migrations locally/staging before applying them. `npx supabase@latest db lint --linked --fail-on error` validates the linked public schema.
- `PORT=3102 PLAYWRIGHT_BASE_URL=http://127.0.0.1:3102 npm run test:e2e` builds and tests the website with isolated preview ports. Actual inbox delivery is a separate owner check.
- Account deletion removes auth/profile and owned dependent records through foreign keys. Service/order/audit records may remain with the user link cleared; review contact fields, audit details and legally required retention before public launch. Existing Speed Insights from main remains enabled and should be covered by the privacy review.

## Enquiry endpoint (/api/enquiries)

- Public enquiry intake for the storefront contact form (`src/app/api/enquiries/route.ts`). Accepts localized POSTs with `name`, `email`, `phone`, `message`, optional `productId` and `variantId`, a `company` honeypot and an `elapsedMs` time check. Older pages may still send `startedAt`.
- The contact form waits for a minimum page age of two seconds using a monotonic clock. Only a successful response with a nonempty `requestId` clears the draft. Honeypot and early submissions receive `{ ok: true }` without a reference and create no record. Validation returns 400, origin failures 403, throttling 429 and dependency failures 503.
- The database checks five submissions per minute and 30 per hour for the trusted client IP. Local and self-hosted requests share the unknown bucket without a supported ingress.
- The database records each accepted contact submission in `service_requests` with `status='new'` and a matching audit event. Managers can find it in Requests.
- The isolated enquiry run above checks a real local insert and matching audit event, failure recovery, validation, throttling and bilingual browser behavior. The browser uses the unprefixed `/api/enquiries` route.
- Privacy: enquiries store personal contact details; include them and their retention in the privacy review before launch (see LEGAL_CHECKLIST_IL.md).

## Local verification without credentials

- `python3 scripts/verify-database.py` works on machines without system PostgreSQL if PATH contains user-space binaries: `npm i embedded-postgres` in a scratch dir provides `initdb/pg_ctl/postgres` under `node_modules/@embedded-postgres/<platform>/native/bin`, and `psql` can be added there by `apt-get download postgresql-client-<ver>` + `dpkg -x` (no root). Verified 2026-09-27: 20 migrations + 4 SQL test files pass on PostgreSQL 18.
- `scripts/verify-design.mjs` skips the store interaction step (with an explicit SKIP line) when the catalog is empty, which is the honest production behavior without a seeded database since the mock fallback is dev-only. For full store-interaction coverage, run it against staging/production data.

## Store design studio and reference catalog — 2026-10-02

See `docs/CUSTOMER_DESIGN.md` for controls, storage/asset provenance and outstanding owner actions.

- CEO/admin route: `/he/admin/store-design` or `/en/admin/store-design`. CEO edits/publishes; admin previews only. Existing product selection, promotions and badges stay in Store Merchandising.
- The linked Supabase received `20261202010000_storefront_brand_logo_background.sql` on 2026-12-02. Apply it in other environments before the CEO publishes the white backplate for Dark mode. The existing design revision protects the logo option and the rest of the design in one publication, audit and catalog change signal. The legacy design projection and writer continue to work with earlier builds.
- The linked Supabase also received `20261202020000_storefront_rail_idle_delay.sql` on 2026-12-02. Apply it after the logo background migration in other environments before the CEO publishes a custom **Rail resume delay**. The default is 10 seconds. Earlier design readers and writers retain their existing contract.
- Apply `20261202030000_storefront_fractional_rail_idle_delay.sql` before the CEO publishes half-second values. The current editor accepts 1 to 300 seconds in 0.5-second steps. Earlier storefronts receive the rounded whole-second value. An earlier editor preserves precision when it saves the displayed whole-second value with other design changes.
- Applied migrations: `20261002010000_storefront_design.sql`, `20261002020000_public_inventory_defaults.sql` and `20261002030000_storefront_design_conflicts.sql`. Public design and inventory-default RPCs expose only their explicit public projection. Changes bump the existing catalog signal for Realtime/poll refresh.
- Use a valid official Supabase CLI binary and `db push --linked --dry-run` before live migration application. The preinstalled signed binary terminated with code 137 on this workstation; the official downloaded 2.118.0 binary worked with the existing authenticated CLI session. No OS security setting was changed.
- The old media migration can skip storage setup under a role without schema ownership. The missing `product-media` bucket was provisioned through Storage API using its documented public/image-only/5 MB settings. All 30 original catalog SVG URLs were fetched successfully after publication; 120 image rows now use durable storage URLs.
- `node scripts/seed-reference-catalog.mjs` previews the additive import; `--apply` publishes artwork then adds missing models. Existing matching models and owner media are preserved. `scripts/publish-reference-assets.mjs --apply` changes only image rows still pointing at the matching original local paths; it does not replace later owner uploads.
- `node scripts/verify-customer-design.mjs` is opt-in live QA. It creates/deletes a disposable account, uploads/removes a QA SVG, temporarily changes/restores the public design and verifies a second open storefront. Run against a local production build via `CUSTOMER_BASE_URL`; inspect its evidence file and cleanup output. It does not send messages or submit real customer requests.
- Browser regression command: `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3112 PLAYWRIGHT_REUSE=1 npx playwright test tests/store-overlays.spec.ts tests/store-cart.spec.ts tests/store-merchandising.spec.ts --project=chromium --workers=2`. Menu role display uses session fixtures; actual permissions are checked separately by live QA and SQL tests.
- Source and hosted database changes do not automatically deploy frontend code. Publish the reviewed frontend through the existing release process to expose the new studio/customer UI on the production alias. Live catalog SVG URLs already work independently of that deployment.

- Live concurrency QA found that raising application revision conflicts as SQLSTATE `40001` causes hosted PostgREST retries until timeout. Added `20261002030000_storefront_design_conflicts.sql` to return `PT409` instead, with unchanged CEO authorization/row locking/audit. Use application conflict codes for revision mismatches, reserving engine serialization errors for actual transaction anomalies. References: [Supabase troubleshooting](https://supabase.com/docs/guides/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b), [PostgREST custom status codes](https://postgrest.org/en/v14/references/errors.html).

## Version 0.1.0 Git release and Preview configuration

- Release branch `0.1.0`, package/lock `0.1.0`, PR #7: https://github.com/kosaygobran-afk/miro/pull/7. Full reviewer scope/checks/limits are in `docs/releases/0.1.0.md` and submitted PR reviews. Merge preserves the branch history; final remote-main ancestry verification is posted on the PR.
- The first Git-connected Preview failed because the Preview environment was empty. Public `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are now configured specifically for Preview branch `0.1.0`. The private key was not copied. Public browsing can use its restricted anonymous projection; management APIs return explicit unavailable configuration when a private server key is absent.
- To diagnose Git deployment failures, inspect the Vercel check and `npx vercel inspect <deployment-id> --logs`. Adding environment variables affects subsequent deployments, so rebuild after a configuration change. Do not expose values in logs or commit a CLI environment export. Check Production rollout independently after a main merge; preserve existing Production settings.

## Animation settings and protected appearance backup — 2026-10-02

The additive migrations `20261002040000_animation_settings.sql` and `20261002050000_appearance_version_backup.sql` are applied to the linked database. Both were tested in isolated PostgreSQL; each linked dry run listed only its intended migration before application. There are now 35 migrations and ten SQL suites. Do not overwrite the protected `appearance_version_1_backup` row, even through service credentials; it is intentionally immutable.

Active CEO saves use the dedicated animation API/RPC with current revision, same-origin validation and an atomic audit. Anonymous reads use only the public presentation projection. If a new environment is missing these migrations, editing returns a reviewable unavailable error and public rendering retains safe defaults. The Version 1 restore prepares a draft and requires explicit Save; it does not roll back owner business content. Read `docs/ANIMATION_SYSTEM.md` for the full control/restore guide.

Use `REPORTING_OUTPUT_DIR` and `CONSOLE_OUTPUT_DIR` for new QA evidence so historical release records are preserved. Verification scripts use disposable authentication actors and retain private console screenshots in `/tmp`; their business saves are mocked or invalid/denied. Clean up actors in `finally`. Final device/accessibility and existing legal/privacy/catalog approval remain launch owner actions.

## Catalog connectivity and recovery — 2026-10-21

- `src/lib/store-data.ts` gives the parallel catalog projections and inventory-defaults read one shared 12-second abort deadline. The installed PostgREST SDK already retries safe reads; do not stack another retry loop or reset the deadline between attempts. Role-price reads have their own bounded deadline. This budget does not cover all auth/layout work and is not a total page-load SLA.
- `StoreCatalog.error === "unavailable"` distinguishes failed reads from a genuinely empty catalog. Home/category/detail pages must check it before filtering or calling `notFound()`. `CatalogUnavailable` provides Hebrew/English polite status feedback and an explicit refresh button with pending feedback. Expected upstream failures emit a payload-free warning; unexpected programming failures retain error diagnostics. Never include raw database errors, credentials or session data in the public message.
- Retry performs a fresh server render under the current session. Preserve request-scoped rows, stock, RLS, role pricing and hidden-product checks; do not persist an outage fallback or reuse another visitor's last catalog. No automatic write/payment retries were added.
- For a recurrence, check `/api/auth/session`, HTTP timing for `/he` and `/en`, then read-only Supabase connectivity using the configured public key without printing it. A reachable localhost port does not prove its upstream database is reachable. Inspect the server log's availability warning and the rendered retry state separately from unexpected exceptions.
- Regression command: `node --test tests/unit/store-data-loading.test.mjs tests/unit/animation-data-performance.test.mjs tests/unit/catalog-routes.test.mjs tests/unit/catalog-unavailable.test.mjs`. Coverage includes installed-SDK retry/cancellation, failed-read recovery, per-visitor isolation, category/detail outage handling and both localized retry controls.

## CEO customer messages — 2026-12-15

- The message icon next to Image alerts opens the eight newest open requests. Select a message to read the full enquiry or checkout details, assign it, or update its status. **All open requests** opens the paginated queue. The **Open** filter includes New, In progress and Waiting for customer across all sources.
- Reading and assigning keep the request in the count. Closing a request or marking it as Spam removes it after the server confirms the update and the count refreshes. Reopening it restores the badge. The count reflects the team's shared queue.
- With the inbox closed, `GET /api/management/requests?view=open-count` returns only an exact count. The console refreshes on entry, navigation, return to the tab, confirmed request changes and every 45 seconds while visible. A failed refresh shows a warning and preserves the last successful count. The request endpoints require the existing active CEO or admin permission. The topbar shortcut is CEO-only.

## CEO catalog image alerts — 2026-12-13

- The bell beside the language switch lists the affected product, gallery image position or legacy reference, source host, reason and last check. Click the product to open Media. For a broken gallery image, upload an approved replacement and remove the old entry. For an older fallback reference without a gallery row, use **Remove legacy link** in the bell and confirm. That action verifies the reviewed reference, then uses the usual audited product writer.
- Opening the CEO console, navigating within it, or returning to a visible tab refreshes the saved report and checks the next batch of due sources. The bell updates while closed. **Check now** also retries previously failed sources after a short cooldown. If a scan fails, the dialog keeps saved findings visible with a refresh warning. A bounded daily Vercel job at 03:00 UTC adds coverage while the console is closed, using the existing `CRON_SECRET`. Larger catalogs can span multiple runs. Checks cover HTTP/image response availability and configured local files. The browser still handles decode failures. [Vercel Cron limits](https://vercel.com/docs/cron-jobs/usage-and-pricing) · [Vercel cron authentication](https://vercel.com/docs/cron-jobs/manage-cron-jobs#securing-cron-jobs)
- The linked database received `20261213020000_catalog_image_health.sql` on 2026-12-15. Apply it in other environments before deploying the bell and worker. A `PGRST202` on the service-only `catalog_image_health_report` RPC warrants a migration ledger check. The report and scan APIs are CEO-only. The daily route requires the scheduler credential and returns aggregate counts. Alerts retain a source fingerprint, outcome and time, and disappear once a failed reference is removed or a later check succeeds. The alert displays the host and HTTP code. Upstream bodies and URL query values stay out of the report.

## Local management configuration recovery — 2026-10-22

- Current management clients require the server-only `SUPABASE_SECRET_KEY` variable. A working public catalog/readiness endpoint does not validate it. The legacy `SUPABASE_SERVICE_ROLE_KEY` variable alone is not consumed by `src/lib/supabase/admin.ts`; do not alias it without validating the actual credential against the configured project.
- This Linux checkout retained an older local environment without the canonical variable, and its legacy private key returned HTTP 401. Authenticated Supabase CLI access retrieved an existing modern secret for the matching configured project. Read-only privileged checks passed before writing only `SUPABASE_SECRET_KEY` to ignored `.env.local` with permissions 0600. No key was created/rotated and no Vercel variable was changed.
- Keep secrets out of command arguments, tool output, Git and QA reports. Capture `projects api-keys --reveal --output json` programmatically and validate without printing credential values. Never overwrite a working local key with a masked Vercel environment export or an old editor buffer. Reload the development server if it does not pick up the environment change.

## Calculator history RPC recovery — 2026-10-22

- A calculator-history GET failure can be schema drift even when the migration list matches. `PGRST202` means the API cannot find the requested function/signature; inspect `pg_proc` before assuming the API schema cache is stale. The connected database lacked only `get_calculator_history(integer)`, while the table and save/clear RPCs existed.
- Migration `20261022010000_restore_calculator_history_read.sql` restores the read function and notifies the schema cache. Preserve session-client reads, explicit active admin/CEO authorization, own-user filtering and revoked direct table/anonymous access. Do not replace the RPC with service-role reads or replay the original migration's drop/create/write setup against owner history.
- API missing-RPC responses use safe HTTP 503; failed history reads must not be represented as an empty history array. Verify real authenticated GETs and own-user isolation with disposable accounts and cleanup. Source publication and database migration application remain separate checks.
