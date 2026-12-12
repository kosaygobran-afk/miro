# MIRO animation, loading and appearance system

## Catalog batch loading — 2026-11-29

The storefront prepares up to the next 12 cards as soon as a fine mouse pointer enters Load more or the control receives keyboard focus. Only those cards request their primary images eagerly. A 200ms mouse hover, click, Enter, Space or tap requests the batch. A passing pointer cancels unrequested preparation, and sorting, filtering or a replaced catalog invalidates the staged cards. Once requested, one batch waits for its actual card images to decode or reach the existing illustration fallback. Stalled eager images use the existing eight-second deadline. Pending cards stay out of layout and the accessibility tree. Keep the prepared card instances mounted through reveal so the browser can paint the decoded images on the same update.

The control shows localized preparation feedback and announces the displayed count. A press that begins during loading cannot queue a second batch when it ends. Keyboard activation moves focus to the first new card if focus stayed on the control. Version 2 reveals the new cards with a short coordinated lift and fade using Loaded content reveal. The master switch and reduced motion keep the reveal instant after readiness. Earlier cards and lazy-loading behavior on first paint retain their existing rendering paths.

## Home and Services photography and wishlist feedback — 2026-11-27

The public photo galleries retain the displayed image until the requested image decodes. The 1.05-second dissolve uses complementary opacity inside a fixed, isolated frame. The existing `flip-up` and `swipe-left` setting values select subtle zoom and reading-direction drift. The other options provide a plain dissolve or an instant swap. Preserve these stored IDs and the CEO's published interval. Bundled galleries dwell for 12 seconds after each image settles. Slideshow playback waits for the gallery to be in view and pauses on hover, focus, explicit pause and hidden tabs. Pending and outgoing layers stay out of the accessibility tree. Image failures retain the localized fallback. Ambient Motion and reduced motion govern public transitions and autoplay, with manual navigation always available.

Version 2 control icons and service heading icons pulse once on hover and keyboard interaction. The product and navbar wishlist hearts use the same Lucide glyph, with a 760ms default two-beat pulse that peaks at 1.26×. Hover and focus follow Micro-interactions. Saving or removing a product triggers the product and navbar pulses in the same render through Button Feedback. A filled heart flashes a red-to-pink gradient during the first beat and settles to the theme's gold accent. Unsaved hearts retain their outline. Both effects follow the master switch and reduced motion, and the settled fill follows the saved state in both appearance versions.

The Version 2 navbar cart uses the shared cart feedback pulse after an accepted increase from a product card, product page or cart quantity control. Its local interaction signal stays separate from the stored shopping snapshot. Hydration, imports, removals and capped quantities leave the icon at rest. Button Feedback, the master switch and reduced motion govern the pulse.

## Product gallery crossfade — 2026-11-27

Card and rail quick previews and full product pages share `ProductGalleryMedia` in both appearance versions. Keep the current photo in the fixed image stage while the selected photo loads and decodes. The ready photo crossfades in using the saved Image Reveal duration and easing, including on cached return navigation. Initial image loading still uses `RevealImage`. When Image Reveal or the master switch is off, or when the visitor prefers reduced motion, swap as soon as the new photo is ready.

Keep the gallery and magnifier controls mounted. The image layers are keyed by photo identity and URL. During rapid selection, let the current crossfade finish while the newest photo loads. Pending and outgoing layers stay hidden from assistive technology. A failed selection uses the existing illustration fallback, and the magnifier stays disabled until the selected photo is available. The slow-image browser checks in `tests/product-image-magnifier.spec.ts` assert that the original image and button remain visible until the held response resolves.

## Interactive horizontal rails — 2026-12-02

The brands, featured products, related products and product labels share `useRailInteraction`. The rail follows a horizontal mouse, touch or pen gesture in either direction. Hover, an active press, keyboard focus and product previews hold autoplay. After interaction ends, autoplay waits for the CEO-published **Rail resume delay** and resumes at the current position. The default is 10 seconds, and another interaction restarts the wait. Explicit Pause, reduced motion and the ambient motion setting still control autoplay. Keep native touch scrolling on scrollable tracks. For a seamless CSS loop, the hook seeks its animation time using the measured segment stride and the direction of travel. When rails nest, the inner rail handles the gesture while the outer rail stays paused.

**13 December 2026 · Faster manual browsing.** Featured, related, brand, badge and headline rails respond to the speed of touch, pen and mouse movement. Through 0.55 CSS px/ms the pointer moves the row one for one. Above that speed a smooth curve increases the distance up to 1.55× at 2.5px/ms. Pressure above the usual 0.5 can add up to 0.15× on devices reporting it. A stationary press has no movement. Reduced motion keeps direct one-for-one movement and skips the glide. This changes manual input only. The published autoplay speed and default 10-second idle period remain independent.

The CSS loop pauses synchronously on contact and holds its phase during the 350ms native click window after release. The hook measures the segment stride once per gesture. Native vertical scrolling and pinch zoom remain available. Horizontal motion includes the distance that established intent. The quick preview suppresses Safari’s image callout while the originating hold is active.

`rail-motion.ts` estimates speed from 75ms of signed movement. A reversal starts a fresh estimate. A glide requires two useful movement samples, release above 0.45px/ms and less than 60ms of stillness. The speed at release determines the coast for all three pointer types. The initial glide speed is capped at 4.6px/ms. The exponential decay time is at most 165ms, shortened for narrow rails so total glide stays within 1.65 viewport widths. Motion ends by 720ms, below 0.04px/ms or at a finite edge. Pressing during a glide brakes it and consumes the release click. A new tap works normally. Related product arrows move 60% of the available width over 280ms, with instant navigation under reduced motion.

Autoplay’s idle interval starts after the last interaction or the last glide frame. The native click window runs concurrently. The loop preserves its pixel offset when the stride changes and resumes using the configured speed. Touch and pen leave the Version 2 product shell at rest during browsing. A stationary 500ms hold still opens the preview and a regular tap still activates its product link. Keyboard and button feedback remain available.

## Continuous product-card rail — 2026-11-02

`ProductMovingRail` repeats every nonempty featured selection, including one or two products, while Ambient Motion is enabled and reduced motion is off. Measure one segment plus the track gap before paint; translate positively in Hebrew RTL and negatively in English LTR. Duration is exactly that stride divided by the configured `products.pixelsPerSecond`, matching label-rail pacing. Keep enough hidden visual copies to fill the viewport through a full stride (`ceil(viewport width / stride)` copies after the original), and remeasure on viewport/segment resize. Each copy has a distinct preview-visibility key, remains hidden from assistive technology/non-tabbable, and keeps its pointer actions usable. Preserve manual/hover/focus/popup pause and the single-copy native-scroll fallback when motion is off. `tests/product-rail-loop.spec.ts` checks actual multi-cycle coverage and the wrap seam, not only an infinite CSS declaration. This fixes loop direction without changing card paint or geometry in either appearance version.

## Per-card label rails — 2026-11-01

Version 2 grid, moving and related cards use `ProductBadgeRail`: collection label first in reading direction, then every assigned promotion. Overflow loops at `storefrontDesign.products.pixelsPerSecond`, the same value as the main product rail. Ambient Motion/master-off and reduced motion disable automatic movement and retain native horizontal scrolling. Hover or keyboard focus pauses the row; its localized Pause/Play button keeps an explicit local pause. Touch scrolling pauses automatically. There is one accessible label list and an aria-hidden visual copy for the loop. Decorative product-rail copies stay outside keyboard focus. Badge interaction is excluded from product hover, hold and focus preview triggers. Canonical Version 2 card sources are excluded from the old upward hover translation. The Grid keeps its local press feedback and all preview types retain the portaled transition.

## Category and account menu refinement — 2026-10-23

Version 2 root-category and account panels retain the existing opaque `motion-menu-in` entrance, governed by Menus and its saved duration/easing. Category rows animate their border/background and move the decorative arrow 3px in reading direction on hover or keyboard focus. Account action icons lift 1px. These local hover effects use the existing Micro-interactions switch and duration/easing; master-off and reduced motion remove the movement. Do not add row entrance delays, animate label text, fade menu copy or delay clicks.

`StoreCategoryMenu` owns the new category list markup; the original appearance renders the prior markup. The public and management account components preserve their original sign-out flows. The management Version 2 account panel portals to the existing theme-aware management host; viewport placement is measured independently of the blurred sticky header. Public and management panels observe resize/scroll/visual viewport changes and keep native scrolling for short windows. Initial account focus runs in the layout phase before paint; a delayed animation frame can lose an immediate arrow/Home/End key. Category collapse restores the visible mobile opener, while account Escape restores its trigger and Tab leaves the popup. See the newest `docs/DESIGN_SYSTEM.md` contract and `tests/navbar-panels.spec.ts` / `scripts/verify-management-navbar.mjs` for coverage.

## Control continuity and remount flicker — 2026-11-02

The owner reported a zoom icon disappearing on every popup gallery change. The image-keyed `ProductImageMagnifier` remounted its portaled toolbar control, and readiness-gated rendering removed it during every load. Keep controllers and controls keyed by product. Reset image-specific state and key individual gallery layers by photo identity and URL. Keep the toolbar slot reserved, render a disabled busy zoom button while a valid image loads, and wait for the portal target before rendering the control there. The same controller serves popup previews and full product pages. Preserve failed-media fallbacks, lens reset and Escape/focus.

`tests/product-image-magnifier.spec.ts` watches DOM removals and stable stage/button identity through held image responses and cached return navigation, with Hebrew/English popup/detail coverage at 320/1440px. Intentional lens/slider changes are separate from persistent controls. Audit editable list keys as well: per-row local identity must not be derived from text being edited, and UI-only row IDs must not leak into submitted specifications. Avoid components defined inside render functions and freshly generated render-time keys.

## Preview magnifier interaction — 2026-10-17

The same interaction now applies to every Version 2 product-detail gallery through `ProductImageMagnifier`, not only card/rail previews. The magnifier controller is keyed by product, while only its image-media subtree is keyed by the selected photo. Gallery changes reset image/lens state without remounting controls. Page gallery arrows/thumbnails remain independent of lens/slider keyboard input. On product pages, Escape is scoped to the image/controls; account menus and other overlays keep their own Escape priority. Preview dialogs retain their document-level first-Escape zoom exit. The detail wrapper preserves panel geometry and image priority, shares the exact base/lens media inset and disables the previous image hover-scale effect. Version 1 keeps its original gallery.

