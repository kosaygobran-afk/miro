# Performance evidence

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
