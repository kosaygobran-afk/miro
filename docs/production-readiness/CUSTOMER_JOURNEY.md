# Persisted customer journey

Updated December 9, 2026. The browser rehearsal uses real Next.js routes, local PostgREST and disposable PostgreSQL 17.11. The Auth double supplies only synthetic users and cookies. The December 7 settled rerun passed in Chromium. [Implementation and assertions](../../scripts/verify-shopping-journey.mjs)

| Actor    | Hebrew and English verification                                                                                                                                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guest    | Storefront search, category and detail navigation, selected variant and optional offer, cart, changed-price refresh, stale stock rejection and request confirmation. SQL confirmed public unit amounts of ₪121.50 and ₪22.50 in the tested configuration.                                   |
| Customer | Guest selections imported after sign-in, synchronized in another session and survived a lost response with the same submission key. The authoritative unit amounts were ₪121.50 and ₪22.50. A second customer saw an empty cart, wishlist and request projection when tested for isolation. |
| Worker   | Same customer workflow and private account data. SQL confirmed role-specific unit amounts of ₪81.00 and ₪18.00 in the tested configuration. The request-only checkout recorded no payment.                                                                                                  |
| Staff    | Opened the management queue, found the customer request, updated it to `in_progress` and read the saved status directly in PostgreSQL.                                                                                                                                                      |

The browser displayed references for the successful submissions. Seven saved requests matched the expected shopper, locale, selected items and processing path. Every request had one creation audit and `payment_collected=false`. SQL found zero orders and zero payment attempts. The test checks that account cart clearing completes after confirmation before continuing.

```sh
SHOPPING_REVIEW=1 COMMERCE_PRODUCTION=0 \
  MIRO_POSTGREST_BIN=/path/to/local/postgrest \
  COMMERCE_OUTPUT_DIR="$PWD/test-results/shopping-review" \
  python3 scripts/verify-commerce-integration.py
```

Create the output directory before running. Earlier cold starts timed out. The settled rerun used prewarmed routes and one browser process. Its ignored evidence is under `test-results/database-rail-acceptance/shopping-browser-settled/`. Repeat against approved restored staging after database rollout. See the iOS report for progress on device-specific flows. [Database rollout](DATABASE_ROLLOUT.md) · [iOS acceptance](IOS_ACCEPTANCE.md)
