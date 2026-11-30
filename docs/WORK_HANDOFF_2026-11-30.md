# Continuation handoff — 2026-11-30

Read this file first when continuing on another computer. It records the exact checkpoint, what is already finished, what was verified, and where the next implementation or QA work should start.

## Checkpoint

- Repository: `kosaygobran-afk/miro`
- Branch: `main`
- Code checkpoint: `9612e9d` — `feat(storefront): refine planning, catalog loading and shopping`
- The commits after `9612e9d` stabilize the hover-cancellation browser test and add this handoff.
- Package version remains `0.1.7`. This batch has no release tag and no package version bump.
- The current source includes the Version 2 storefront planning work, staged catalog loading, cart/wishlist/product-detail refinements, and the redesigned Security Cameras banner illustration.
- No production deployment, hosted database migration, Supabase data write, or payment activation was performed.

### Start on the other computer

```bash
git fetch origin
git switch main
git pull --ff-only origin main
git log -3 --oneline
npm install
```

Then:

1. Copy the local `.env.local` separately if this computer needs the owner's Supabase and other private runtime settings. `.env.local` is intentionally ignored and was not committed.
2. Start the site with `npm run dev`.
3. Verify the route `/{he|en}/store/{cameras|security-cameras}` before continuing.
4. Read `AGENTS.md` and the newest sections at the top of `docs/PROJECT_STATUS.md`.

Do not commit `.env.local`, `.next/`, `node_modules/`, `tsconfig.tsbuildinfo`, or `test-results/`. Never copy private environment values into source code or the handoff.

## What is already done

### 1. Version 2 storefront planning sections

Files:

- `src/app/[locale]/(public)/page.tsx`
- `src/features/catalog/store-system-diagram.tsx`
- `src/features/catalog/store-copy.ts`
- `src/styles/public-refinement.css`
- `src/styles/storefront.css`

Completed:

- Rebuilt the “Complete Picture” area with an inline camera/access-point/door-reader/network-switch diagram and a localized accessible description.
- Reworked the four benefit panels with distinct floor-plan, connection, checklist and signpost artwork.
- Turned the three buying steps into an ordered three-card guide with a future-capacity icon.
- Added semantic headings, list roles and accessible labels.
- Kept the changes gated to Version 2; Version 1 retains the historical composition.
- Uses the shared Light, Medium and Dark theme tokens.

### 2. Catalog loading, image sizing and availability

Files:

- `src/features/catalog/use-catalog-pagination.ts`
- `src/components/products/ProductsClient.tsx`
- `src/components/products/ProductGrid.tsx`
- `src/features/catalog/product-card.tsx`
- `src/features/catalog/product-media.tsx`
- `src/features/catalog/store-copy.ts`
- `src/styles/motion.css`
- `src/styles/storefront.css`
- `tests/catalog-load-more.spec.ts`

Completed:

- Load more stages at most twelve upcoming cards after 200 ms mouse hover or keyboard focus without revealing them early.
- Pending cards stay hidden and out of the accessibility tree while their primary images become eager and decode.
- A requested batch reveals together after images decode or reach the existing eight-second illustration fallback.
- Sorting, filtering, leaving the control or replacing the catalog cancels the unrequested staged batch.
- A tap/click or Enter/Space requests the batch. Keyboard activation moves focus to the first revealed card.
- A press that starts while loading cannot enqueue another batch when it ends.
- Added localized preparing/revealed status copy.
- Added responsive `sizes` for grid and list cards and preserved the pending card instances through reveal.
- Products hidden by their out-of-stock policy are filtered out in the client catalog as well.

### 3. Cart, wishlist and product detail

Files:

- `src/app/api/catalog/cart-variants/route.ts`
- `src/features/cart/cart-variant-details.ts`
- `src/features/cart/use-cart-variant-details.ts`
- `src/features/cart/cart-context.tsx`
- `src/features/cart/cart-page-client.tsx`
- `src/features/cart/cart-copy.ts`
- `src/features/cart/cart-skeleton.tsx`
- `src/features/cart/header-shopping-link.tsx`
- `src/features/cart/shopping-page.tsx`
- `src/features/wishlist/wishlist-page-client.tsx`
- `src/components/products/ProductDetailInteractive.tsx`
- `src/features/catalog/product-identifiers.tsx`
- `src/styles/cart-refinement.css`
- `src/styles/product-detail-refinement.css`
- `src/styles/product-identifiers.css`
- `src/styles/public-refinement.css`
- `src/styles/motion.css`
- `tests/store-cart.spec.ts`
- `tests/store-shopping-preview.spec.ts`
- `tests/unit/product-optional-offers-cart.test.mjs`

