# CEO and admin console review · 24 December 2026

## Where to find each tool

The top bar shows your section and page name. On phones, tap the menu at the start of the bar to open the section list. The current section stays open. The numbers count pages in each group. Use the arrows beside Overview to expand or collapse the other groups together.

On a tablet, **Find pages** sits beside **Tools**. On a phone, open the four-square **Tools and display** button to find it. The same panel contains POS, Calculator, Store, display density, the three color modes, scrolling text and language. Desktop screens show those controls directly. The CEO can open image alerts and unread requests from the bar at any width. The initials button opens the account menu.

Start at `/en/admin` or `/he/admin`. The sidebar, mobile drawer, page finder and breadcrumb use the same workspace list. Use **Collapse other groups** to keep the active section open or fold groups individually. Following a link opens its group. Press **⌘K** or **Ctrl+K** for the bilingual finder. Use the arrow keys to choose a result and Escape to return to your previous control. On phones, **Tools and display** opens the finder and workspace controls. **Workspace display** lets each person switch between Compact and Comfortable. Existing saved choices take priority over the new Compact default.

| Menu              | Pages and tools                                                                                                                                                                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Overview          | Check today's sales, open enquiries, stock warnings and draft products. Follow the list links to investigate.                                                                                                                                                                                          |
| Catalog & stock   | **Products** includes creation and editing, pricing, variants, media and publication. **Categories** covers main categories, children, ordering and CEO artwork. **Inventory** tracks levels, thresholds and movements. **Suppliers** holds purchasing contacts. **Services** manages service content. |
| Sales & customers | Use **POS** for the register, **Sales** for orders and quotes, **POS Accounts** for register activity and payments, and **Cash shifts** for counts and movements. **Customers** links account and purchase history. **Requests** offers table and board views, assignment and filters.                 |
| Operations        | **Expenses** covers evidence, approvals and payments. **Documents** contains drafts, previews and issuance history. **Recurring** covers schedules and provider readiness.                                                                                                                             |
| Insights          | **Commerce reports** covers sales, expenses, payments and downloads. **Analytics** tracks traffic, searches and enquiries. **Finance** shows revenue, VAT and payment reporting. Check the date, channel and data scope before comparing figures.                                                      |
| Website           | **Website images** includes galleries, page photos, backgrounds, logos and rail motion. **Website page text** publishes bilingual headings and introductions. **Moving product rail** controls product selection, order, promotions and stickers.                                                      |
| Administration    | **Settings** searches both languages and narrows results by topic. **Business & integrations** covers business identity and provider readiness. **Users** manages roles and access. **Audit** investigates recorded events.                                                                            |

Use **Settings** to find a control by purpose. A downward arrow jumps to a local control. An outward arrow opens its existing workspace. For category artwork, choose **Store category grid artwork**. For brand logos, choose **Website images → Store design → Company logos**. Store design also links directly to backgrounds and rail motion. Gallery testing and publication remain separate actions.

The menu flags CEO editing restrictions on Website images, Website page text, Business & integrations and Recurring. Route and database permissions still govern each action. No new permission, commercial activation, migration or publication is part of this review.

## What changed on screen

The second desktop pass makes room for the task on each page. At 1440 × 900 in English, the top of the first data row moved up by 84 to 143 pixels in several frequently used lists. The measurements below use CSS pixels from the top of the viewport. The samples differ in record count and content.

| Workspace | 20 December | Current desktop |
| --------- | ----------: | --------------: |
| Products  |         594 |             510 |
| Inventory |         617 |             510 |
| Requests  |         635 |             529 |
| Users     |         617 |             474 |
| Audit     |         497 |             475 |

- **Overview and reports** group related totals, date controls and charts. Overview shows sales for today and this month alongside stock and enquiry warnings. Switch between stock and sales or recent activity below the summary.
- **Catalog and stock** pairs names with SKUs and groups record actions. Product search and ordering apply to loaded records before pagination. The nine product sections share a save bar. The four service sections preserve edits when switching and take you to missing required fields. Inventory opens movement history directly below the selected row on desktop.
- **Register and sales** use a compact catalog and cart. Resize a floating register or calculator from the edges. Focus the right edge and press Left or Right for width. Focus the bottom edge and press Up or Down for height. Shift increases the step and Home or End selects a limit. The same physical edges work in Hebrew. POS Accounts opens a receipt with grouped identity, item, payment and movement details.
- **Commerce** keeps expenses, documents, shifts and schedules close to their relevant actions. Only a CEO can copy a recurring schedule into a new draft. The copy requires new consent and a date. The existing server rejects resuming paused schedules, so there is no Resume action. Cancelled schedules have no further cancellation action.
- **Settings and website** keep the topic index beside the controls on wide screens. The text editor previews the bilingual content. Gallery framing sits beside the photo fields. The legacy Store Design URL opens the Store design section in Website images. An admin can review published photos while publication stays with the CEO.

