import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { z } from "zod";

const compile = (source) =>
  ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
const storeSource = await readFile(
  new URL("../../src/lib/store-data.ts", import.meta.url),
  "utf8",
);
const pricingSource = await readFile(
  new URL("../../src/lib/catalog/pricing.ts", import.meta.url),
  "utf8",
);
const servicesSource = await readFile(
  new URL("../../src/lib/public-services.ts", import.meta.url),
  "utf8",
);
const money = {};
runInNewContext(
  compile(
    await readFile(
      new URL("../../src/lib/commerce/money.ts", import.meta.url),
      "utf8",
    ),
  ),
  { exports: money },
);
const pricing = {};
runInNewContext(compile(pricingSource), {
  exports: pricing,
  require: (name) => (name === "../commerce/money" ? money : undefined),
});
const routes = {};
runInNewContext(
  compile(
    await readFile(
      new URL("../../src/lib/catalog/routes.ts", import.meta.url),
      "utf8",
    ),
  ),
  { exports: routes },
);

function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function requestCache(fn) {
  const entries = new Map();
  return (...args) => {
    const key = JSON.stringify(args);
    if (!entries.has(key)) entries.set(key, fn(...args));
    return entries.get(key);
  };
}

function fixtures() {
  return {
    categories: [
      {
        id: "category-1",
        slug: "security-cameras",
        name_he: "מצלמות",
        name_en: "Cameras",
        icon_image_url: "/camera.svg",
      },
    ],
    products: [
      {
        id: "product-1",
        slug: "camera-model",
        category_id: "category-1",
        name_he: "מצלמה",
        name_en: "Camera",
        price: 100,
        status: "active",
        out_of_stock_policy: "inherit",
        tracking_mode: "none",
        image_url: "/legacy.svg",
      },
    ],
    product_variants: [
      {
        id: "variant-1",
        product_id: "product-1",
        stock_qty: 4,
        low_stock_threshold: 1,
        is_default: true,
        price_override: 90,
      },
    ],
    product_images: [
      { id: "image-1", product_id: "product-1", image_url: "/primary.svg" },
    ],
    product_prices: [{ product_id: "product-1", price: 70 }],
    saved_products: [{ product_id: "product-1", created_at: "2026-10-02" }],
    product_promo_badges: [1, 3, 2].map((priority) => ({
      id: `badge-${priority}`,
      product_id: "product-1",
      priority,
      scheduled_from: null,
      scheduled_until: null,
      promo_badge_types: {
        key: `badge-${priority}`,
        label_en: `Badge ${priority}`,
        label_he: `תג ${priority}`,
        is_active: true,
        shape: "tag",
        tone: "new",
      },
    })),
  };
}