Version 2 popup magnification uses a movable circular lens, controlled by `ProductImageMagnifier`. The base image remains at its normal `contain` size. A clipped, decorative copy uses the same responsive image source and mirrors the stage geometry at the selected scale; never expose a second spoken image. Pointer updates write local CSS variables without rerendering the popup or making per-movement requests. The lens fits inside the current stage and recalculates on resize.

The compact icon toggles on/off and shows a localized helper on hover/focus. It stays on the physical left in both locales; the image counter is independently centered. Their visible controls are 32px tall, with a 44px magnifier hit target. A native slider and current value appear only while magnification is active: 1.25×–5× in 0.25× steps, initially 2×. Ordinary wheel scrolling over the active image adjusts that same value without moving the page; Ctrl/Meta wheel shortcuts remain native. Slider arrow/Home/End keys adjust zoom without changing the selected gallery image. Turning off preserves the chosen level; selecting another image resets to 2× with the lens off while preserving the stage and controls. During a valid image load, keep the same zoom button visible but disabled/busy; hide it only for genuinely missing or failed media. Source-tagged readiness updates must not let an old image affect the current selection.

Mouse movement and captured touch/pen drags move the lens only while enabled. Physical arrow keys move it and Home recenters; the first Escape exits magnification and focuses its toggle, before the enclosing preview handles a later Escape. No zoom/pan transitions are introduced, including under reduced motion. Native gestures remain unchanged when magnification is off; failed/missing media has no magnifier control. Counter, toggle and slider remain outside the image border, with separate gallery arrow lanes and header Close. Keep the compact/minimal gallery fallbacks and footer-clearance regressions.

## Fast display counters — 2026-10-11

`AnimatedNumber` animates designated statistics on mount, route revisits and value updates, including browser reloads. It takes twice the saved Content Reveal duration, capped at 400ms (320ms at the standard 160ms setting). Master motion, Content Reveal and reduced motion govern it; a disabled feature or reduced motion immediately displays the exact value. Counting never delays page data, navigation or loading settlement.

The effect updates only its own `aria-hidden` display. A single screen-reader text span contains the exact final value throughout; do not announce animation frames or animate input/textarea values. Final width is reserved to keep labels steady. RAF work is canceled when the value/route/preference changes or the component unmounts.

`src/lib/number-counting.ts` accepts a single ordinary decimal metric, retaining its exact final currency/percent/sign/grouping/direction format. Dates, ratios, identifiers, leading-zero codes and composite values remain literal. The client island is shared by management MetricCard/InsightCard, account summary counts, catalog filter/result totals and report summary counts/amounts. Payment forms, product prices and operational table rows retain their authoritative display. Do not invent marketing statistics to demonstrate this effect.

Coverage: `tests/unit/number-counting.test.mjs` exercises formatting, cleanup, value updates, motion gates and stable accessible values; `tests/number-counting.spec.ts` verifies real catalog load/reload, changing results and reduced motion. Engineering owns the feature; QA retains bilingual screen-reader and physical-device acceptance. See `docs/PAGE_LOADING.md` for the separate data-loading contract.

## Consistent card response — 2026-10-10

Ordinary popup pointer/blur departure must never latch explicit hover dismissal. `ProductHoverPreview` reports close intent at the start of exit, so a new source hover can cancel that exit; returning directly from the popup to its source keeps the interaction open. Escape/close-button dismissal still suppresses automatic reopening beneath a stationary pointer. `use-preview-hover-dismissal.ts` captures real pointer coordinates through the source/portal React tree, guards only when the pointer remains over the source, and releases the guard on physical departure even when the portal owns the events. Its temporary document listener is removed on release or unmount.

Explicit dismissal also suppresses stationary hover across neighboring sources: the expanded popup can cover another card. Only a real, changed `pointermove` releases this shared suppression; compatibility mouse events round fractional coordinates and cannot prove fresh intent. Source `mousemove` then enables the newly exposed card without requiring another leave/re-enter. Portal-origin moves never create source intent. Escape during an already-started ordinary exit preserves explicit focus return without restarting the exit animation.

Shared suppression observes document movement, including outside every source, so leaving and returning to the exact dismissal pixel responds on the first try. Its single temporary listener cleans up on release or owner unmount. Moving on an already-open source preserves explicit-opening mode and its Escape focus return; only fresh intent resets that mode.

Visible loop copies in `ProductMovingRail` support pointer previews, while their source segment remains `aria-hidden` with non-tabbable links and no duplicate touch controls. Their body-portaled dialogs remain accessible. Original and each numbered copy have separate visibility keys so one closing instance cannot resume the rail while another is still open. Keep the rail paused throughout popup visibility and exit.

`tests/product-preview-response.spec.ts` covers repeated hover cycles in both locales, source/portal return, fresh hover during exit, explicit dismissal/re-entry and visible loop-copy hit-testing. The historical hover loop-copy fixture tests need at least three featured products; the current main rail itself loops any nonempty selection. For those historical tests, `PRODUCT_PREVIEW_RAIL_PATH` can select an isolated synthetic fixture route without editing the live catalog. The suite is included in the cross-browser configuration.

## Hover trigger temporarily disabled — 2026-10-22

- Owner request: hovering a storefront card or moving-rail card must not open the product preview; the eye button stays as the explicit opener. `src/features/catalog/product-preview-triggers.ts` exports `PRODUCT_PREVIEW_HOVER_ENABLED = false`, and `ProductCard`/`RailProduct` check it first inside `openOnHover`. Handlers, intent timing, placement and dismissal remain wired; flipping the constant back to `true` restores hover previews without other code changes.
- Explicit eye-button and keyboard-focus previews, touch/pen hold, add-to-cart/details actions, portal behavior and rail pause are unchanged.
- Hover-only assertions in `tests/product-preview-response.spec.ts`, `tests/product-preview-styles.spec.ts` and `tests/product-card-sections.spec.ts` are skipped behind the same constant while the behavior is unreachable. Tests that only need an open popup use the eye button. Re-enable and re-check those expectations when the flag is turned back on.

## Hover-preview loading recovery — 2026-10-10

`StoreLiveRefresh` checks the existing public `store_catalog_version` row on mount, every 15 seconds and on focus/visibility recovery. The initial read establishes a baseline; a newer version requests a debounced route refresh. Realtime UPDATEs use the same version comparison, including changes received while hidden. Subscription success and unchanged polls must not disturb a hovered popup. Scheduled promotion boundaries and private role-price changes do not all emit that public signal, so an unchanged catalog reconciles after two minutes once no popup/hover intent is active. This avoids permanently stale pricing without a full-page render every 15 seconds. Reads settle within ten seconds, do not overlap, and ignore disposed results. Keep these reads limited to the public version signal; never expose private product or staff rows through Realtime.

Visible preview images/thumbnails use eager loading; an eager product image that never settles falls back to the existing original illustration after eight seconds. Timers follow the image source and are canceled on load, failure, source change and unmount. Lazy catalog images retain normal loading. `next.config.ts` disables the development status badge with `devIndicators: false`, while Next build/runtime errors remain visible. Use a production build to assess real loading performance; development still compiles routes on demand.

React portal events still propagate through the card/rail component tree. Source handlers must ignore events whose target is outside the source DOM subtree and must preserve pointer travel into `.sf-hover-preview`. The preview manages its own pointer/focus events through its callbacks. A new mouse hover clears explicit-opening mode so it cannot move keyboard focus into the popup. Preserve this separation when changing preview behavior; portal close/unmount events must not clear source dismissal guards or restart intent.

`tests/store-loading.spec.ts` covers stable previews during unchanged catalog checks, a single refresh after a newer version, postponed idle reconciliation and stalled-image fallback/Escape recovery. The existing preview-style suite also checks bottom-edge hover intent, dismissal/reopening without focus theft and touch-rail focus recovery.

Implemented 2026-10-02. This document describes the actual controls and code. The public website supports Hebrew and English, dark/medium/light themes, keyboard navigation, reduced motion and 320px phones. Public and protected management interfaces share motion behavior; their palettes remain separate.

## CEO operating guide

Open `/en/admin/settings#settings-animation` or `/he/admin/settings#settings-animation` as an active CEO. Admins can read this section but cannot save.

- **Master animation switch:** turns presentation motion on/off throughout the public website and management console. All individual choices remain saved for the next time motion is enabled.
- **Individual switches:** each effect has an English/Hebrew note connected to its accessible name with `aria-describedby`. Disabling an effect never disables navigation, loading/error labels, submission locks, validation or keyboard/focus behavior.
- **Timing:** durations are milliseconds, bounded in both the API and database. A navigation duration controls completion/fade speed, not how long requests take. Placeholder timing controls its pulse cycle, not a waiting period.
- **Styles:** choose radial/fade for theme changes, lift/fade for page reveals, and standard/snappy/soft easing.
- **Save:** changes are a draft until saved. Successful saves update this window and other open same-origin tabs using BroadcastChannel. Other devices get the new settings when they reload. Layout caches are invalidated on save.
- **Recovery:** failed saves keep the draft. Retry saves it again. A revision conflict requires reviewing/reloading the saved version before another save; the interface explicitly identifies actions that discard a draft. “Use defaults in draft” still requires Save.
- **Appearance backup:** Version 1 preserves the configuration before the expanded component design pass. Version 2 activates the new component refinements. Prepare a Version 1 restore, review the draft, then Save to apply. This restores presentation choices; it does not roll back catalog entries, stock, enquiries, finance or uploaded storefront design content. A visitor’s personal dark/medium/light selection remains their own persisted preference.

Reduced-motion preferences always take priority over the CEO’s motion switches. Structured placeholders and useful loading text remain visible when motion is off.

## Architecture and settings security

`src/lib/animation-settings.ts` is the pure validated contract. `src/lib/motion.ts` converts it to HTML data attributes and CSS custom properties. The locale server layout reads the anonymous-safe public settings projection alongside storefront design, emits the settings on `<html>` for the first paint, and mounts `AnimationProvider`. No authentication data is stored in the public motion contract.

`AnimationProvider` exposes settings to small client islands, updates root attributes/tokens after an authorized save, listens for same-origin tab broadcasts, and cancels theme effects when reduced motion or switches disable them. It does not poll the database on every render.

