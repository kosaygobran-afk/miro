# Management workspace and POS software verification

Updated 2026-12-11. This evidence uses synthetic catalog rows, accounts and transactions in disposable PostgreSQL databases. The management route suite uses actual Next.js pages and APIs through local PostgREST, with a loopback Auth double for synthetic identities. The POS and finance verifiers use actual Next.js routes and a narrow loopback fixture that calls PostgreSQL. Business gates for live payments and official fiscal issuance stay in effect.

## Management routes

The browser suite derives the route inventory from the management `page.tsx` files. The completed Chromium run passed all 56 Hebrew and English renders across 28 routes and all 11 workflow and access checks. It checks the protected shell, visible heading, document language, reading direction, loading markers and each applicable workspace's primary API read. The report recorded zero page failures and zero navigation retries. Operation checks below identify the paths that also verified saved state.

| Route under `/[locale]/admin` | Local evidence                                                                                                                                                                     | Open verification                                                                                                            |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `/`                           | Overview render and audit activity timestamp hydration. Scoped unit tests cover independent reads, unavailable panels and authorization before database calls.                     | Dashboard filters and a populated sales-period comparison in the browser.                                                    |
| `/accounts`                   | Account workspace and initial accounts/user directory reads.                                                                                                                       | Paid account detail, date/source filters, paging, refund history and CSV reconciliation.                                     |
| `/analytics`                  | Initial analytics request and render. Unit fixtures cover product/daily totals, date bounds and failed queries.                                                                    | Interactive report filters, charts, export and large-catalog performance.                                                    |
| `/audit`                      | Audit page and initial list read with fixture events.                                                                                                                              | Actor/action/date filters, pagination and recovery in the rendered workspace.                                                |
| `/cash`                       | Cash workspace and cash data read.                                                                                                                                                 | Open, reconcile and close shifts from both languages, including interrupted saves.                                           |
| `/categories`                 | Actual API create, duplicate rejection, partial rename with ordering retained and product-count readback.                                                                          | Create/edit via the category form, child constraints and media replacement from the browser.                                 |
| `/commerce-reports`           | Report and payment-list requests from the page.                                                                                                                                    | Populated report and export comparison across date boundaries and settlement cohorts.                                        |
| `/customers`                  | Customer list, email search, active filter, detail read, invalid ID rejection and empty fixture sales history.                                                                     | Populated customer histories and search/empty/error/recovery through the browser controls.                                   |
| `/documents`                  | Documents, sales, intents and document settings read by the workspace.                                                                                                             | Saved-draft workflow and full preview evidence are tracked below. Official issuance and storage delivery remain owner-gated. |
| `/expenses`                   | Expense workspace and initial expense list read.                                                                                                                                   | Create/edit/reopen, attachment lifecycle, approval and reporting verification are tracked below.                             |
| `/finance`                    | Finance page and initial finance report read.                                                                                                                                      | Populated finance UI filters and exported totals with sales, payments, refunds and expenses together.                        |
| `/integrations`               | Integration, business identity and queue readiness read.                                                                                                                           | Provider setup, hosted queue alerts, restricted writes and recovery in a production-like environment.                        |
| `/inventory`                  | Search, status filter, two pages, saved stock correction, stale correction rejected with HTTP 409, insufficient stock rejected, and one recorded movement.                         | Count adjustment via the UI, reservation-aware recovery and supplier receipt/transfer workflows.                             |
| `/pos`                        | POS software coverage below.                                                                                                                                                       | Physical scanners, printers and cash drawer acceptance.                                                                      |
| `/products`                   | Actual API create, field validation, duplicate rejection, filters and second page. SQL readback confirms one row and one creation audit.                                           | Table actions and pagination from the browser controls, media and variant editor workflows.                                  |
| `/products/[id]`              | Draft edit read back through the real detail API, with an editor render for the created fixture.                                                                                   | Form save/reopen, optional-offer edits, concurrent revisions and validation states in the editor.                            |
| `/products/new`               | New-product page renders and loads category options. Create validation exercised through the API.                                                                                  | Submit, error feedback and redirect from the new-product form in both languages.                                             |
| `/recurring`                  | Recurring workspace render and read.                                                                                                                                               | Consent, scheduling, cancellation and permitted retries require the approved recurring provider and terms.                   |
| `/requests`                   | Request queue and staff directory reads. The separate shopper acceptance verified bilingual persisted checkouts, queue visibility and an actual status update.                     | Assignment, advanced filters, pagination and retry from the operator UI.                                                     |
| `/sales`                      | Sales workspace and initial list read. The separate POS run recorded and reconciled a synthetic sale.                                                                              | Filter, reopen and export that sale through the sales workspace.                                                             |
| `/services`                   | Service editor route and initial services read.                                                                                                                                    | Create/edit, Hebrew and English saved copy, publish, pagination and recovery from the workspace.                             |
| `/settings`                   | Settings directory, tax, animation and glass reads.                                                                                                                                | Save/reopen and conflict handling across all applicable subsections.                                                         |
| `/settings/page-copy`         | Bilingual page-copy editor render and read.                                                                                                                                        | Draft/edit/publish, revision conflict, atomic audit and public readback through the UI.                                      |
| `/settings/website-images`    | Website-images workspace and its settings/design reads.                                                                                                                            | Upload, replacement, publication, failure recovery and asset permissions.                                                    |
| `/store-design`               | Store Design and website design reads. Prior local API/SQL evidence verifies the CEO rail-idle save, revision conflict and audit.                                                  | Full draft publish and reopening sequence, brand artwork and background options.                                             |
| `/storefront-merchandising`   | Merchandising workspace render and badge/product-rail reads.                                                                                                                       | Create/edit/reorder/publish, promotions, validation and save recovery through the UI.                                        |
| `/suppliers`                  | Browser empty state, HTTP 503 on first save, field retained, explicit retry, one persisted supplier, reopen and edit. API test exercises partial edits to a disabled USD supplier. | Paging through a large supplier list, referenced supplier deactivation and browser-side validation in Hebrew.                |
| `/users`                      | User-directory render, name and worker/active filters, distinct first/second pages, admin change denied.                                                                           | CEO status/role update and rollback from the browser, plus filters and paging on large lists.                                |

