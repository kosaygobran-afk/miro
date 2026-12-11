# Launch checklist

Updated December 11, 2026. The status below reflects the latest local evidence on `0.1.9`. See the acceptance matrix for evidence by environment and the owner guide for launch approvals. [Acceptance matrix](CURRENT_ACCEPTANCE_MATRIX.md) · [Owner guide](OWNER_LAUNCH_GUIDE.md)

## Engineering and rehearsal

| Area                | Acceptance requirement                                                                         | Status                  | Owner and action                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------- |
| Security            | Authorized management GET and HEAD, private responses and protected mutations                  | FIXED                   | Engineering maintains the loopback and hosted-ingress regression coverage                    |
| Security            | Rate-limit ingress trust, uploads, private storage and privileged MFA                          | OPEN                    | Engineering reviews remaining boundaries and rehearses adverse conditions                    |
| Security            | Repository export cleanup and owner review of public history                                   | PREPARED                | Release owner reviews the source change and decides repository policy                        |
| Database            | Clean migration replay, SQL access and inventory concurrency checks                            | FIXED                   | Database operations uses the local replay as the rehearsal baseline                          |
| Database            | Hosted migration parity and worker isolation                                                   | OWNER APPROVAL REQUIRED | Database owner inventories the linked schema, rehearses and approves the rollout             |
| Database            | Hosted backup restoration and monitored recovery                                               | OWNER APPROVAL REQUIRED | Database operations verifies hosted recovery. The disposable restore passed                  |
| Customer experience | Guest, customer and worker account isolation and role-price failure handling                   | FIXED                   | Engineering repeats disposable pricing and ownership checks before rollout                   |
| Customer experience | Bilingual browse, checkout replay, lost response, shopping import and staff processing journey | LOCALLY VERIFIED        | QA repeats the request-only journey on the approved staging release                          |
| Customer experience | RTL/LTR, keyboards, zoom, all color modes and screen-reader workflows                          | PARTIAL                 | Accessibility QA completes bilingual device, screen-reader and route coverage                |
| Customer experience | Camera category on the live-data storefront in iPhone Safari                                   | OPEN                    | QA compares the failing simulator session with a healthy runtime and repeats port 3000       |
| Management          | Users refresh in both locales and CEO-only role changes                                        | FIXED                   | QA includes adjacent management workspaces in the full suite                                 |
| Management          | Creation and editing of catalog, settings, suppliers, services and requests                    | PARTIAL                 | QA follows the exact operation gaps in the management workspace report                       |
| Inventory           | Reservation and POS stock concurrency                                                          | FIXED                   | Engineering retains database concurrency coverage and checks complete workflows in rehearsal |
| POS                 | Bilingual software, fullscreen, payment review and recovery                                    | PARTIAL                 | QA completes browser, recovery and finance cases in disposable data                          |
| POS                 | Physical barcode scanner, printer and cash drawer                                              | POSTPONED               | QA and the owner schedule the hardware session                                               |
| Performance         | Local production routes, responsiveness, image contracts and scalability budget                | PARTIAL                 | Engineering extends the baseline to authenticated routes, representative images and load     |
| SEO                 | Canonical URL and public Product offer price, preview robots and sitemap                       | FIXED                   | Release verifies the approved canonical domain after deployment authorization                |
| SEO                 | Canonical content, rights and search engine account acceptance                                 | OWNER APPROVAL REQUIRED | Business owner approves catalog content and public domain                                    |
| Infrastructure      | Local build and disposable browser checks                                                      | LOCALLY VERIFIED        | Release engineering verifies the expanded workflow after authorized publication              |
| Infrastructure      | Deployment, hosting plan, scheduled capacity and alerting                                      | OWNER APPROVAL REQUIRED | Owner approves deployment and future capacity separately                                     |
| Infrastructure      | Outbox reconciliation cadence and alerting                                                     | OPEN                    | Engineering verifies hosted recovery and alerts. Local lease recovery passed                 |

## Commercial and owner acceptance

| Area             | Acceptance requirement                                                               | Status                  | Owner and action                                                                |
| ---------------- | ------------------------------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------------------------- |
| Legal            | Hebrew and English terms, privacy, accessibility and required commercial disclosures | OWNER APPROVAL REQUIRED | Business and counsel review applicable obligations and published text           |
| Legal            | Retention, deletion, consent, tracking and historic request review                   | OWNER APPROVAL REQUIRED | Privacy owner approves the policy, process and evidence                         |
| Payments         | Approved merchant provider and real sandbox acceptance                               | EXTERNALLY BLOCKED      | Owner selects the provider and approves the separate sandbox session            |
| Payments         | Website payment, refunds and confirmed reconciliation                                | EXTERNALLY BLOCKED      | Finance, provider and engineering complete the authorization and recovery gate  |
| Accounting       | Official fiscal issuance, business identity, allocation and signing                  | EXTERNALLY BLOCKED      | Accountant and business owner approve the independent process and test it       |
| Accounting       | Financial report reconciliation, expenses, tax and corrections                       | NOT VERIFIED            | Finance and QA verify complete scenarios and their saved artifacts              |
| Owner acceptance | Real SMTP, authentication links and inbox delivery                                   | OWNER APPROVAL REQUIRED | Owner approves sender/domain and real delivery checks                           |
| Owner acceptance | Product catalog cleanup, images, prices and store copy                               | OWNER APPROVAL REQUIRED | Catalog owner verifies live items and usage rights                              |
| Owner acceptance | Physical devices and bilingual screen-reader acceptance                              | OWNER APPROVAL REQUIRED | QA and owner schedule the physical check and record remaining simulator results |
