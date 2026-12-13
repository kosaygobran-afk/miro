# Launch checklist

## Engineering and rehearsal

[Payment engineering checklist](../commerce/PAYMENT_READINESS_HANDOFF.md) · 2026-12-13. CEO method controls, wallet support, price and delivery parity, existing-intent pause behavior, and responsive payment recovery remain open alongside merchant acceptance.

| Area                | Acceptance requirement                                                                         | Status                  | Owner and action                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------- |
| Security            | Authorized management GET and HEAD, private responses and protected mutations                  | FIXED                   | Engineering maintains the loopback and hosted-ingress regression coverage                    |
| Security            | Rate-limit ingress trust, uploads, private storage and privileged MFA                          | OPEN                    | Engineering reviews remaining boundaries and rehearses adverse conditions                    |
| Security            | Repository export cleanup and owner review of public history                                   | PREPARED                | Release owner reviews the source change and decides repository policy                        |
| Database            | Clean migration replay, SQL access and inventory concurrency checks                            | FIXED                   | Database operations uses the local replay as the rehearsal baseline                          |
| Database            | Hosted migration parity and worker isolation                                                   | OWNER APPROVAL REQUIRED | Database owner inventories the linked schema, rehearses and approves the rollout             |
| Database            | Hosted backup restoration and monitored recovery                                               | OWNER APPROVAL REQUIRED | Database operations verifies hosted recovery. The disposable restore passed                  |
| Customer experience | Guest, customer and worker account isolation and role-price failure handling                   | FIXED                   | Engineering repeats disposable pricing and ownership checks before rollout                   |
| Customer experience | Bilingual browse, checkout replay, lost response, shopping import and staff processing journey | NOT VERIFIED            | QA exercises the complete journey from storefront to request queue                           |
| Customer experience | RTL/LTR, keyboards, zoom, all color modes and screen-reader workflows                          | NOT VERIFIED            | Accessibility QA runs the bilingual acceptance checklist                                     |
| Management          | Users refresh in both locales and CEO-only role changes                                        | FIXED                   | QA includes adjacent management workspaces in the full suite                                 |
| Management          | Creation and editing of catalog, settings, suppliers, services and requests                    | NOT VERIFIED            | QA covers save, error, revision conflict, and reopen flows with synthetic data               |
| Inventory           | Reservation and POS stock concurrency                                                          | FIXED                   | Engineering retains database concurrency coverage and checks complete workflows in rehearsal |
| POS                 | Locale, fullscreen, scanner, printer, cash drawer, payment review and recovery                 | POSTPONED               | QA and the owner schedule the hardware and device session                                    |
| Performance         | Local production routes, responsiveness, image contracts and scalability budget                | NOT VERIFIED            | Engineering records cold and warm representative browser measurements                        |
| SEO                 | Canonical URL and public Product offer price, preview robots and sitemap                       | FIXED                   | Release verifies the approved canonical domain after deployment authorization                |
| SEO                 | Canonical content, rights and search engine account acceptance                                 | OWNER APPROVAL REQUIRED | Business owner approves catalog content and public domain                                    |
| Infrastructure      | Local build and CI basics                                                                      | FIXED                   | Release engineering adds appropriate disposable database/browser checks and branch rules     |
| Infrastructure      | Deployment, hosting plan, scheduled capacity and alerting                                      | OWNER APPROVAL REQUIRED | Owner approves deployment and future capacity separately                                     |
| Infrastructure      | Outbox reconciliation cadence and alerting                                                     | OPEN                    | Engineering verifies hosted recovery and alerts. Local lease recovery passed                 |

## Commercial and owner acceptance

| Area             | Acceptance requirement                                                               | Status                  | Owner and action                                                               |
| ---------------- | ------------------------------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------------------------ |
| Legal            | Hebrew and English terms, privacy, accessibility and required commercial disclosures | OWNER APPROVAL REQUIRED | Business and counsel review applicable obligations and published text          |
| Legal            | Retention, deletion, consent, tracking and historic request review                   | OWNER APPROVAL REQUIRED | Privacy owner approves the policy, process and evidence                        |
| Payments         | Approved merchant provider and real sandbox acceptance                               | EXTERNALLY BLOCKED      | Owner selects the provider and approves the separate sandbox session           |
| Payments         | Website payment, refunds and confirmed reconciliation                                | EXTERNALLY BLOCKED      | Finance, provider and engineering complete the authorization and recovery gate |
| Accounting       | Official fiscal issuance, business identity, allocation and signing                  | EXTERNALLY BLOCKED      | Accountant and business owner approve the independent process and test it      |
| Accounting       | Financial report reconciliation, expenses, tax and corrections                       | NOT VERIFIED            | Finance and QA verify complete scenarios and their saved artifacts             |
| Owner acceptance | Real SMTP, authentication links and inbox delivery                                   | OWNER APPROVAL REQUIRED | Owner approves sender/domain and real delivery checks                          |
| Owner acceptance | Product catalog cleanup, images, prices and store copy                               | OWNER APPROVAL REQUIRED | Catalog owner verifies live items and usage rights                             |
| Owner acceptance | Physical devices and bilingual screen-reader acceptance                              | OWNER APPROVAL REQUIRED | QA and owner schedule the physical check. Simulator browsing passed            |