Completed:

- Added a same-origin, read-only POST route that resolves exact cart product/variant pairs from active public catalog rows.
- The route accepts at most 60 UUID pairs, rejects cross-origin requests and unknown/inactive roots, child mismatches and hidden stock, and returns only the pair’s SKU, barcode, localized color labels and default flag. It performs no writes.
- Cart rows enrich existing browser and account carts with the selected variant and real identifiers while retaining leading zeros and LTR code direction.
- Quantity changes do not repeat the identifier request.
- Cart and wishlist headings now use compact custom SVG icon frames.
- Wishlist uses the compact saved-product card composition and omits empty promotion bands.
- Product detail groups the add/wishlist actions and the price/stock/identifier purchase information without changing role pricing or optional-offer logic.
- A successful local cart increase pulses the navbar cart through the existing motion controls. Hydration, imports, removals and capped quantities do not pulse it.
- Version 1 and reduced-motion behavior remain supported.

### 4. Security Cameras banner redesign

Files:

- `public/images/category-artwork/security-camera-hero.svg`
- `src/app/[locale]/(public)/store/[category]/page.tsx`
- `src/styles/public-refinement.css`
- `docs/DESIGN_SYSTEM.md`
- `docs/CATALOG_CATEGORIES.md`

Completed:

- Replaced the previous small boxed camera icon with a frameless 240×160 SVG product illustration.
- The new artwork has a brushed-metal bullet-camera body, layered front lens, restrained gold lens ring, subtle status details and a mounting bracket.
- Removed the border, tile background and shadow that made the old art read like a button icon.
- Version 2 uses a camera-only hero track of `clamp(7rem, 10vw, 10rem)`; below 480 px it is 5rem.
- Other category banners and Version 1 are unchanged.
- The art is decorative with empty alternative text; the localized category `h1` remains the accessible title.

### 5. Documentation and baseline test cleanup

Updated:

- `docs/ANIMATION_SYSTEM.md` — staged catalog loading and cart feedback contract.
- `docs/DESIGN_SYSTEM.md` — current planning sections, shopping layout and camera-artwork rules.
- `docs/CATALOG_CATEGORIES.md` — camera banner behavior.
- `docs/PROJECT_STATUS.md` — dated evidence and remaining owners.

Test corrections:

- `tests/unit/catalog-routes.test.mjs` now stubs `next/image`, which the route harness needs after the camera artwork was added to the category page.
- `tests/unit/public-presentation-loading.test.mjs` and `tests/unit/store-data-loading.test.mjs` now assert the shipped 120-second public data-cache lifetime instead of the older stale 60-second expectation. This resolves the two previously recorded cache-TTL test mismatches.
- `tests/catalog-load-more.spec.ts` now dispatches a complete passing-pointer enter/leave in one page task. The earlier real mouse move could take longer than the feature's 200 ms hover intent under load, request the batch, and fail the cancellation assertion; the keyboard-activation coverage is unchanged.

## Verification completed at this checkpoint