function loadStore({
  rows = fixtures(),
  defaultsGate,
  priceGate,
  failedTable,
} = {}) {
  const started = [];
  const queries = [];
  const client = (mode) => ({
    from(table) {
      const query = { table, mode, filters: [] };
      const builder = {
        select(fields) {
          query.fields = fields;
          return builder;
        },
        eq(field, value) {
          query.filters.push([field, value]);
          return builder;
        },
        is(field, value) {
          query.filters.push([field, value]);
          return builder;
        },
        in(field, values) {
          query.filters.push([field, values]);
          return builder;
        },
        order() {
          return builder;
        },
        abortSignal() {
          return builder;
        },
        limit(value) {
          query.limit = value;
          return builder;
        },
        then(resolve, reject) {
          started.push(`${mode}:${table}`);
          queries.push(query);
          return Promise.resolve(
            table === "product_prices" && priceGate
              ? priceGate.promise
              : undefined,
          )
            .then(() => ({
              data: rows[table] ?? [],
              error: table === failedTable ? { code: "unavailable" } : null,
            }))
            .then(resolve, reject);
        },
      };
      return builder;
    },
    rpc(name) {
      return {
        abortSignal: async () => {
          started.push(`${mode}:${name}`);
          if (defaultsGate) await defaultsGate.promise;
          return {
            data: {
              low_stock_threshold: 3,
              out_of_stock_policy: "keep_visible_contact",
            },
            error: null,
          };
        },
      };
    },
  });
  // One harness represents one React server request. No memoized result is
  // reused by another harness (or another authenticated visitor).
  const imports = {
    react: { cache: requestCache },
    zod: { z },
    // Shared public navigation caching is covered by store-data-loading.
    // Keep this harness scoped to one request's live catalog regressions.
    "@/lib/public-presentation-cache": {
      PUBLIC_STORE_NAVIGATION_TAG: "public-store-navigation",
      cachePublicPresentation: (_tag, load) => requestCache(load),
    },
    "@/lib/supabase/public-server": {
      createPublicServerClient: () => client("anonymous"),
    },
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => client("session"),
    },
    "@/lib/catalog/pricing": pricing,
    "@/lib/catalog/routes": routes,
  };
  const exports = {};
  runInNewContext(compile(storeSource), {
    exports,
    require: (name) => {
      assert.ok(imports[name], `Unexpected import ${name}`);
      return imports[name];
    },
    console,
    AbortSignal,
  });
  return { ...exports, started, queries };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("storefront filters hidden and scheduled rail rows for management viewers and honors offset promotion dates", async () => {
  const rows = fixtures();
  const start = new Date(Date.now() - 60_000 + 2 * 3600_000)
    .toISOString()
    .replace("Z", "+02:00");
  const future = new Date(Date.now() + 3600_000).toISOString();
  rows.product_public_promotions = [
    {
      product_id: "product-1",
      is_active: true,
      promotion_type: "final_price",
      value: 77.5,
      compare_at_price: null,
      scheduled_from: start,
      scheduled_until: future,
    },
  ];
  for (const [is_active, scheduled_from, order] of [
    [true, start, 7],
    [true, future, null],
    [false, start, null],
  ]) {
    rows.storefront_rail_items = [
      {
        product_id: "product-1",
        is_active,
        scheduled_from,
        scheduled_until: null,
        sort_order: 7,
      },
    ];
    const catalog = await loadStore({ rows }).getStoreCatalog("en", "ceo");
    assert.equal(catalog.products[0].railSortOrder, order);
    assert.equal(catalog.products[0].priceIls, 77.5);
  }
});

test("role-price failures make authenticated pricing unavailable while public pricing stays usable", async () => {
  const store = loadStore({ failedTable: "product_prices" });
  const worker = await store.getStoreCatalog("en", "worker");
  assert.equal(worker.error, "unavailable");
  assert.equal(worker.products.length, 0);
  const guest = await store.getStoreCatalog("en");
  assert.equal(guest.error, undefined);
  assert.equal(guest.products[0].priceIls, 90);
});

test("catalogue rows and role prices start while inventory defaults are pending", async () => {
  const defaultsGate = deferred();
  const priceGate = deferred();
  const store = loadStore({ defaultsGate, priceGate });
  const result = store.getStoreCatalog("en", "ceo");
  await tick();
  for (const table of [
    "products",
    "product_variants",
    "product_images",
    "categories",
    "product_promo_badges",
    "product_prices",
  ]) {
    assert.ok(
      store.started.includes(`session:${table}`),
      `${table} starts in parallel`,
    );
  }
  defaultsGate.resolve();
  priceGate.resolve();
  const catalog = await result;
  assert.equal(catalog.products[0].priceIls, 90);
  assert.equal(catalog.products[0].rolePrice, 70);
  assert.equal(catalog.products[0].stockState, "in_stock");
  assert.equal(catalog.products[0].outOfStockPolicy, "keep_visible_contact");
  assert.deepEqual(
    Array.from(catalog.products[0].promoBadges, (badge) => badge.id),
    ["badge-3", "badge-2", "badge-1"],
  );
  assert.equal(catalog.products[0].images[0].url, "/primary.svg");
  assert.equal(catalog.products[0].images[1].url, "/legacy.svg");
});

test("metadata and role-aware page share rows without sharing prices or anonymous reads", async () => {
  const rows = fixtures();
  rows.product_variants[0].price_override = null;
  const store = loadStore({ rows });
  const [metadata, page] = await Promise.all([
    store.getStoreCatalog("en"),
    store.getStoreCatalog("he", "ceo"),
  ]);
  assert.equal(
    store.started.filter((entry) => entry === "session:products").length,
    1,
  );
  assert.equal(metadata.products[0].priceIls, 100);
  assert.equal(page.products[0].priceIls, 70);
  assert.equal(page.products[0].name, "מצלמה");
  await store.getStoreCatalog("en", null, true);
  assert.equal(
    store.started.filter((entry) => entry === "anonymous:products").length,
    1,
  );
  const separateRequest = loadStore();
  await separateRequest.getStoreCatalog("en");
  assert.equal(
    separateRequest.started.filter((entry) => entry === "session:products")
      .length,
    1,
  );
});

