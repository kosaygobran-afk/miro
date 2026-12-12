# Database rollout

## Current source and hosted compatibility

The December 5 ledger listed 71 of 84 versions. The December 8, 2026 read-only comparison found **71 of 85 source migrations** at that checkpoint, with no hosted versions absent from source. It confirmed the original rail delay and the fractional revision `20261202030000` on the hosted ledger. The pending sequence below also includes the local commerce input-bounds and notification replay migrations. Refresh the ledger and compare the installed function definitions before scheduling a rollout. [Local rehearsal](../../scripts/verify-database.py)

Vercel inspection on December 7 traced both documented production aliases to the Ready deployment for `96e67a0`. Its public health endpoint returned HTTP 200 with database readiness, `commerce.configured` false and official issuance disabled. This commit uses service-role clients for enquiry, tracking and management rate limits. The current hosted limiter still grants execution to `anon`, `authenticated` and `service_role`. Release engineering must verify the matching build and its configured service credentials before restricting execution. [Production deployment](https://vercel.com/kosaygobran-afks-projects/miro/45i9BCm3pSQyFiCyxdcP9iDVzYLM) · [Production health](https://miro-one-omega.vercel.app/api/health)

- **Worker requests.** The hosted policy still permits active workers to read someone else's request when assigned to it. Two historical assignments meet that predicate. The installed request updater has its expected three arguments. The checkout writer has its expected five arguments and exactly one legacy customer-only eligibility predicate. The worker migration preserves historical assignments, restricts management operations and adds worker ownership eligibility to checkout recording. [Worker migration](../../supabase/migrations/20261125100000_worker_customer_access.sql)
- **Account privacy.** The current hosted role-price policy combines active role matching with `catalog_product_visible(product_id)`. The corrected pending migration preserves the installed predicate and adds the active-role requirement. The new upgrade fixture reproduces the hidden-price exposure from replacing the predicate and verifies access to the matching visible price and denial after suspension. The pending restrictive account policies also protect direct reads of requests, orders, order items, invoices and saved products. [Privacy migration](../../supabase/migrations/20261204010000_account_status_privacy.sql) · [Upgrade fixture](../../supabase/tests/upgrades/20261204010000.sql)
- **Other hosted dependencies.** The paginated directory, outbox status and catalog report functions and active-product category index are absent. The app can use the bounded directory fallback when its RPC is absent. Keep the hosted catalog visibility predicates and viewer-specific promotion projection during staging review. Catalog and finance owners must reconcile the two observed stock-versus-ledger discrepancies before changing inventory quantities.

## Owner-approved rollout sequence

Database operations must capture the current version list and function, index and policy definitions immediately before the window. Confirm a usable database backup, any required private storage backup and recovery access. Rehearse the exact sequence on an approved restored or sanitized copy, keeping the installed catalog/variant visibility and saved-product policy differences. Authorize the migration window separately before applying SQL. [Operations](../OPERATIONS.md)

| Order | Version          | Change                                                              |
| ----- | ---------------- | ------------------------------------------------------------------- |
| 1     | `20261125100000` | Worker request isolation and checkout ownership                     |
| 2     | `20261204010000` | Active-account privacy, role-price eligibility and audit visibility |
| 3     | `20261125050000` | Inventory defaults and new variant threshold                        |
| 4     | `20261125060000` | Public contact field presence                                       |
| 5     | `20261125070000` | Public storefront VAT schedule                                      |
| 6     | `20261125080000` | Bilingual website page copy                                         |
| 7     | `20261127010000` | Storefront category artwork                                         |
| 8     | `20261201010000` | Commerce replay and data integrity corrections                      |
| 9     | `20261201020000` | Active-product category query index                                 |
| 10    | `20261204020000` | Outbox status, failure list and CEO-only audited requeue            |
| 11    | `20261204030000` | Authorized, paginated management directory                          |
| 12    | `20261204040000` | Read-only catalog quality report                                    |
| 13    | `20261205010000` | Outbox retry limit and quarantine on exhausted leases               |
| 14    | `20261208030000` | Input bounds and dedicated attachment path for commerce RPC writes  |
| 15    | `20261212010000` | Webhook replay flag based on the existing notification event        |
| 16    | `20261205020000` | Server-only rate-limiter RPC after matching app verification        |

1. Apply and verify worker isolation before account privacy. With disposable actors, check that a worker retains their own requests and loses read access to someone else's historical assigned request. Verify that an active admin or CEO sees the unchanged assignment and can reassign or clear it. Verify customer and worker checkout ownership and an identical replay before proceeding.
2. After the account-status migration, confirm an active account receives only its eligible visible role prices. Confirm a suspended account loses access to its private records and a customer cannot read worker pricing. Verify the established management reads with active admin and CEO sessions.
3. Review the remaining additive migrations in the order shown. Verify inventory defaults, the active VAT schedule, bilingual contact and page copy, category artwork, the index definition, directory pagination and the outbox's retry and quarantine behavior before enabling dependent administration functions. Verify ordinary expense saves and the private attachment flow with the commerce RPC bounds in place. In restored staging, use a synthetic notification and immediately repeat it to check that the duplicate reports a replay and returns the same event and outbox IDs. Keep the existing fractional rail projection and verify health after each phase.
4. Confirm that the serving build uses the private limiter client and that authorised verification succeeds through the configured service path. Apply `20261205020000` last. Confirm that `service_role` retains execution and `anon` and `authenticated` cannot call the limiter directly. Exercise enquiry availability and tracking behavior with synthetic data in the approved deployment target.

A restored baseline with the original account-status migration already recorded needs a reviewed forward repair based on its captured pre-migration role-price predicate. Updating the source file only changes future applications of that version. For a disposable staging baseline, rebuild it from the older snapshot and repeat the sequence.

## Disposable rehearsal and recovery

On December 8, the fresh database run and `python3 scripts/verify-database.py --rehearse-018-rollout` both passed on disposable PostgreSQL 17.11 with 85 migrations, 44 SQL suites, 11 concurrency cases and two populated upgrade fixtures. The rollout rehearsal reconstructed the saved 71-version ledger, applied worker isolation before account privacy, and verified that the worker test retained the historical row and assignee. The fixture that mirrors hosted role-price visibility failed on the earlier policy replacement and passed with the corrected predicate. [Verifier](../../scripts/verify-database.py)

The December 9 release-branch replay passed 86 migrations, 45 SQL suites, 11 concurrency cases and both upgrade fixtures. The additional SQL suite covers private commerce access and the new input bounds.

`npm run test:restore` passed a logical dump and restore into an empty disposable cluster, including marker rows, stock and security-definer function grants. Hosted backup retention, private storage recovery, point-in-time recovery and an approved restored staging run remain with database operations. [Restore verifier](../../scripts/verify-backup-restore.py)

Keep the exact applied versions and a compatible application rollback ready. Once the rate limiter is server-only, retain a rollback build that uses the private client. For an unexpected function definition or lock failure, investigate before retrying and prepare a reviewed forward repair that keeps the privacy rules enforced. Only the database owner can approve a hosted restore under the established reconciliation procedure. The rehearsals and hosted inspections left business records, migrations and deployment aliases unchanged.