The database settings table remains private. `get_public_animation_settings` explicitly projects the presentation fields. Protected GET returns configuration, its revision and editability. PUT requires an active CEO, same-origin access, a strictly validated complete settings object and the current revision. `update_animation_settings` repeats role authorization inside SQL, locks the row, rejects stale versions with `PT409`, advances the revision and audits the old/new values in the same transaction. The generic settings setter cannot bypass the dedicated animation save.

Version 1 is separately preserved as an immutable backup. The original theme layers remain in the repository; new component styles apply only when `data-appearance-version="2"`. This makes restoration executable, not just a screenshot of an old configuration.

The pre-hydration `ThemeBootstrap` still restores `miro-theme` from localStorage. Its server-rendered dark snapshot and suppressed root hydration warning avoid replacing the visitor’s theme during hydration. Motion does not delay this initial theme restoration.

## File map

| File                                                                                           | Purpose                                                                                   |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `src/lib/animation-settings.ts`                                                                | Settings schema, defaults, bilingual switch notes and timing bounds                       |
| `src/lib/animation-settings-server.ts`                                                         | Safe public RPC read and outage defaults                                                  |
| `src/lib/appearance-presets.ts`                                                                | Version 1 metadata, original public theme tokens and motion snapshot                      |
| `src/lib/motion.ts`                                                                            | Root attributes, CSS duration variables and easing curves                                 |
| `src/components/motion/animation-provider.tsx`                                                 | Shared runtime preferences, saved events and tab synchronization                          |
| `src/components/motion/theme-transition.ts`                                                    | Button-origin View Transition and coordinated icon feedback                               |
| `src/components/motion/motion-link.tsx`                                                        | Accepted Next.js Link navigation start, respecting cancellation/modifiers                 |
| `src/components/motion/use-motion-router.ts`                                                   | Imperative push/replace/back/forward feedback; refresh remains unchanged                  |
| `src/components/motion/navigation-events.ts`                                                   | Start/end events for programmatic navigation and errors                                   |
| `src/components/motion/navigation-progress.tsx`                                                | Integrated 2px navigation light and completion/cancellation lifecycle                     |
| `src/components/motion/page-reveal.tsx`                                                        | Incoming content reveal without remounting the shell or forms                             |
| `src/styles/motion.css`                                                                        | Central motion styling, existing-effect controls, fallbacks and reduced motion            |
| `src/app/[locale]/layout.tsx`                                                                  | Server preferences and persistent runtime installation                                    |
| `src/app/[locale]/error.tsx`                                                                   | Recoverable route error and progress termination                                          |
| `src/components/theme-bootstrap.tsx`                                                           | Existing pre-hydration personal theme restoration                                         |
| `src/components/layout/header-client.tsx`                                                      | Public desktop/phone theme buttons use the common helper                                  |
| `src/components/management/shell/management-topbar.tsx`                                        | Console theme buttons use the same helper                                                 |
| `src/components/management/animation-settings.tsx` and `.module.css`                           | CEO/admin settings and explained controls                                                 |
| `src/components/management/settings-panel.tsx`                                                 | Animation section/index integration and stable initial forms                              |
| `src/app/api/management/settings/animation/route.ts`                                           | Protected read/save, conflicts, validation and revalidation                               |
| `src/components/management/ui/icon-action.tsx`                                                 | Keeps caller descriptions alongside temporary tooltip descriptions                        |
| `src/components/management/ui/skeleton.tsx`                                                    | Shared line/list/table/row/form/dashboard placeholders                                    |
| `src/components/management/ui/skeleton.module.css`                                             | Placeholder geometry, desktop tables and optional phone cards                             |
| `src/components/management/ui/data-table.tsx`                                                  | Loading rows with real headers and one content/empty reveal                               |
| `src/features/catalog/catalog-skeleton.tsx`                                                    | Product cards, categories, details and published service grids                            |
| `src/features/cart/cart-skeleton.tsx`                                                          | Cart and checkout hydration geometry                                                      |
| `src/components/ui/reveal-image.tsx`                                                           | Decode-aware images, cached-image skip and stale/error settlement                         |
| `src/components/management/use-collection-page.ts`                                             | Bounded local collection rendering through the existing Pager                             |
| `src/features/store-design/store-hero-backdrop.tsx`                                            | Stops automatic background rotation when disabled/reduced/hidden                          |
| `src/features/store-design/company-rail.tsx`                                                   | Static accessible brands when decorative motion is off                                    |
| `src/features/catalog/product-moving-rail.tsx`                                                 | Static product rail when decorative motion is off; preserves preview pause                |
| `src/features/catalog/overflow-label.tsx` and `src/components/management/ui/overflow-text.tsx` | Display-only text motion, pause and still/wrapped fallback                                |
| `src/features/catalog/product-hover-preview.tsx`                                               | Existing stable portal, central exit duration and immediate disabled close                |
| `src/lib/store-data.ts`                                                                        | Request-scoped raw catalog/viewer/price reuse, parallel reads and indexed lookups         |
| `src/lib/public-services.ts`                                                                   | Request-scoped shared published-service reads                                             |
| `src/lib/supabase/public-server.ts`                                                            | Anonymous upstream requests use the existing 15-second bounded fetch                      |
| `src/app/api/management/sales/route.ts`                                                        | Parallel order/count reads, HEAD count without unused row payload                         |
| `src/app/api/management/inventory/route.ts`                                                    | Parallel movement-history/opening-balance reads                                           |
| `src/styles/customer-evolution.css`                                                            | Opt-in Version 2 public shapes, icons, comfortable light palette and layouts              |
| `src/styles/console-evolution.css`                                                             | Opt-in Version 2 console geometry and bright-mode reading surfaces; dark colors preserved |
| `src/styles/insights-refinement.css`                                                           | Analytics/finance insight presentation and responsive geometry                            |
| `supabase/migrations/20261002040000_animation_settings.sql`                                    | Dedicated config, public projection, strict validation, role/revision/audit save          |
| `supabase/tests/animation_settings.sql`                                                        | Isolated database permission, privacy, validation, conflict and audit checks              |
| `tests/motion.spec.ts`                                                                         | Real theme origin, persistence, reduced/fallback, switches and navigation regressions     |
| `tests/unit/animation-settings.test.mjs`                                                       | Contract defaults, independent switches, timing/privacy and isolated fallbacks            |
| `tests/unit/animation-data-performance.test.mjs`                                               | Query concurrency, request reuse and role/stock correctness                               |
| `tests/unit/reveal-image.test.mjs`                                                             | Decode/cache/error/stale/unmount correctness                                              |
| `scripts/verify-animation-settings.mjs`                                                        | Disposable role auth and fixture-only settings save/error/RTL/mobile QA                   |
| `scripts/verify-animation-performance.mjs`                                                     | Public Chromium lab comparison with JSON evidence                                         |

The complete created/modified path manifest is appended below. Existing components whose only change is importing `MotionLink` or the shared router retain their business logic.

## Animation catalog

| Effect / switch                   | Trigger and implementation                                                       | Default / easing                                    | Disabled, reduced motion and fallback                                                            |
| --------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Theme reveal / `themeReveal`      | Theme button → `transitionTheme`; root snapshot clip-path or opacity             | 420ms / selected curve                              | Direct theme change when disabled/reduced; uniform 160ms color fallback without View Transitions |
| Theme icon / `themeIcon`          | Selected button SVG Web Animation; small rotation/scale/opacity                  | 180ms / selected curve                              | Static icon, selection still updates                                                             |
| Navigation / `navigationProgress` | Accepted Link, imperative navigation, GET search or history → beam               | 180ms completion / selected curve                   | Beam hidden when disabled; steady readable state when reduced                                    |
| Page reveal / `pageReveal`        | Path/query commit → `.mgmt-shell__main` or `#main-content`                       | 220ms / selected curve; 6px lift or fade            | Instant when disabled/reduced; shell never remounts                                              |
| Loaded content / `contentReveal`  | Real table/report/region replaces initial placeholder → `.motion-content-reveal` | 160ms / selected curve                              | Direct content/empty/error result; no row staggering                                             |
| Placeholder / `skeletonShimmer`   | An actual dynamic region is loading → `.motion-skeleton` / `.mgmt-skeleton`      | 1400ms opacity pulse / ease-in-out                  | Geometry remains still when disabled/reduced                                                     |
| Image / `imageReveal`             | `load` then decode → `.motion-image[data-image-ready]`                           | 160ms / selected curve                              | Instant ready image when disabled/reduced; cached images skip fade                               |
| Dialog / `dialogs`                | Existing dialogs, drawers and preview portals open/close                         | 200ms entrance, 160ms preview exit / selected curve | Immediate panel state; focus trap, Escape, confirmation and hit-testing preserved                |
| Menu / `menus`                    | Account/category/mobile menu opens → `motion-menu-in`                            | 150ms / selected curve                              | Immediate when disabled/reduced; glass text is always opaque                                     |
| Button / `buttonFeedback`         | Existing presses, busy spinners and saved indication                             | 160ms / selected curve                              | Loading labels/disabled locks remain; decorative spinner/press movement stops                    |
| Micro / `microInteractions`       | Existing card/control hover and pressed states                                   | 150ms / selected curve                              | Colors/focus remain; movement removed from configured components                                 |
| Decorative / `ambientMotion`      | Background rotation, brand/product strips and existing decoration                | Store-design interval/speed, no duplicate clock     | Static still content; manual selection remains available                                         |
| Long label / `textRails`          | Measured clipped display text                                                    | Existing measured reading-speed linear loop         | Static wrapped text, single accessible copy; inputs never animate                                |

No new animation library is installed. Important operations do not wait for entrance animations before accepting input.

## Theme reveal implementation

1. Both public header and management topbar pass the clicked **button element**, not a hard-coded coordinate or pointer position, to `transitionTheme`.
2. `getBoundingClientRect()` provides viewport coordinates: center X = left + width/2, center Y = top + height/2. This works for keyboard activation and responsive layouts.
3. Radius = `hypot(max(x, viewportWidth - x), max(y, viewportHeight - y))`. The furthest horizontal/vertical corner distance ensures the expanding circle covers the entire visible screen.
4. `document.startViewTransition` snapshots the old view, executes the theme update callback, and snapshots the new view. Only the latest request ID can commit; skipped old transitions still execute their callback, so the ID guard prevents a rapid click reverting the chosen theme.
5. `applyTheme` sets `data-theme`, stores `miro-theme`, and dispatches the existing theme event. Root tokens update together. CSS temporarily disables ordinary element color transitions while the snapshots are created.
6. Both snapshots remain opaque with normal blending. The old snapshot sits below the new snapshot. A Web Animation clips **only the new snapshot** from `circle(0px at x y)` to its covering radius. The selected fade style uses opacity instead.
7. Promise rejection, hidden-document skips and unsupported pseudo-element animation settle cleanly. A synchronous API exception still applies the selected theme. Repeated clicks skip the prior snapshot; switching effects off/reduced motion skips an active theme transition.
8. Without the API, a consistent fast color transition updates the live DOM. Disabled/reduced motion updates directly. The first page paint uses ThemeBootstrap and does not animate.