## Runtime findings

- Partial supplier updates inherited the create defaults for currency and active status. In the original fixture run, editing only notes changed the saved currency from USD to ILS and activated the supplier. The PATCH schema now preserves both fields when omitted.
- The Hebrew overview rendered different relative-time labels in Node and Chromium. The server now passes one localized timestamp label for both renders. Older absolute timestamps use Israel time.
- The test Auth gateway lacked the admin read methods used to resolve customer email addresses, causing a fixture-only 503. It now serves those reads for synthetic actors only with the private fixture key.
- Host idle sleep interrupted a previous browser run. The verifier now saves results as each check completes and isolates each route in a fresh page. It records one retry for a navigation transport failure. Content and API assertions keep their original failure behavior. The completed rerun used a temporary idle-sleep assertion and waited for each workspace's own data request.

## POS and finance evidence

- The Chromium POS run passed 30 layout cases across Hebrew and English, three themes and 320–1920 px, plus 15 axe scans. The four flows covered search/filter/paging, keyboard barcode and variant selection, customer dialog, fullscreen return, a recorded cash sale with change, one stock movement after a lost response, catalog boundaries and payment uncertainty through an explicit browser response fixture.
- WebKit completed 18 layout cases and 11 axe scans before a Clear-button action timed out in Hebrew, dark mode at 1440 px. The report recorded zero uncaught page errors before that timeout. A screenshot shows the cart and Clear control at the point of failure.
- The six focused money, refund, reporting and document unit suites passed 46 tests. They cover exact agorot rounding, discounts and VAT, split tenders, disabled and uncertain refund handling, report date boundaries, and read-only draft previews. Poppler checked 42 generated PDFs over 93 pages, with 64 alignment and 196 completeness checks and zero failures. Visual inspection covered the English and Hebrew A4 quote and both pages of the 80 mm receipt in each language.
- The document browser run passed all 32 document, language and A4/80 mm combinations through HTML, PDF and native print. It verified authorized access, current printable identity, immutable saved snapshots, draft-only output, no writes and responsive themes. The adjacent finance replay reached its 45-second navigation timeout at the Hebrew Cash workspace. The isolated document result remains valid. Evidence is under `test-results/management-pos-acceptance/20261209-finance/`.
- The December 11 optimized finance rerun then passed 182 locale, width and theme renders across expenses, documents, cash, recurring, integrations, reports and POS. The browser saved an expense and a signed cash correction through Next.js, and the harness read both back from disposable PostgreSQL. It also verified the expense report amount, idempotent payment replay, reduced-motion modes and rejection of unauthenticated writes. Evidence is under `test-results/dec11-verification/finance/`.

## Local commands and evidence

Run the fixtures serially on hosts with limited memory. They select ephemeral loopback ports and discard their PostgreSQL cluster after exit. Set `MIRO_POSTGREST_BIN` to an installed local PostgREST executable or its local wrapper.

```sh
MANAGEMENT_WORKSPACE_REVIEW=1 COMMERCE_PRODUCTION=0 \
  MIRO_POSTGREST_BIN="$PWD/test-results/database-rail-acceptance/tools/postgrest-local" \
  COMMERCE_OUTPUT_DIR="$PWD/test-results/management-pos-acceptance/20261209-workspaces-fresh" \
  python3 scripts/verify-commerce-integration.py

POS_REVIEW=1 POS_ENGINES=chromium,webkit COMMERCE_PRODUCTION=0 \
  COMMERCE_OUTPUT_DIR="$PWD/test-results/management-pos-acceptance/pos-rerun" \
  python3 scripts/verify-commerce-integration.py

COMMERCE_PRODUCTION=1 \
  COMMERCE_OUTPUT_DIR="$PWD/test-results/dec11-verification/finance" \
  python3 scripts/verify-commerce-integration.py

node --test tests/unit/management-loading.test.mjs

COMMERCE_PDF_OUTPUT_DIR="$PWD/test-results/management-pos-acceptance/renderer" \
  node --test --test-concurrency=1 tests/unit/commerce-money.test.mjs \
  tests/unit/pos-cart-money.test.mjs tests/unit/commerce-refund-service.test.mjs \
  tests/unit/management-reporting.test.mjs tests/unit/commerce-documents.test.mjs \
  tests/unit/document-preview-api.test.mjs

python3 scripts/verify-document-pdf-layout.py test-results/management-pos-acceptance/renderer
```

Keep `management-workspaces.json`, POS reports, screenshots and service logs in the ignored output directories. The management loading unit suite passed all eight tests after the timestamp change.

## Remaining acceptance

The outstanding runtime work includes the full CRUD and recovery paths listed in the route table, browser-assisted discount and insufficient-stock acceptance, populated reports and draft document preview evidence. QA owns handheld, screen-reader and physical POS hardware checks. Accounting and provider owners retain fiscal, live payments, settlement matching and refund certification. Test data is synthetic and confined to the disposable fixture.