The existing Light, Medium and Dark palettes supply the colors. Selected controls use the mode's reading accent, switches retain an explicit checked state, and keyboard focus is visible. Press feedback follows the micro-interaction and reduced-motion preferences. On short landscape touch screens, the top bar scrolls with the focused page field so the software keyboard leaves the typed value visible.

## How to investigate an audit event

1. Search by action, entity type, slug or a complete event, actor or entity UUID. A complete translated action label also resolves to its code. Actor names are display information. Search by actor UUID to find that person's records.
2. Narrow by action, entity or Israel calendar dates. On phones, open **Filters**. The button counts active filters. The action and entity lists include known options and codes found on the current page. Search an unfamiliar code directly if it is absent.
3. Check the matching total separately from the current page counts. Open the eye button for the record ID, action code, actor, timestamp, entity and full details. A missing actor can mean a system event or a deleted account.
4. If retrieval fails, use **Retry**. Failed reads clear visible counts and pagination. Refresh cancels superseded reads. The viewer makes no changes to saved events.

The previous UUID search skipped the event's own ID. Tests now exercise that lookup through the management route, a second page, Hebrew action search, a zero-result filter, detail opening, a failed refresh and retry. Anonymous, customer, worker, blocked and suspended sessions were denied. Unit checks also cover Israel day boundaries and filter validation.

## Desktop verification on 21–22 December

Open the local file `test-results/console-web/MIRO-desktop-review.html` for a self-contained comparison. Use **Previous design** or press **B** to compare the current page with the first pass. The arrows step through 25 destinations and two product editors. The additional controls show 31 related views. The 139 images include the English CEO in Dark and Light and the Hebrew admin in Medium. These are read-only captures. Some screens deliberately use empty or unavailable states. All account and transaction data is fictional.

The browser check covered 29 views including the animation and Store design sections. Chromium ran English CEO Dark at 1024, 1200, 1280, 1440 and 1600 px and Light at 1440 px. WebKit ran Hebrew admin Medium at 1024, 1200, 1280 and 1440 px. The 290 combinations had no document or top bar overflow after fixes. Tables can still scroll inside their own regions. Additional checks included the six-entry rail preview, inventory history and POS order details.

Automated axe checks covered the console at 1440 px Dark, 1280 px Light and 1024 px Medium, plus 30 open dialogs and secondary views. The repeat checks covered corrected labels on floating window handles and payment text contrast, list structure and receipt layout in POS Accounts. The current pass was web-only. The earlier simulator results below predate this redesign.

## First pass on 20 December

- The desktop browser came first. With port 3000 offline, an isolated Next.js 16.4.6 copy on loopback used the recovery fixture and synthetic accounts. No project environment files or live customer data were used. The layout sweep covered 25 menu destinations plus new and existing product editors. Chromium ran English CEO at 1440, 1320, 1200, 1024, 820, 390 and 320 px. WebKit ran Hebrew admin at 1440, 1024, 768, 390 and 320 px. No document or top-bar horizontal overflow appeared across the 324 combinations. Targeted reruns covered the final spacing and filter changes.
- The fixture includes 27 fictional audit events. Some reporting, commerce and website reads used browser responses, empty results or unavailable states. These measurements cover the console layout. They cannot establish that every production operation records a complete audit event.
- Safari on iOS 26.2 simulators covered iPhone 17 Overview, Settings, Audit and Requests across both languages and three modes. Native taps, keyboard entry, rotation and the Audit dialog were checked. The iPad Air 11-inch WebDriver session timed out. Direct Simulator captures covered English Settings and Hebrew Audit. Final phone filter and count refinements were checked in browser engines after the simulator pass.
- Automated accessibility scans targeted the console on Overview, Products, Categories, Requests, Users, Audit, Settings and Website images at desktop Dark, phone Light and tablet Medium sizes. Keep local synthetic screenshots under ignored `test-results/console-review/` and `test-results/ios-simulator/console/`.

To repeat the management regressions in a disposable checkout with installed dependencies, use `node_modules/.bin/playwright test --config=playwright.recovery.config.ts tests/management-workspaces.spec.ts --output=test-results/management-check`. Keep ports 3100 and 54331 free for the app and fixture. Run `npm run test:unit` and `npm run test:database` for filter, route and disposable SQL checks. Follow [the simulator guide](tooling/IOS_SIMULATOR.md) for native Safari.

## Before release

- **Release engineering** should use approved staging accounts to compare representative product, image, settings and access changes with their recorded actor, entity, time and details. Verify that denied actions have no unintended effects. Recheck chart and commercial workflows with populated staging data.
- **Accessibility QA** should check Hebrew and English with VoiceOver, zoom, hardware keyboards and physical phones, including the landscape keyboard, table scrolling and overlay focus.
- **Business and privacy owners** should confirm image rights, audit detail access and retention before rollout. Keep real audit exports and customer screenshots out of QA files. Live payments and official document issuance retain their existing approvals.
