# Performance evidence

## December 11 catalog pagination

The disposable PostgreSQL and PostgREST benchmark compared anonymous and worker views at 100, 1,000 and 10,000 products under an enforced 1,000-row response cap. The earlier unpaginated read showed 100 false zero-stock items at 1,000 products. At 10,000, the capped baseline returned 1,000 products instead of 10,000, with 182 false zero-stock items and 180 missing photos in the returned records. These failures affected both viewer roles.

The catalog now requests an exact count on the first page, reads the remaining ranges in groups of up to three per projection, and uses stable row keys and the existing shared deadline to reject incomplete results. The first serial 10,000-product attempt exhausted the 12-second deadline on the concurrently loaded Mac and returned unavailable. The batched run passed at all three sizes with zero false zero-stock and missing-photo entries for both roles. It recovered the full 834-product sample root category and all 2,000 worker price overrides at the largest size.

| Synthetic products | Variants | Photos | Warm median, public / worker | Public / worker requests |
| -----------------: | -------: | -----: | ---------------------------: | -----------------------: |
|                100 |      200 |    150 |                   24 / 22 ms |                  11 / 12 |
|              1,000 |    2,000 |  1,500 |                   72 / 32 ms |                  13 / 14 |
|             10,000 |   20,000 | 15,000 |                 651 / 768 ms |                  53 / 55 |

The 10,000-product first reads took about 1.14 seconds for the public view and 0.79 seconds for the worker view. Loopback search warm medians at that size were 286 ms for exact SKU, 508 ms for a broad Hebrew query and 153 ms for a query without matches. The measurements include local Data API processing and full result assembly. At 10,000, the separate root and child SQL projections used category indexes and returned 834 and 209 rows respectively. The full app category page still loads the live catalog before filtering. Request count and search time remain scale targets for future work.

```sh
MIRO_POSTGREST_BIN=/path/to/postgrest python3 scripts/verify-database.py --catalog-performance
node --test tests/unit/store-data-loading.test.mjs tests/unit/animation-data-performance.test.mjs
```

The benchmark stores raw timings and `EXPLAIN ANALYZE` results under `test-results/catalog-database-benchmark`. No hosted database was used for this run.

## December 9 local production sample

The synthetic simulator fixture ran Next.js 16.4.6 in production mode on loopback. Chromium used the iPhone 15 viewport without network throttling. Cold means a new browser context after the server started. Warm means reloading in that context. The original JSON includes navigation timing, layout shift, transfer size, image requests and the final destinations.

```sh
MIRO_SIM_PORT=3216 npm run simulator -- serve --production
node scripts/measure-storefront.mjs http://127.0.0.1:3216
```

| Route            | English cold / warm LCP | Hebrew cold / warm LCP | Cold requests | Cold transferred JavaScript |
| ---------------- | ----------------------: | ---------------------: | ------------: | --------------------------: |
| Storefront       |             92 / 100 ms |           128 / 124 ms |         38–40 |                      343 kB |
| Cameras category |              60 / 76 ms |            108 / 76 ms |            41 |                      339 kB |
| Camera detail    |              64 / 92 ms |            100 / 80 ms |         42–44 |                      342 kB |
| Cart             |             68 / 100 ms |            120 / 52 ms |            41 |                      304 kB |
| Checkout request |              64 / 48 ms |             48 / 76 ms |            35 |                      235 kB |

The reported initial CLS was zero. Interaction entries above the 16 ms observation threshold were unavailable in this sample. The six protected-route samples measured the login redirect. Authenticated account, management and POS performance, representative photo load and physical-device timing remain open. No hosted workload was generated.

## Local baseline

| Check                                   | Environment                                                                                                  | Measurement                                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Production build at `2cab86a`           | Isolated macOS checkout, Node 24.13.0, Next.js 16.4.6 with Turbopack and a reserved example canonical domain | Compilation 6.0 seconds, TypeScript 10.8 seconds and 165 entries in the build's static generation stage               |
| Updated production build                | Separate isolated checkout, same tool versions, while lint, typecheck and unit checks ran                    | Compilation 15.8 seconds, TypeScript 13.2 seconds and the same 165 static-generation entries                          |
| Product metadata and role-aware catalog | Request-scoped catalog harness                                                                               | One session product read shared by the metadata and role-aware rendering. Guest projection omits the role-price query |

## Local production HTTP smoke

Four sequential HTML reads per route against `next start` on loopback used synthetic catalog data. Timings cover the entire HTTP response. The first `/en` read also warmed the application process. Each route returned HTTP 200.

| Route                              | First read | Median of the next three |
| ---------------------------------- | ---------: | -----------------------: |
| `/en`                              |   520.5 ms |                  14.4 ms |
| `/he`                              |    15.0 ms |                  11.9 ms |
| `/en/store/cameras`                |    18.2 ms |                  10.4 ms |
| `/en/store/cameras/fixture-camera` |    20.0 ms |                  11.2 ms |

The product detail now shares its role-neutral catalog projection between metadata and structured data within the same render. It reuses existing raw catalog projections and preserves the existing separate role-price read for shopping. The SEO change adds no persistent cache for product prices or stock. [Catalog regression](../../tests/unit/animation-data-performance.test.mjs)

Real-route throughput, LCP, INP, CLS, layout on physical devices, cold storage, and large-catalog scalability still require measurement. For the next local pass, capture cold and warm results for the storefront, a category, a product, cart, checkout and management before optimizing. Use the same synthetic dataset and network/viewport conditions for comparisons. Include Hebrew and English, narrow desktop and responsive viewports. The existing production deployment is outside this performance run.