Change the CEO’s Theme reveal duration or `DEFAULT_ANIMATION_SETTINGS.durations.theme` for future defaults; keep SQL/schema bounds synchronized. `--motion-theme-origin-x/y` expose the measured origin for QA, not configuration.

## Navigation lifecycle and page shell

`MotionLink` uses Next’s `onNavigate`, which fires only for accepted client navigation. Its wrapper propagates cancellation. Modifier clicks, downloads and external/new-window links do not start a beam. Plain internal anchors are observed after handlers can cancel them. The router wrapper begins imperative push/replace/back/forward; refresh retains existing operation feedback. GET forms include successful form fields in the destination comparison, so same-page search shows progress.

The progress component starts immediately at 12%, approaches 92% in short ticks while waiting, and completes when the pathname/query commits **and** initial region markers (`data-route-loading="true"`) have disappeared. A scoped MutationObserver watches child/loading-marker changes, without watching every style change or animation frame. Background refetches never start a route beam.

Back/forward starts from a capture-phase history listener before Next’s listener commits. Hash-only and same-route activity are ignored. Returning to the current route cancels a superseded pending destination. New navigation clears prior timers. Route errors/end events settle progress. A 20-second watchdog cancels a stalled indicator; it does not report request success. Unmount/pagehide clears timers.

Styling lives in `motion.css`: `--motion-beam-height` (2px), small glow, LTR/RTL transform origin, `--header-sticky-offset` for the public header and `--mgmt-topbar-height` for the console. The beam is fixed and pointer-transparent, so it occupies no layout space.

Console chrome alignment (2026-10-17): Version 2's sidebar brand row uses the same `--navbar-content-height` as the topbar, with no extra sidebar top padding. Expanded brand icon/text share the navbar's vertical center; collapsed mode keeps the icon centered in that row and puts its 44px expand control below it. Version 1 geometry is preserved. The navigation beam uses measured `--mgmt-workspace-left`/`--mgmt-workspace-right` bounds and clips its glow to the workspace, leaving the sidebar clear in both locales and appearance versions. `ManagementTopbar` measures on mount, element resize and window resize (a breakpoint may move the workspace without changing its width), and clears the properties/listener on unmount. Preserve these bounds rather than duplicating sidebar widths in global CSS. `scripts/verify-management-navbar.mjs` checks real disposable CEO/admin sessions, expanded/collapsed alignment, beam lifecycle/bounds, responsive controls and keyboard/axe behavior without changing business records.

`PageReveal` animates the existing changing region with a short 6px lift/fade; it does not change children keys or remount unsaved forms, cart state, sidebar, header or dashboard providers. Initial route loading boundaries remain below persistent layouts.

## Skeletons, images and async outcomes

Shared placeholders use the final geometry, not arbitrary lines:

- `TableSkeleton`: actual column headings/widths, approximately real row heights, optional first-column media and reserved actions. The opt-in `mobileCards` version matches the existing phone cards for suppliers/inventory. Users/customers retain their real scrolling table geometry on phones.
- `TableSkeletonRows`: stays inside an existing DataTable header. Only the loaded tbody or empty region reveals; hundreds of rows never stagger.
- `FormSkeleton`: labeled field/input/button geometry for fetched settings, product editors and customer details.
- `DashboardSkeleton`: reserved metrics and chart structure for overview/finance/analytics/account.
- `ProductCardSkeleton` / `ProductGridSkeleton`: reserved media, category/title/price/action geometry.
- `CategoryPageSkeleton` / `ProductDetailSkeleton`: category hero or image-gallery/product-info structure.
- `ServiceGridSkeleton`: only the database service grid suspends; its static hero/navigation render immediately.
- `CartSkeleton`: existing cart/checkout headings, item image/text/quantity rows and summary; checkout has form geometry during local cart hydration.

There are route-specific loading boundaries under protected admin routes, account, category and product detail. Static auth/legal/marketing content receives no needless skeleton. Suppliers now begin with an actual loading state; server users failures reach an error/retry state rather than an empty list. Customer drawers open immediately with a form skeleton, and cancellation/stale guards keep a late earlier response from replacing the selected customer.

`RevealImage` keeps existing dimensions/aspect ratios/fill stages. Its callback runs parent load handlers synchronously (React’s `currentTarget` is transient), waits for decoding before exposing new pixels, detects already complete cached images, and ignores stale source/unmounted decode completions. Failed loads settle too; `ProductMedia` switches to the existing original illustration fallback. Error/empty content cannot leave an infinite skeleton.

## Motion tokens

| Variable                       | Default                       | CEO range                  |
| ------------------------------ | ----------------------------- | -------------------------- |
| `--motion-theme-duration`      | 420ms                         | 300–500ms                  |
| `--motion-icon-duration`       | 180ms                         | 150–220ms                  |
| `--motion-navigation-duration` | 180ms                         | 100–300ms                  |
| `--motion-page-duration`       | 220ms                         | 180–280ms                  |
| `--motion-content-duration`    | 160ms                         | 120–220ms                  |
| `--motion-skeleton-duration`   | 1400ms                        | 800–2400ms                 |
| `--motion-image-duration`      | 160ms                         | 120–220ms                  |
| `--motion-dialog-duration`     | 200ms                         | 120–300ms                  |
| `--motion-menu-duration`       | 150ms                         | 120–180ms                  |
| `--motion-button-duration`     | 160ms                         | 100–220ms                  |
| `--motion-micro-duration`      | 150ms                         | 100–220ms                  |
| `--motion-easing`              | `cubic-bezier(0.2,0.8,0.2,1)` | Standard/snappy/soft       |
| `--motion-beam-height`         | 2px                           | Developer styling constant |

Snappy = `cubic-bezier(0.16,1,0.3,1)`. Soft = `cubic-bezier(0.4,0,0.2,1)`. Header offsets and theme-origin variables are measured geometry, not timings. Rail distances/durations remain measured by the established store-design configuration, not copied into competing clocks.

## Actual performance work

- Catalog defaults, eight raw reads and role-price reads now start in parallel instead of three sequential batches. `React.cache` shares raw catalog reads within one server request between metadata/page calls; roles keep separate price maps. Anonymous/authenticated raw paths are distinct.
- Category/product/badge lookups use Maps instead of repeatedly scanning arrays. Saved products request only displayed fields and price overrides for saved IDs.
- Published service metadata and page content share their request-scoped read.
- Sales reads independent count/order data together; the count query is HEAD, removing unused count-row payload. Stock movement history and opening balances read together.
- Products/users/customers/suppliers and inventory bound rendered rows using the existing 25/50/100 Pager. Inventory keeps totals over its complete fetched collection, debounces search, and does not reload the independent summary for every keystroke/filter. Existing API page/caps remain; this does not claim server filtering for unlimited datasets.
- Anonymous upstream reads use the existing 15-second timeout, and settings browser operations have bounded requests/cancellation. Configuration outages retain usable safe defaults; settings edit loading fails explicitly.
- CSS/Web Animations target opacity/transform; the small theme reveal is the one intentional root clip-path. No global `will-change`, no heavy motion dependency and no per-row animation framework were added.

Public catalog still loads the active catalog as one collection. Very large catalogs need a separately designed server search/pagination contract. Current DOM bounding is useful but does not invent that contract.

`verify-animation-performance.mjs` compares fresh Chromium contexts against the prior release and this implementation. Its local LCP/CLS/event timing and bundle-transfer samples are lab evidence, not field Core Web Vitals certification or a causal claim about variable database/network latency.

## Adding future components

1. Keep data/authorization/business logic in the existing architecture. Use request-scoped memoization only where it cannot share private data across users.
2. Use `MotionLink` and the shared router for internal navigation. A custom navigation implementation must call `beginNavigation` before routing and `endNavigation` on a handled failure.
3. Put a `loading.tsx` or small Suspense fallback below the persistent shell. Match the final columns/media/actions with TableSkeleton, or the actual card/form geometry. Mark initial pending regions `data-route-loading="true"`; remove the region on **all** outcomes.
4. Use one `.motion-content-reveal` on the finished region. Avoid staggering large tables or hiding the entire site. Retain proper empty/error/retry states and mutation submission locks.
5. Use RevealImage inside an already dimensioned/aspect-ratio stage. Keep alt text, fallback images and meaningful dimensions/sizes; cached images should not replay a fade.
6. Reuse the relevant `--motion-*-duration` and `--motion-easing`. Connect every added effect to its existing feature switch. If a genuinely new motion category is needed, update the schema, SQL validator/public projection, CEO notes, defaults, tests and this catalog together.
7. Keep version-specific geometry and motion in the appearance layers. Both versions and all roles use the colors defined in `src/app/globals.css`. Preserve the immutable historical snapshot when restoring the Version 1 layout and animations.
8. Check 320/390px phones, tablet/desktop, both locales, all themes, keyboard/Escape/focus, reduced motion, empty/error/slow network and safe mocked operations. Wait finite transitions before automated final-state contrast checks; separately assert menus keep readable opacity throughout their entrance.

## Verification and remaining owners

Completed command results and public lab metrics follow; the exact path manifest is at the end of this document. Existing catalog/brand/commercial approval, enquiry privacy/retention, manual bilingual screen-reader/device review, outbound notification delivery and future public tax synchronization remain with the owners listed in `docs/PROJECT_STATUS.md`. Animation/settings changes add no new visitor tracking or customer messaging.

### Completed verification

The source compiles with the locked Next.js 16.3.8 installation; no package/dependency change was needed. Both additive migrations are live following successful isolated SQL verification and exact linked dry runs.