| Command                                                                                 | Result                                                                                                                                                          |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`                                                                          | Passed                                                                                                                                                          |
| `npm run typecheck`                                                                     | Passed                                                                                                                                                          |
| `node --test --test-concurrency=2 tests/unit/*.test.mjs`                                | 504 passed, 0 failed                                                                                                                                            |
| Scoped `npx prettier --check` for all changed source/docs/tests plus `git diff --check` | Passed                                                                                                                                                          |
| Camera hero browser verification in Chromium and WebKit                                 | Both passed 18 responsive layouts, 4 scoped axe scans, alias/child routes, Version 1 fallback and another category                                              |
| Focused Playwright: `catalog-load-more`, `store-cart`, `store-shopping-preview`         | 24/24 passed in a serial run after the pointer-cancellation test was made deterministic; the gallery-thumbnail case also passed 3/3 consecutive repeats earlier |

A current isolated production build was not run in this session because the owner's development server was active. Run it on the next computer before deployment. Previous entries for these features record earlier isolated builds and broader Chromium/WebKit coverage.

## Where this work stopped

- Source implementation for the four areas above is complete and committed.
- There is no half-written TypeScript/CSS feature left in the working tree.
- The stopping point is **verification, owner sign-off and deployment**, not missing implementation.
- The camera hero is redesigned but still needs the owner's visual approval on the target screens. If the owner asks for another design pass, edit the existing SVG and preserve its 3:2 frame, text-free equipment-only content, shared palette and decorative empty alternative text.
- Browser QA captures and ad-hoc verification scripts are under `test-results/camera-category-hero/` only on the original computer. That directory is intentionally ignored and is not part of the repository.

## What the next model should keep doing

### 1. Re-establish a clean baseline

Run the commands in the checkpoint section. Stop before changing code if the pull is not exactly `main` at or after `9612e9d`. Do not reset, force-push or rewrite these commits.

### 2. Run the complete verification pass

```bash
npm run lint
npm run typecheck
node --test --test-concurrency=2 tests/unit/*.test.mjs
npx prettier --check .
npm run build
```

For browser checks, run against an isolated production server rather than disrupting an owner development server. The focused specs are:

```bash
npx playwright test tests/catalog-load-more.spec.ts tests/store-cart.spec.ts tests/store-shopping-preview.spec.ts
```

Then manually inspect:

- Home/Store planning sections, diagram, benefits and buying guide at 320, 390, 768, 1024 and 1440 px, Hebrew and English, Light/Medium/Dark, Version 1 and Version 2, motion enabled/reduced.
- Load more with mouse hover, pointer leave, click, Enter/Space, touch, slow images, image failure and a filter/sort change while a batch is loading.
- Cart and wishlist with guest storage, signed-in customer/worker storage, default and selected variants, missing images, missing SKU/barcode and zero-stock items.
- Product detail purchase controls, unavailable-cart state, optional offers, gallery keyboard behavior and cart feedback in both directions.
- Security Cameras at 320, 768 and 1676 px, both locales, all themes, the old `security-cameras` alias and a child-filter URL.

Manual bilingual screen-reader, zoom, physical-phone and keyboard review remains a QA owner action.

### 3. Review and deploy only after approval

- If deploying, follow the existing release and migration rules. This batch adds **no database migration**, but the broader storefront work references `20261127010000_storefront_category_artwork.sql`; confirm its hosted status before enabling CEO category-artwork publishing.
- Verify the new read-only `/api/catalog/cart-variants` route in the deployed environment, including same-origin behavior and the absence of catalog writes.
- No online payment, official fiscal issuance or production checkout claims should be enabled by this handoff.
- Never use owner products, accounts, categories or settings as disposable test data.

### 4. Continue the existing owner-gated backlog

The wider project still has launch gates recorded in `AGENTS.md` and `docs/PROJECT_STATUS.md`, including:

- privileged-account MFA and production authorization review;
- manual bilingual accessibility and physical-device approval;
- legal/privacy approval;
- production migration/deployment verification;
- commerce, payment-provider and fiscal issuance readiness.

The two 60/120-second public-cache test mismatches recorded in earlier status entries are now resolved; do not restore the old expectations.

## Important preservation rules

- Keep Version 1 available and unchanged unless the owner explicitly asks.
- Gate new Version 2 styling and the optional Dark glass treatment correctly.
- Preserve native keyboard/touch behavior, reduced motion, RTL/LTR isolation and real prices, stock and identifiers.
- Do not modify product pixels, invent prices, availability, barcodes or product data for presentation QA.
- Preserve the shared palettes and gold-action/reading-accent contract.
- Commit source and documentation only; keep environment files, generated build output and private QA captures out of Git.

## Most useful supporting documents

- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/DESIGN_SYSTEM.md`
- `docs/CATALOG_CATEGORIES.md`
- `docs/ANIMATION_SYSTEM.md`
- `docs/THEME_GLASS.md`
- `docs/VARIANT_MEDIA.md`
- `docs/FUTURE_UPGRADES.md`