test("saved-products data starts categories and restricted role prices alongside images", async () => {
  const priceGate = deferred();
  const store = loadStore({ priceGate });
  const pending = store.getSavedProductsWithCanonicalData(
    "en",
    "user-1",
    "ceo",
  );
  await tick();
  assert.ok(store.started.includes("session:categories"));
  assert.ok(store.started.includes("session:product_images"));
  assert.ok(store.started.includes("session:product_prices"));
  const prices = store.queries.find(
    (query) => query.table === "product_prices",
  );
  assert.deepEqual(Array.from(prices.filters[1][1]), ["product-1"]);
  priceGate.resolve();
  const result = await pending;
  assert.equal(result[0].price, 90);
  assert.equal(result[0].imageUrl, "/primary.svg");
  assert.equal(result[0].categoryLabel, "Cameras");
  assert.equal(result[0].category, "cameras");
  assert.equal(result[0].slug, "camera-model");
  assert.ok(
    !store.queries
      .find((query) => query.table === "products")
      .fields.includes("description"),
  );
});

test("hidden out-of-stock products stay hidden after catalogue parallelization", async () => {
  const rows = fixtures();
  rows.product_variants[0].stock_qty = 0;
  rows.products[0].out_of_stock_policy = "hide_from_public";
  const store = loadStore({ rows });
  const catalog = await store.getStoreCatalog("en", "ceo");
  assert.equal(catalog.products.length, 0);
  const saved = await store.getSavedProductsWithCanonicalData(
    "en",
    "user-1",
    "ceo",
  );
  assert.equal(saved.length, 0);
});

test("saved items match the available variant and promotion and omit broken category links", async () => {
  const rows = fixtures();
  rows.product_variants[0].stock_qty = 0;
  rows.product_variants.push({
    ...rows.product_variants[0],
    id: "variant-2",
    is_default: false,
    stock_qty: 2,
    price_override: 135,
  });
  rows.product_public_promotions = [
    {
      product_id: "product-1",
      promotion_type: "percent",
      value: 10,
      compare_at_price: null,
      is_active: true,
      scheduled_from: null,
      scheduled_until: null,
    },
  ];
  const store = loadStore({ rows });
  const saved = await store.getSavedProductsWithCanonicalData(
    "en",
    "user-1",
    "worker",
  );
  const catalog = await store.getStoreCatalog("en", "worker");
  assert.equal(saved[0].price, 121.5);
  assert.equal(saved[0].price, catalog.products[0].priceIls);
  rows.products[0].subcategory_id = "missing-child";
  assert.equal(
    (await store.getSavedProductsWithCanonicalData("en", "user-1", "worker"))
      .length,
    0,
  );
  rows.products[0].subcategory_id = null;
  rows.categories = [];
  assert.equal(
    (await store.getSavedProductsWithCanonicalData("en", "user-1", "worker"))
      .length,
    0,
  );
});

test("catalog separates roots from internal categories and keeps canonical product URLs", async () => {
  const rows = fixtures();
  rows.categories.push({
    id: "child-1",
    parent_id: "category-1",
    slug: "tools",
    name_he: "אביזרי מצלמות",
    name_en: "Camera accessories",
  });
  rows.products[0].subcategory_id = "child-1";
  const store = loadStore({ rows });
  const catalog = await store.getStoreCatalog("en");
  assert.deepEqual(
    Array.from(catalog.categories, ({ id, key }) => ({ id, key })),
    [{ id: "category-1", key: "cameras" }],
  );
  assert.equal(catalog.subcategories.length, 1);
  assert.equal(
    catalog.subcategories[0].key,
    "tools",
    "Internal slugs are not rewritten as legacy external aliases",
  );
  assert.equal(catalog.subcategories[0].parentId, "category-1");
  assert.equal(
    catalog.subcategories[0].href,
    "/store/cameras?subcategory=tools",
  );
  assert.equal(catalog.products[0].category, "cameras");
  assert.equal(catalog.products[0].subcategoryId, "child-1");
  assert.equal(catalog.products[0].subcategorySlug, "tools");
  assert.equal(catalog.products[0].subcategoryLabel, "Camera accessories");
  const hebrew = await store.getStoreCatalog("he");
  assert.equal(hebrew.products[0].subcategoryLabel, "אביזרי מצלמות");
  const projection = store.queries.find(({ table }) => table === "products");
  assert.match(projection.fields, /subcategory_id/);
  assert.match(
    store.queries.find(({ table }) => table === "categories").fields,
    /parent_id/,
  );
});

