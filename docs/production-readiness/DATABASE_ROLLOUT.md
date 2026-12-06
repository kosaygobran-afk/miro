# Database rollout

## Source and hosted baselines

Disposable PostgreSQL 17.11 replayed 85 source migrations, 44 SQL suites, nine concurrency cases, and the targeted release-ledger rehearsal. The upgrade places an assigned request before `20261125100000`, confirms the old exposure, applies the migration and checks that management still sees the original request and assignee. The account-status test verifies the new policies through the `anon` and `authenticated` database roles. The rate-limit test verifies direct `check_rate_limit` calls fail for `anon` and `authenticated` and still work for `service_role`. [Verifier](../../scripts/verify-database.py)

The December 2 review reported 70 of 78 local versions in the linked history. The following list is historical. The December 5 read-only ledger comparison found 71 of 84 versions. Those 84 versions had 13 pending entries; this source pass adds an 85th migration, so fourteen current source versions are absent from that snapshot if hosted state has not changed. Refresh the ledger before scheduling any rollout. All rows below remain pending except the fractional rail delay. Compare hosted function and policy definitions before applying them.

| Version          | Purpose                                                             |
| ---------------- | ------------------------------------------------------------------- |
| `20261125050000` | Inventory defaults and new variant threshold                        |
| `20261125060000` | Public contact field presence                                       |
| `20261125070000` | Public storefront VAT schedule                                      |
| `20261125080000` | Bilingual website page copy                                         |
| `20261125100000` | Worker request isolation and checkout ownership                     |
| `20261127010000` | Storefront category artwork                                         |
| `20261201010000` | Commerce replay and data integrity corrections                      |
| `20261201020000` | Active category query index                                         |
| `20261202030000` | Fractional rail resume delay, after the original delay migration    |
| `20261204010000` | Active-account privacy, role-price eligibility and audit visibility |
| `20261204020000` | Outbox status, failure list and CEO-only audited requeue            |
| `20261204030000` | Authorized, paginated management directory                          |
| `20261204040000` | Read-only catalog quality report                                    |
| `20261205010000` | Outbox retry limit and quarantine on exhausted leases               |
| `20261205020000` | Server-only direct rate-limiter RPC                                 |

The account-status change layers restrictive policies over the installed ownership and visibility policies. It adds no tables or row updates. The earlier worker migration still supplies the request-ownership predicate and validates the checkout writer it replaces. The directory temporarily preserves the old bounded management read when the RPC is absent. Apply the directory migration to enable the new SQL-backed query. The outbox retry migration quarantines exhausted jobs during the next worker claim. The directory and catalog report are read-only. The rate-limiter migration revokes direct execution from `anon` and `authenticated`; first verify that the application version using the private server-side limiter is serving, then apply this migration during a coordinated rollout. Otherwise, older routes may receive permission errors and fail their limiter checks. Confirm active management access and suspension behavior after applying the migrations. [December 2 review](../PROJECT_STATUS.md#2026-12-02--catalog-photo-restoration-and-linked-database-review)

## Backup and restore rehearsal

`scripts/verify-backup-restore.py` starts a disposable source cluster, applies every migration and upgrade fixture, inserts synthetic category/product/variant/outbox marker rows, writes a custom-format `pg_dump`, restores it into a second empty cluster with `pg_restore --no-owner --exit-on-error`, and verifies marker rows, stock quantity and restored function grants under synthetic database roles. The target precreates only the roles required by the dump. The final run passed. This is a local logical-restore rehearsal only: it does not prove hosted backup retention, private storage recovery, point-in-time recovery or the provider's restore procedure. Those remain database-owner actions. [Restore rehearsal](../../scripts/verify-backup-restore.py)

## Owner-approved rollout sequence

1. Database operations captures the linked migration versions and current policy, grant and function definitions using the approved read-only access. Compare the full set of versions and relevant definitions. Record schema and history discrepancies using migration IDs and definitions.
2. Confirm a restorable database backup, private storage backup, recovery privileges and a release window. Rehearse the missing migrations on an approved restored or sanitized staging copy. Check assumptions around the installed `update_service_request` and `record_checkout_request` signatures, saved-product policy variants, the rail delay projection, and index names and predicates.
3. Review the migration ledger and exact rollout SQL with the database owner. Apply the missing changes in dependency order during the authorized window, prioritizing worker request isolation. The account-status restriction follows the worker migration. Publish the matching application version that uses service-role rate-limit checks before revoking public/authenticated function access in `20261205020000`. An unexpected function definition or lock timeout requires investigation before retrying. Publish the corresponding storefront build only after schema verification and separate release authorization.
4. Confirm an active worker sees their own records and assigned price, cannot view a different customer's historically assigned request, and loses private access upon suspension. Confirm a customer cannot read worker prices. A CEO or admin should verify the retained assignment and the permitted reassign/clear workflow using disposable actors. Verify request checkout replay, inventory settings, active VAT, page copy, category artwork, rail timing and health.

## Recovery

Keep the last compatible application deployment and the exact migration versions available. If code rollback is needed, choose a build that can operate on the additive schema and preserves worker isolation. For database errors, stop the rollout, compare applied definitions and issue a reviewed forward repair. Any repair must keep the private-data restrictions in force. Restore data only under the approved backup and financial reconciliation procedure. No hosted restore was exercised in this pass.