| Command / scope                                                                                              | Result                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`, `npm run typecheck`, `npm run build`                                                         | Passed; production build generated 116 pages/routes                                                                                                                                             |
| `npm run format:check`, `git diff --check`                                                                   | Passed                                                                                                                                                                                          |
| `node --test tests/unit/*.test.mjs`                                                                          | 37/37 passed                                                                                                                                                                                    |
| `python3 scripts/verify-database.py`                                                                         | All 35 migrations and ten SQL suites passed                                                                                                                                                     |
| Production Playwright: motion, appearance, smoke, overlays, cart, merchandising, comprehensive catalog, auth | 93/93 passed; 15 motion tests and five appearance tests included                                                                                                                                |
| `ANIMATION_BASE_URL=http://127.0.0.1:3121 node scripts/verify-animation-settings.mjs`                        | 15 grouped checks, 18 bilingual/theme/desktop/320/390px layouts, zero axe/runtime failures; repeated on final build                                                                             |
| `DESIGN_BASE_URL=http://127.0.0.1:3121 node scripts/verify-design.mjs`                                       | 60 combinations across 320/390/768/1440/1920px, both locales/all themes; 14 axe scans, keyboard, zoom, reduced-motion, sorting/search/preview/contact interactions passed                       |
| `ADMIN_BASE_URL=http://127.0.0.1:3121 node scripts/verify-business-console.mjs`                              | 35 groups, protected live reads, all major management pages, dialogs, RTL/phone layouts and axe passed; final Version 1 shared-metric geometry and unchanged CEO Dark colors explicitly checked |
| `REPORTING_BASE_URL=http://127.0.0.1:3121 node scripts/verify-reporting-workspaces.mjs`                      | Protected live contracts plus synthetic populated Finance/Analytics/Requests interactions, bilingual three-theme layouts, focus/error/race handling and axe passed                              |

Checks used the real protected role boundary with disposable actors. Valid business saves used isolated browser responses; actual invalid/unauthorized writes confirmed API enforcement. SQL mutations run inside disposable PostgreSQL/rollback tests. Existing business records were not changed, and auth actors were deleted. Console screenshots stay under `/tmp`; public/reporting fixture screenshots were visually reviewed locally. Repository evidence is summarized in `docs/animation-system-evidence-2026-10-02/` without private screenshots or credentials.

The slow-route browser test preserves real Flight records and holds only the final page record. It sends all module/loading dependencies before that delayed record, regardless of production serialization order, and releases the data after verifying the real structured fallback. This tests actual streaming behavior rather than injecting a fake loading component.

### Public performance comparison

`PERFORMANCE_BEFORE_URL=http://127.0.0.1:3122 PERFORMANCE_AFTER_URL=http://127.0.0.1:3121 node scripts/verify-animation-performance.mjs` compared a detached build of release `ae00642` with the final implementation. Three fresh Chromium contexts per version, unthrottled local desktop `/en`, 1440×1000, starting Dark. Values are medians:

| Measured value                    |       Previous release |           Final implementation |
| --------------------------------- | ---------------------: | -----------------------------: |
| LCP                               |                  320ms |                          256ms |
| CLS                               |                0.00259 |                        0.00183 |
| TTFB                              |                239.4ms |                        168.7ms |
| Public JavaScript transferred     |          357,845 bytes |                  364,605 bytes |
| Public JavaScript decoded         |        1,284,443 bytes |                1,303,681 bytes |
| Loaded script resources           |                     15 |                             15 |
| Largest sampled interaction event |                   72ms |                           72ms |
| Click to theme state commit       | 0.2ms (instant switch) | 44.9ms (new snapshot prepared) |

These lab measurements cover the motion/analytics build before the account continuation; the continuation did not repeat the removed baseline benchmark. The additional public script transfer in that measured build is 6,760 bytes (about 6.6KiB / 1.9%), with no added library. The theme commit sample includes snapshot preparation; the configured 420ms reveal then finishes independently of business interactions. Missing measurements remain null instead of being represented as zero. LCP/TTFB improvements are observed lab samples with network/database jitter, not a guarantee or a causal attribution. Sampled event timing is **not field INP**. CLS stayed very low in both builds. Very large catalogs still require a separate server search/pagination contract; real-device and field CWV review remain follow-up QA.

### Evidence paths

- `docs/animation-system-evidence-2026-10-02/browser-checks.json`: 93 production browser cases and outcomes.
- `docs/animation-system-evidence-2026-10-02/settings-checks.json`: settings verification scope, role/save isolation and restore behavior.
- `docs/animation-system-evidence-2026-10-02/console-checks.json`: 35 management groups and sanitized protected-read contracts.
- `docs/animation-system-evidence-2026-10-02/reporting-checks.json`: live contract and fixture-report interaction evidence.
- `docs/animation-system-evidence-2026-10-02/design-checks.json`: layout/axe matrix and interaction scope.
- `docs/animation-system-evidence-2026-10-02/performance.json`: all six public lab samples and medians.

## Expanded component design and analytical knowledge

Version 2 applies geometry and motion through its public and console design layers. Both versions inherit the three shared website palettes, including portaled overlays. See [Themes and glass](THEME_GLASS.md) for the colors and the scope of the Dark glass finish.

The analytics additions use existing data, with explicit definitions and genuine missing/error states:

- Recorded activity pace compares two equal **UTC-day chart windows**, names their exact dates, and explains boundary-day coverage. It does not claim an unprovided previous-period comparison.
- Search gaps show no-result event counts/share only when counts are consistent. Repeated searches count as events, not people.
- Contact-channel shares describe recorded CTA clicks, including ties and zero data. They do not imply completed calls, message contents or attributed enquiries.
- The activity map labels event, saved request and sales-order sources separately. It does not invent a customer funnel.
- Product review considers returned products with views and zero enquiry clicks, names the top-ten scope and links to the actual product editor. It does not claim a lost sale.
- Expandable definitions explain session identifiers, clicks versus database requests, daily aggregation and limited product/event coverage.
- Finance interpretation computes average order amount, units per order and gross margin from existing order totals. Previous-period comparison uses an actually returned previous period. Missing/zero denominators display unavailable values.

Additional implementation paths:

| File                                                               | Purpose                                                                         |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `src/styles/appearance-v1.css`                                     | Immutable Version 1 public color/radius/shadow tokens, applied before hydration |
| `supabase/migrations/20261002050000_appearance_version_backup.sql` | Immutable backup, active appearance version and limited public projection       |
| `supabase/tests/appearance_version_backup.sql`                     | Backup/restore, privacy, immutability and audit checks                          |
| `src/lib/report-insights.ts`                                       | Pure interpretation of the existing event/order totals                          |
| `src/components/management/analytics-insights.tsx`                 | Bilingual activity/search/contact/source/product interpretation                 |
| `src/components/management/ui/insight-card.tsx`                    | Reusable centered insight cards, icon frames, definitions and actions           |
| `src/components/management/analytics-dashboard.tsx`                | Existing analytics with truthful event-ratio/top-ten scope and new insights     |
| `src/components/management/finance-dashboard.tsx`                  | Orders-backed financial interpretation with existing reporting controls         |

The new views collect no extra personal information and change no sales/accounting workflow.

## Complete change manifest

All paths below were created or modified for this task. Detailed central behavior is documented above; small link/router integrations preserve the existing business handlers.

| File                                                                      | Purpose                                                                                                                        |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `AGENTS.md`                                                               | Future-agent contracts for motion, restoration, privacy and analytics scope                                                    |
| `docs/ANIMATION_SYSTEM.md`                                                | Full operating guide, motion catalog, code map and verification                                                                |
| `docs/CUSTOMER_DESIGN.md`                                                 | CEO motion/restoration operating instructions alongside Store Design                                                           |
| `docs/DESIGN_SYSTEM.md`                                                   | Active Version 2 palette, icon/metric geometry and original-layer preservation                                                 |
| `docs/OPERATIONS.md`                                                      | Migration rollout, immutable backup and safe verification operations                                                           |
| `docs/PROJECT_STATUS.md`                                                  | Implementation milestones, check outcomes and launch owners                                                                    |
| `scripts/verify-animation-performance.mjs`                                | Public local Chromium before/after lab evidence                                                                                |
| `scripts/verify-animation-settings.mjs`                                   | Live disposable role checks and mocked business-save recovery/layout/restore QA                                                |
| `scripts/verify-business-console.mjs`                                     | Live readonly management QA, effective disabled-field assertions and output override                                           |
| `scripts/verify-design.mjs`                                               | Responsive theme/layout/keyboard/axe matrix using current root URLs, quote-only sorting and real preview/detail links          |
| `scripts/verify-reporting-workspaces.mjs`                                 | Live role/data reads, fixture interactions, bilingual layouts and all-theme axe; output override                               |
| `src/app/[locale]/(auth)/check-email/check-email-client.tsx`              | Accepted internal navigation through MotionLink                                                                                |
| `src/app/[locale]/(auth)/forgot-password/page.tsx`                        | Accepted internal navigation through MotionLink                                                                                |
| `src/app/[locale]/(auth)/login/page.tsx`                                  | Accepted internal navigation through MotionLink                                                                                |
| `src/app/[locale]/(auth)/reset-password/reset-password-client.tsx`        | Accepted internal navigation through MotionLink                                                                                |
| `src/app/[locale]/(auth)/signup/page.tsx`                                 | Accepted internal navigation through MotionLink                                                                                |
| `src/app/[locale]/(protected)/account/loading.tsx`                        | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/analytics/loading.tsx`                | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/audit/loading.tsx`                    | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/categories/loading.tsx`               | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/customers/loading.tsx`                | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/finance/loading.tsx`                  | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/inventory/loading.tsx`                | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/layout.tsx`                           | Management-only design and insight stylesheet installation                                                                     |
| `src/app/[locale]/(protected)/admin/loading.tsx`                          | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/products/[id]/loading.tsx`            | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/products/loading.tsx`                 | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/products/new/loading.tsx`             | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/requests/loading.tsx`                 | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/sales/loading.tsx`                    | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/services/loading.tsx`                 | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/settings/loading.tsx`                 | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/store-design/loading.tsx`             | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/storefront-merchandising/loading.tsx` | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/suppliers/loading.tsx`                | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/users/loading.tsx`                    | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(protected)/admin/users/page.tsx`                       | Preserves an initial server read failure for explicit retry                                                                    |
| `src/app/[locale]/(protected)/worker/page.tsx`                            | Legacy URL now redirects to the shared account (worker task surface removed 2026-11-25)                                        |
| `src/app/[locale]/(public)/about/page.tsx`                                | Accepted internal navigation through MotionLink                                                                                |
| `src/app/[locale]/(public)/contact/page.tsx`                              | Accepted internal navigation through MotionLink                                                                                |
| `src/app/[locale]/(public)/home/page.tsx`                                 | Accepted internal navigation through MotionLink                                                                                |
| `src/app/[locale]/(public)/page.tsx`                                      | Accepted internal navigation through MotionLink                                                                                |
| `src/app/[locale]/(public)/services/[slug]/page.tsx`                      | Accepted internal navigation through MotionLink                                                                                |
| `src/app/[locale]/(public)/services/page.tsx`                             | Accepted internal navigation through MotionLink; Matched dynamic-region placeholders                                           |
| `src/app/[locale]/(public)/store/[category]/[slug]/loading.tsx`           | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(public)/store/[category]/[slug]/page.tsx`              | Accepted internal navigation through MotionLink                                                                                |
| `src/app/[locale]/(public)/store/[category]/loading.tsx`                  | Route-specific dynamic content fallback below the persistent shell                                                             |
| `src/app/[locale]/(public)/store/[category]/page.tsx`                     | Accepted internal navigation through MotionLink                                                                                |
| `src/app/[locale]/error.tsx`                                              | Localized recoverable error and navigation progress termination                                                                |
| `src/app/[locale]/layout.tsx`                                             | Parallel server settings read, root preferences and persistent motion installation                                             |
| `src/app/api/management/inventory/route.ts`                               | Concurrent movement ledger and opening-balance reads                                                                           |
| `src/app/api/management/sales/route.ts`                                   | Concurrent count/order reads and payload-free HEAD count                                                                       |
| `src/app/api/management/settings/animation/route.ts`                      | Role/revision/same-origin validated reads/saves and layout invalidation                                                        |
| `src/app/design-system/page.tsx`                                          | Accepted internal navigation through MotionLink                                                                                |
| `src/components/account/account-dashboard.tsx`                            | Accepted internal navigation through MotionLink                                                                                |
| `src/components/account/account-forms.tsx`                                | Immediate imperative navigation feedback                                                                                       |
| `src/components/analytics/ProductDetailActions.tsx`                       | Accepted internal navigation through MotionLink                                                                                |
| `src/components/auth/live-auth-form.tsx`                                  | Immediate imperative navigation feedback                                                                                       |
| `src/components/auth/logout-button.tsx`                                   | Immediate imperative navigation feedback                                                                                       |
| `src/components/auth/private-closed-page.tsx`                             | Accepted internal navigation through MotionLink                                                                                |
| `src/components/layout/account-menu.tsx`                                  | Accepted internal navigation through MotionLink; Immediate imperative navigation feedback                                      |
| `src/components/layout/footer.tsx`                                        | Accepted internal navigation through MotionLink                                                                                |
| `src/components/layout/header-client.tsx`                                 | Accepted internal navigation through MotionLink; Immediate imperative navigation feedback                                      |
| `src/components/management/admin-nav.tsx`                                 | Accepted internal navigation through MotionLink                                                                                |
| `src/components/management/analytics-dashboard.copy.ts`                   | Localized truthful event/cohort terminology                                                                                    |
| `src/components/management/analytics-dashboard.module.css`                | Centered report metrics and loading geometry                                                                                   |
| `src/components/management/analytics-dashboard.tsx`                       | Preserved reports plus explicit event scope, insights and loading/failure states                                               |
| `src/components/management/analytics-insights.tsx`                        | Existing-data executive signals, sources, channel shares and definitions                                                       |
| `src/components/management/animation-settings.module.css`                 | Responsive note/switch/timing geometry                                                                                         |
| `src/components/management/animation-settings.tsx`                        | Explained bilingual controls, bounded drafts, save/retry/conflict and Version 1 restore                                        |
| `src/components/management/audit-history.tsx`                             | Matched dynamic-region placeholders                                                                                            |
| `src/components/management/categories/categories-manager.tsx`             | Matched dynamic-region placeholders                                                                                            |
| `src/components/management/ceo-settings.tsx`                              | Immediate imperative navigation feedback                                                                                       |
| `src/components/management/customers-manager.tsx`                         | Bounded table, region skeletons and stale-safe customer drawer loading                                                         |
| `src/components/management/finance-dashboard.tsx`                         | Preserved finance controls plus real-period order-backed ratios/loading                                                        |
| `src/components/management/inventory-manager.tsx`                         | Column/card placeholders, debounced search, independent totals and bounded DOM                                                 |
| `src/components/management/overview-panel.module.css`                     | Centered overview metric icon/content/footer layout                                                                            |
| `src/components/management/overview-panel.tsx`                            | Accepted internal navigation through MotionLink                                                                                |
| `src/components/management/product-editor/media-gallery.tsx`              | Decode-ready images; Matched dynamic-region placeholders                                                                       |
| `src/components/management/product-editor/new-product-form.tsx`           | Immediate imperative navigation feedback; Matched dynamic-region placeholders                                                  |
| `src/components/management/product-editor/product-editor.module.css`      | Token-based saved feedback and independent switch selectors                                                                    |
| `src/components/management/product-editor/product-editor.tsx`             | Accepted internal navigation through MotionLink; Immediate imperative navigation feedback; Matched dynamic-region placeholders |
| `src/components/management/product-management.tsx`                        | Matched initial table, bounded rows and shared route/image behavior                                                            |
| `src/components/management/products/ImagesManager.tsx`                    | Decode-ready images                                                                                                            |
| `src/components/management/requests/requests-queue.tsx`                   | Matched dynamic-region placeholders                                                                                            |
| `src/components/management/sales-history-view.tsx`                        | Matched dynamic-region placeholders                                                                                            |
| `src/components/management/sales-history.tsx`                             | Matched dynamic-region placeholders                                                                                            |
| `src/components/management/services/services-manager.tsx`                 | Matched dynamic-region placeholders                                                                                            |
| `src/components/management/settings-panel.tsx`                            | Stable shell, parallel initial section reads and independent pending/error regions                                             |
| `src/components/management/shell/management-shell.tsx`                    | Accepted internal navigation through MotionLink                                                                                |
| `src/components/management/shell/management-topbar.tsx`                   | Accepted internal navigation through MotionLink; Immediate imperative navigation feedback                                      |
| `src/components/management/shell/workspace-tools.tsx`                     | Accepted internal navigation through MotionLink                                                                                |
| `src/components/management/storefront/store-design.tsx`                   | Accepted internal navigation through MotionLink; Decode-ready images                                                           |
| `src/components/management/storefront/storefront-merchandising.tsx`       | Column placeholders, decode-ready previews and keyboard-scrollable preview rail                                                |
| `src/components/management/suppliers-manager.tsx`                         | Genuine initial loading, matched phone/table geometry and bounded rows                                                         |
| `src/components/management/ui/data-table.tsx`                             | Column-aware pending rows and a single finished tbody/empty reveal                                                             |
| `src/components/management/ui/icon-action.tsx`                            | Preserves explanatory aria-describedby alongside tooltip IDs                                                                   |
| `src/components/management/ui/index.ts`                                   | Shared primitive exports for the loading/insight integrations                                                                  |
| `src/components/management/ui/insight-card.tsx`                           | Reusable centered interpretation card with definitions/actions                                                                 |
| `src/components/management/ui/overflow-text.tsx`                          | Global measured display-text control, inputs remain static                                                                     |
| `src/components/management/ui/page-header.tsx`                            | Shared localized section/icon geometry                                                                                         |
| `src/components/management/ui/reporting-workspace.module.css`             | Shared header emblem and report shapes                                                                                         |
| `src/components/management/ui/reporting-workspace.tsx`                    | Section-specific icons for request, finance and analytics workspaces                                                           |
| `src/components/management/ui/skeleton.module.css`                        | Placeholder dimensions, columns and opt-in phone cards                                                                         |
| `src/components/management/ui/skeleton.tsx`                               | Reusable table, row, form, dashboard and list loading geometry                                                                 |
| `src/components/management/use-collection-page.ts`                        | Bounded 25/50/100 collection rendering through the existing Pager                                                              |
| `src/components/management/users-management.tsx`                          | Bounded visible table and explicit loading/error handling                                                                      |
| `src/components/motion/animation-provider.tsx`                            | Runtime settings, reduced-motion overrides and same-origin tab synchronization                                                 |
| `src/components/motion/motion-link.tsx`                                   | Accepted client link navigation feedback, respecting cancellation                                                              |
| `src/components/motion/navigation-events.ts`                              | Shared navigation start/end events                                                                                             |
| `src/components/motion/navigation-progress.tsx`                           | Route/region completion, rapid cancellation, history and stalled-navigation cleanup                                            |
| `src/components/motion/page-reveal.tsx`                                   | Content-only finite route reveal without remounting forms or shell                                                             |
| `src/components/motion/theme-transition.ts`                               | Actual button origin, snapshot reveal, icon feedback and safe fallback                                                         |
| `src/components/motion/use-motion-router.ts`                              | Immediate imperative route feedback, preserving refresh behavior                                                               |
| `src/components/products/ProductDetailInteractive.tsx`                    | Decode-ready images                                                                                                            |
| `src/components/products/ProductSubNav.tsx`                               | Accepted internal navigation through MotionLink; Decode-ready images                                                           |
| `src/components/public/experience-sections.tsx`                           | Accepted internal navigation through MotionLink                                                                                |
| `src/components/public/solution-detail.tsx`                               | Accepted internal navigation through MotionLink                                                                                |
| `src/components/requests/request-list.tsx`                                | Immediate imperative navigation feedback                                                                                       |
| `src/components/ui/reveal-image.tsx`                                      | Decoded/cached image reveal with source/error/unmount guards                                                                   |
| `src/features/cart/cart-page-client.tsx`                                  | Accepted internal navigation through MotionLink; Decode-ready images; Matched dynamic-region placeholders                      |
| `src/features/cart/cart-skeleton.tsx`                                     | Cart/checkout hydration stages with actual item/summary/form geometry                                                          |
| `src/features/cart/checkout-page-client.tsx`                              | Accepted internal navigation through MotionLink; Matched dynamic-region placeholders                                           |
| `src/features/cart/header-shopping-link.tsx`                              | Accepted internal navigation through MotionLink                                                                                |
| `src/features/catalog/catalog-skeleton.tsx`                               | Product card/grid/category/detail and published-service loading geometry                                                       |
| `src/features/catalog/overflow-label.tsx`                                 | Global long-label switch with static accessible fallback                                                                       |
| `src/features/catalog/product-card.tsx`                                   | Motion navigation, decoded media and honest unpublished-price metadata                                                         |
| `src/features/catalog/product-hover-preview.tsx`                          | Central dialog exit timing with preserved portal focus/hover lifecycle                                                         |
| `src/features/catalog/product-media.tsx`                                  | Decode-ready images                                                                                                            |
| `src/features/catalog/product-moving-rail.tsx`                            | Global decorative-motion control without losing preview pause                                                                  |
| `src/features/catalog/store-live-refresh.tsx`                             | Immediate imperative navigation feedback                                                                                       |
| `src/features/store-design/company-rail.tsx`                              | Global ambient control, keyboard-accessible static scrolling and focus pause                                                   |
| `src/features/store-design/store-hero-backdrop.tsx`                       | Global background-motion control and pause/hidden/reduced lifecycle                                                            |
| `src/lib/animation-settings-server.ts`                                    | Limited public projection read with safe outage defaults                                                                       |
| `src/lib/animation-settings.ts`                                           | Strict contract, defaults, bilingual effect notes and timing bounds                                                            |
| `src/lib/appearance-presets.ts`                                           | Immutable Version 1 motion/theme snapshot and validated backup metadata                                                        |
| `src/lib/motion.ts`                                                       | Root attributes, duration variables and easing curves                                                                          |
| `src/lib/public-services.ts`                                              | Request-scoped published-service reuse between metadata and pages                                                              |
| `src/lib/report-insights.ts`                                              | Pure UTC-window, search/channel and signed finance interpretation                                                              |
| `src/lib/store-data.ts`                                                   | Parallel/request-scoped catalog reads and role-safe indexed lookups                                                            |
| `src/lib/supabase/public-server.ts`                                       | Bounded anonymous upstream fetches                                                                                             |
| `src/styles/appearance-v1.css`                                            | Original effective public tokens for immediate Version 1 restoration                                                           |
| `src/styles/console-evolution.css`                                        | Version 2 management geometry and readable bright palettes; Dark unchanged                                                     |
| `src/styles/customer-evolution.css`                                       | Version 2 public palette, shapes, icons, responsive geometry and stock contrast                                                |
| `src/styles/insights-refinement.css`                                      | Responsive interpretation cards, channel shares and source maps                                                                |
| `src/styles/motion.css`                                                   | Central effect selectors, tokens, fallback, keyboard rail pause and reduced motion                                             |
| `supabase/migrations/20261002040000_animation_settings.sql`               | Additive config, public projection and strict actor/revision/audit transaction                                                 |
| `supabase/migrations/20261002050000_appearance_version_backup.sql`        | Protected immutable backup and active appearance-version contract                                                              |
| `supabase/tests/animation_settings.sql`                                   | Permission, projection privacy, validation, conflict and atomic audit checks                                                   |
| `supabase/tests/appearance_version_backup.sql`                            | Snapshot immutability including service role, restore/re-enable and business-data preservation                                 |
| `tests/customer-evolution.spec.ts`                                        | Version 1 restoration, management Dark exclusion and phone/light contrast regressions                                          |
| `tests/motion.spec.ts`                                                    | Origin/rapid/persistence/fallback/reduced settings and navigation lifecycle regressions                                        |
| `tests/store-cart.spec.ts`                                                | Final-state accessibility after real pending content/finite transitions settle                                                 |
| `tests/unit/animation-data-performance.test.mjs`                          | Concurrent reads, request reuse, price/role isolation and stock semantics                                                      |
| `tests/unit/animation-settings.test.mjs`                                  | Schema bounds/privacy, every feature, immutable preset and fallback isolation                                                  |
| `tests/unit/report-insights.test.mjs`                                     | Honest windows, missing/zero baselines, search consistency and channel/finance arithmetic                                      |
| `tests/unit/reveal-image.test.mjs`                                        | Decode/cache/source/error/unmount correctness                                                                                  |
| `docs/animation-system-evidence-2026-10-02/browser-checks.json`           | Sanitized verification evidence for this task                                                                                  |
| `docs/animation-system-evidence-2026-10-02/console-checks.json`           | Sanitized verification evidence for this task                                                                                  |
| `docs/animation-system-evidence-2026-10-02/design-checks.json`            | Sanitized verification evidence for this task                                                                                  |
| `docs/animation-system-evidence-2026-10-02/performance.json`              | Sanitized verification evidence for this task                                                                                  |
| `docs/animation-system-evidence-2026-10-02/reporting-checks.json`         | Sanitized verification evidence for this task                                                                                  |
| `docs/animation-system-evidence-2026-10-02/settings-checks.json`          | Sanitized verification evidence for this task                                                                                  |

## Account continuation and additional browser engines — 2026-10-02

The account dashboard uses the same image, text-rail, button and global motion controls. Its Version 2 icon frames/card geometry use the existing appearance switch, and Version 1 retains the safety improvements (honest failures, bounded data, localization and phone fitting). The restore control changes appearance and motion, not account data or business behavior.

Account history and canonical saved reads start together. History and saves are limited to the latest ten source entries; saved entries are further filtered by existing active/visibility rules. `getSavedProductsWithCanonicalData` returns `null` on failed reads, including role-price and category failures, and an array for a successful read. Never coerce `null` into a misleading empty account. Role-price reads remain scoped to the viewer and the saved IDs. Forms keep independent statuses, abort on unmount, prevent duplicate in-flight submissions and never automatically retry an uncertain write.

Additional production checks can be run with `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3121 PLAYWRIGHT_REUSE=1 npx playwright test --config=playwright.cross-browser.config.ts`. Install the optional engines with `npx playwright install firefox webkit`. This checks native motion/backup/contrast behavior in Firefox, desktop WebKit and WebKit with an iPhone device profile; physical iPhone and screen-reader sign-off remain separate owner actions.

Additional continuation files:

- `playwright.cross-browser.config.ts`
- `src/components/account/remove-saved-button.tsx`
- `src/lib/account-presentation.ts`
- `tests/unit/account-presentation.test.mjs`

The indicator exposes `data-ready="true"` after its own listeners are installed; browser checks must wait for this as well as provider readiness before synthetic navigation events. The navigation beam also waits for actual elements in `#main-content`: WebKit can commit a URL while the route consists only of React boundary comments. Its listener lifetime depends on the beam's enabled state and duration, so equivalent server settings or unrelated motion updates do not cancel an in-flight trip. The slow-route fixture aborts speculative category prefetches, delays only the real page record and leaves real loading-boundary records available; it does not inject a skeleton.

Account verification: `ACCOUNT_BASE_URL=http://127.0.0.1:3121 node scripts/verify-account-experience.mjs`. The script uses a disposable customer and its own saved record, mocks every profile/request submission, and cleans up auth/saved data in `finally`. It covers 18 bilingual/theme/screen-size layouts, automated accessibility, canonical product links, independent statuses, duplicate submit prevention, preserved drafts and retryable removal with keyboard focus recovery. `ACCOUNT_OUTPUT_DIR` selects an output directory; screenshots contain only disposable test identity data and stay outside this repository.

- `scripts/verify-account-experience.mjs`
- `tests/unit/account-dashboard.test.mjs`

### Completed continuation verification

The final production matrix passed **80/80**, without retries or flakes: 20 motion/appearance cases in each of Chromium, Firefox, desktop WebKit and WebKit with an iPhone profile. Eight focused repeated slow-category checks also passed after fixing the indicator lifetime and streamed-content settlement. The account script passed seven groups including **18** locale/theme/320/390/1440 layouts with zero overflow, axe violations or runtime errors, preserved form drafts, canonical product links and removal focus recovery. Lint, typecheck, build, formatting, diff checks and **44/44** unit cases passed. Real-device/screen-reader and business/legal/privacy sign-off remain owner actions. No deployment was performed.

- `docs/animation-system-evidence-2026-10-02/cross-browser-checks.json`: final four-profile production motion/appearance cases, without private auth data.
- `docs/animation-system-evidence-2026-10-02/account-checks.json`: sanitized account layout/interaction results; no actual test identity or product IDs.

## Product preview styles — 2026-10-09

CEO Settings → Animation → Style and timing now includes **Product preview style**:

- **Soft Reveal** is the Version2 default: a gentle fade and 6px lift with a uniform 0.985 starting scale, no tilt or overshoot, and a restrained source-card lift.
- **3D Pop Up** preserves the original source-card press, proportional 3D expansion and tilt keyframes. Select it and Save and apply to return to the previous effect. Existing dialog/content timings and Store design hover delay are preserved for both styles.

The choice is `productPreviewStyle` (`soft-reveal` / `3d-pop-up`) in the validated animation contract and limited public RPC. Migration `20261009010000_product_preview_styles.sql` preserves authorization, PT409 conflicts, atomic audit and the immutable Version1 row. The historical backup is decoded with 3D Pop Up; its stored contents are never rewritten. A restored Version1 draft includes that explicit choice.

Keep the legacy keyframes and intent styles when editing Soft Reveal. New image geometry is gated to Version2. Image frames in product cards, moving rails and previews bound natural aspect ratios and round the bitmap itself. Portal geometry is measured before its first paint. Explicit close cannot be canceled by late pointer/focus events, returning focus does not activate the preview button, and hover reopening requires leaving the source card. Touch devices use the explicit preview button rather than synthesized mouse hover. Reduced motion and the master/dialog switches override both styles; no presentation preference may bypass them.

Verification: `tests/product-preview-styles.spec.ts`, `tests/unit/animation-settings.test.mjs`, `supabase/tests/animation_settings.sql`, `supabase/tests/appearance_version_backup.sql`, and `scripts/verify-animation-settings.mjs` (disposable actor, valid business saves mocked).

Final verification for this change: 17 Chromium/desktop-WebKit/iPhone-WebKit cases passed, with the desktop-only hover case skipped on the touch profile; 15 settings integration groups and six settings unit tests passed. Firefox launch is blocked locally by a missing-profile-folder runtime error. Physical-device and screen-reader sign-off remains separate.

### Consistent preview anatomy and motion follow-up — 2026-10-09

Version2 previews now share a 480×600px frame constrained to 16px viewport gutters. A fixed-height centered image stage and horizontal thumbnails keep single/multiple-image products aligned. Full supplied description, brand, model, warranty and specification rows scroll in a keyboard-focusable region; actions stay in the footer. Do not reintroduce whole-card scrolling, variable gallery columns or content-driven popup heights. Missing catalog information is not synthesized.

Soft Reveal now starts at 8px / uniform 0.975 scale. `productPreviewTiming` in `src/lib/motion.ts` derives entrance at 1.5× saved dialog timing and exit at 1.25× saved content timing (300/200ms by default). CSS uses those computed tokens and the portal uses the same exit duration. Legacy 3D Pop Up retains its saved timing and keyframes. Reduced motion and disabled motion still win. Tests compare three real products and stress long details at 320×480 in both locales.

### Responsive whole-card 3D hover — 2026-10-10

**3D Pop Up · Smooth** (`3d-pop-up-smooth`) is the owner's selected current style. The original **3D Pop Up** (`3d-pop-up`) remains selectable and Version1 restores keep that original style. Smooth defaults to a 200ms entrance, 140ms exit and up to 120ms hover intent; timing follows `productPreviewTiming` / `productPreviewHoverDelay` with responsive bounds. The whole card lifts uniformly (160ms, 1.008 scale), while the image has no independent transform. The preview scales uniformly from 0.96 with a gentle 2° tilt and no bounce. Never derive different X/Y scales for Smooth.

ProductCard mouse handlers belong on the article, covering text, price and actions as well as the image. Preserve touch gating and the explicit-dismissal/focus-return safeguards. Smooth remains controlled by master/dialog/micro switches and reduced motion. Migration `20261010010000_smooth_whole_card_preview.sql` extends validation and audits the owner's active style selection without modifying the immutable backup. CEO saves still require revision and active-role authorization.

Production Safari QA must use HTTPS: the application's production CSP upgrades insecure resources, which can prevent hydration on a plain HTTP local origin. Do not remove that CSP directive to make a local motion check pass. Temporary QA certificates/configuration belong outside tracked project files and must be cleaned up.

Saved client preferences are based on the serialized server setting values, not their object identity. Equivalent RSC refresh payloads must not discard a locally saved choice or master-off state. Different server settings still update the active base.

Final whole-card verification: 35 production HTTPS Chromium/desktop-WebKit/iPhone-WebKit cases passed; four desktop-hover cases intentionally skipped on the touch profile. All three styles, both locales, equal preview geometry, natural image fit, keyboard/reduced-motion/master-off and long content at 320×480 passed. Settings integration passed 15 groups and six settings unit tests passed. Firefox retains the documented local profile launch blocker; physical-device/screen-reader approval remains separate.

### Sectioned preview sources and touch hold — 2026-10-11

The owner's section-specific request supersedes the whole-card hover contract above. Public grid and moving-rail cards have image, details, pricing and actions sections (`data-product-section`) with subtle theme-token dividers. Only the upper `data-preview-source` wrapper owns hover, keyboard focus and touch/pen hold. The sibling bottom actions stay visible and independently clickable, including an explicit quick-preview button; hovering or focusing that row dismisses source intent immediately. Keep footer hit-testing clear during both opening and closing frames. Portal return intent uses `hoverSourceRef`, rather than the whole trigger frame.

Desktop hover placement measures `actionsRef`, constrains the popup height above its buttons and also bounds the scaled first frame. Gallery/details flex within that room, with internal details scrolling and stable popup actions. Explicit button/hold previews retain full viewport-bounded geometry. The late additive layer `src/styles/product-card-sections.css` owns this anatomy and source-only feedback without changing saved style settings or the Version1 backup.

When little room remains above a scrolled source, prefer a disjoint side frame, then the larger space below the footer. Those fallbacks grow in place so the animation cannot cross the original buttons. A compact frame hides the gallery below 240px available height; below 160px it uses a small close control and scrolling details with the original action row as the available actions. Do not force gallery/footer minimum heights into a tiny clipped dialog. Newly scrollable Version1 details must also be keyboard reachable.

Touch/pen holds use `use-preview-long-press.ts`: 500ms with immediate local press feedback, no prevention on pointerdown, 10px movement tolerance and source-boundary checks. Movement, scroll, pointer cancellation, a second contact, blur/backgrounding and unmount cancel pending timers. Native taps remain links; a completed hold guards only its native release click (including a portal-retargeted click), then a new press clears the guard. Keyboard activations are never suppressed. Preserve coarse-pointer callout/selection suppression only on eligible sources, native pan/pinch, reduced motion and the explicit accessible button. Do not add touch hover synthesis or move buttons back inside the eligible wrapper.

Hover handlers accept only actual mouse `PointerEvent`s, including on hybrid touch/mouse hardware. Shared stationary dismissal must release during document capture before React source PointerMove evaluates intent. A fired hold's guard owns its release/cancel listeners independently of source intent, so footer entry cannot remove its eventual expiry; scoped context menus are also captured while holding.

Safari may blur focused details with a null related target before clicking a popup button that does not take mouse focus. Track actual pointer activation inside the portal and preserve its hit-testing through that blur, until release/cancel; keyboard and outside departures still dismiss normally. Do not let an ordinary blur close the portal before its Close/gallery/action click arrives.

Verification adds `tests/product-card-sections.spec.ts` alongside preview-response/style/loading regressions. Native Chromium CDP touch proves the 499/500ms boundary, release suppression, ordinary tap/footer navigation and cancellation on phones/tablets. Desktop Chromium/WebKit verify real footer hit-testing; native hardware and screen-reader acceptance remain separate QA actions.

Completed production verification: 93 applicable cases passed with zero failures/flakes across Chromium, desktop WebKit and iPhone WebKit; 48 profile/geometry cases skipped (native CDP-only sequences, desktop hover on touch and unavailable exposed-neighbor geometry). The now-visible rail preview button additionally passed desktop Chromium/WebKit keyboard/focus checks after removing its obsolete touch-only skip, for 95 applicable cases. Native CDP pen also passed the real 499/500ms boundary. All three actual popup animations preserve footer clearance at start/mid/end; compact 320×240 details scrolling and Close work in both desktop engines, including Safari's null-blur behavior. Layout QA passed all 24 locale/theme/320–1440px combinations. Temporary loop fixture and HTTPS QA setup were removed; no production deployment or database presentation-setting change was made.

### Source-width expansion follow-up — 2026-10-10

The owner's Netflix-like widening request supersedes Smooth's fixed 0.96 scale and short 120ms intent described above. `calculatePosition` measures the source width, center and top against the actual mounted portal before paint. Smooth uses `--sf-preview-source-scale` uniformly on both axes and source X/Y translation with a top-center origin. The entrance grows from that source-aligned box to the stable final frame; the exit returns toward it. Preserve viewport clamps and never stretch X/Y independently. Original 3D Pop Up keyframes are unchanged.

Smooth intent is now bounded to 160–280ms (normal saved 200ms retained), entrance to 260–380ms at 1.6× saved dialog duration (default 320ms), and exit to 180–240ms at 1.25× saved content duration (default 200ms). The monotonic easing decelerates into the final width without overshoot. Explicit button activation still skips hover intent, reduced motion/master-off still override all animation, and settings/removal use shared timing helpers. Browser tests pause the actual animation at its start/midpoint/end to compare the source box and confirm progressive uniform growth.

Keep the opening surface opaque while it widens so underlying product text does not bleed through. Final verification: 35 production Chromium/desktop-WebKit/iPhone-WebKit cases passed (four intentional desktop-hover skips on touch); after the opacity correction, six Chromium/WebKit source-alignment/growth/readability cases passed again. Lint/typecheck/build and six settings unit tests passed. No new database mutation or tracking. QA retains manual physical-device/screen-reader acceptance; release owner deploys the frontend.

### Product card widgets and responsive gallery — 2026-10-14

Version 2 previews use a separate 52px side thumbnail picker, with 44px horizontal thumbnails at widths up to 380px. Short narrow phones (height up to 600px) keep the picker beside the image so gallery chrome cannot collapse the main image. This supersedes the earlier horizontal-overlay thumbnail contract; gallery/details/footer remain independently bounded and the complete supplied details remain scrollable. New geometry/palette overrides stay scoped to Version 2.

Main images and thumbnails use `ProductMedia` with natural contained proportions and a failed-image illustration fallback. Gallery arrows and Close have 44px targets; the centered counter must not collide with either arrow in Hebrew or English. Use logical arrow placement and preserve hover/focus contrast in all themes. ArrowLeft/ArrowRight follow the locale; Home/End select the first/last image. Selection scrolls only the thumbnail picker, never the document. Native taps, source-only hover/hold, footer clearance, explicit dismissal and reduced-motion controls retain their existing contracts.

`tests/product-card-widgets.spec.ts` covers both locales, all three themes and 320/390/1440px layouts, image-stage visibility, independent picker geometry, arrow/counter separation, keyboard selection, wraparound and focus recovery. It uses current public products by default; `PRODUCT_WIDGETS_PATH` can select a disposable local multi-image fixture, and `PRODUCT_WIDGETS_SCREENSHOTS` selects an external screenshot directory. Never publish the fixture or mutate catalog/settings for layout verification. Main-image fit assertions must scope to `.sf-hover-preview-media`, since thumbnails also use the shared media wrapper.

### Reconstructed preview controls and picker clearance — 2026-10-16

The October 15 status entry described changes absent from the source tree. The
current reconstruction puts the Version 2 image, vertically centered 44px arrows
and counter in independent grid cells. Close has its own in-flow row with focus
clearance; the minimal-height hover fallback keeps its compact original control.
Side pickers reserve thumbnail padding and native scrollbar width; horizontal
pickers reserve scrollbar height and remove the unused vertical gutter. Selection
uses client bounds (including RTL scrollbar placement), converts animated screen
coordinates to CSS pixels, and observes picker resizing without scrolling the
page. The observer disconnects when the popup changes/unmounts.

`tests/product-card-widgets.spec.ts` now verifies seven widths, both locales and
three themes, actual Close clicks, image/arrow/counter separation, scrollbar fit,
keyboard wraparound and selection recovery while resizing an open preview. The
new 16-case Chromium matrix passed; current cross-engine evidence is recorded in
`docs/DOCUMENTED_CHANGE_RECONCILIATION.md`, separately from historical Windows QA.

## Storefront preview magnifier placement — 2026-10-22

- The Version 2 card preview renders the magnifier toggle in the toolbar beside Close, not in the image tools row. `ProductImageMagnifier` supports an optional `togglePortalTarget`; the detail page still uses the tools-row control. Preserve the lens/wheel/slider behavior, focus return to the toggle, `aria-controls`, Escape ordering and reduced-motion handling when changing this placement. The toolbar tooltip opens downward and must stay above the gallery.