test("public catalog fails closed for missing roots, mismatched children and unsupported nesting", async () => {
  for (const kind of [
    "missing-root",
    "child-as-root",
    "missing-child",
    "different-parent",
    "nested-child",
  ]) {
    const rows = fixtures();
    rows.categories.push(
      {
        id: "child-1",
        parent_id: "category-1",
        slug: "child",
        name_he: "תת־קטגוריה",
        name_en: "Child",
      },
      {
        id: "other-root",
        parent_id: null,
        slug: "other",
        name_he: "אחר",
        name_en: "Other",
      },
      {
        id: "nested-child",
        parent_id: "child-1",
        slug: "nested",
        name_he: "מקוננת",
        name_en: "Nested",
      },
    );
    if (kind === "missing-root") rows.products[0].category_id = "not-found";
    if (kind === "child-as-root") rows.products[0].category_id = "child-1";
    if (kind === "missing-child") rows.products[0].subcategory_id = "not-found";
    if (kind === "different-parent") {
      rows.products[0].category_id = "other-root";
      rows.products[0].subcategory_id = "child-1";
    }
    if (kind === "nested-child")
      rows.products[0].subcategory_id = "nested-child";
    const catalog = await loadStore({ rows }).getStoreCatalog("en");
    assert.equal(catalog.products.length, 0, kind);
    assert.ok(!catalog.categories.some(({ id }) => id === "child-1"), kind);
    assert.ok(
      !catalog.subcategories.some(({ id }) => id === "nested-child"),
      kind,
    );
  }
});

test("service metadata and page share the same published read within one request", async () => {
  const filters = [];
  let reads = 0;
  const builder = {
    select() {
      return builder;
    },
    eq(field, value) {
      filters.push([field, value]);
      return builder;
    },
    async maybeSingle() {
      reads++;
      return {
        data: { id: "service-1", slug: "cameras", content: {} },
        error: null,
      };
    },
  };
  const exports = {};
  const imports = {
    react: { cache: requestCache },
    "@/lib/supabase/public-server": {
      createPublicServerClient: () => ({ from: () => builder }),
    },
  };
  runInNewContext(compile(servicesSource), {
    exports,
    require: (name) => imports[name],
    console,
  });
  const [metadata, page] = await Promise.all([
    exports.getPublishedServiceBySlug("cameras"),
    exports.getPublishedServiceBySlug("cameras"),
  ]);
  assert.equal(reads, 1);
  assert.equal(metadata, page);
  assert.deepEqual(filters, [
    ["slug", "cameras"],
    ["is_active", true],
  ]);
});

test("saved-product failures remain distinct from an empty account, including missing role pricing", async () => {
  for (const failedTable of [
    "saved_products",
    "products",
    "product_images",
    "product_variants",
    "categories",
    "product_prices",
    "product_public_promotions",
  ]) {
    const store = loadStore({ failedTable });
    assert.equal(
      await store.getSavedProductsWithCanonicalData("he", "user-1", "customer"),
      null,
      failedTable,
    );
  }
  const rows = fixtures();
  rows.saved_products = [];
  const store = loadStore({ rows });
  assert.equal(
    (await store.getSavedProductsWithCanonicalData("en", "user-1", "customer"))
      .length,
    0,
  );
  assert.equal(
    store.queries.find((query) => query.table === "saved_products").limit,
    10,
  );
  assert.equal(
    store.started.length,
    1,
    "empty saves do not trigger canonical reads",
  );
});
