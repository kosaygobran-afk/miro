import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const env = process.env;
const size = Number(env.MIRO_BENCHMARK_CATALOG_SIZE);
assert.ok([100, 1000, 10000].includes(size));
const workerId = "00000000-0000-4000-8000-000000009121";
const root = "perf-root-1";

const sources = new Map();
for (const file of [
  "store-data",
  "catalog/pricing",
  "catalog/routes",
  "catalog/product-search",
  "catalog/product-search-server",
]) {
  const src = await readFile(
    new URL(`../src/lib/${file}.ts`, import.meta.url),
    "utf8",
  );
  sources.set(
    file,
    ts.transpileModule(src, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
  );
}

function load(file, imports = {}) {
  const exports = {};
  runInNewContext(sources.get(file), {
    exports,
    AbortSignal,
    console,
    require(name) {
      if (name === "server-only") return {};
      if (name === "zod") return { z };
      assert.ok(
        Object.hasOwn(imports, name),
        `Unexpected import ${name} in ${file}`,
      );
      return imports[name];
    },
  });
  return exports;
}

const pricing = load("catalog/pricing");
const routes = load("catalog/routes");
const searchSettings = load("catalog/product-search");

function fixtureJwt(role) {
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  ).toString("base64url");
  const claims = Buffer.from(
    JSON.stringify({
      role: role ? "authenticated" : "anon",
      sub: role ? workerId : undefined,
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString("base64url");
  const content = `${header}.${claims}`;
  const signature = createHmac("sha256", env.MIRO_BENCHMARK_JWT_SECRET)
    .update(content)
    .digest("base64url");
  return `${content}.${signature}`;
}

function fixtureClient(origin, role) {
  const base = new URL(origin);
  assert.ok(
    base.protocol === "http:" && base.hostname === "127.0.0.1" && base.port,
  );
  const requests = [];
  const client = createClient(base.origin, fixtureJwt(role), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const target = new URL(input);
        assert.equal(target.origin, base.origin);
        assert.ok(target.pathname.startsWith("/rest/v1/"));
        target.pathname = target.pathname.slice("/rest/v1".length);
        const response = await fetch(target, init);
        requests.push({
          url: target,
          init,
          status: response.status,
          contentRange: response.headers.get("content-range"),
        });
        return response;
      },
    },
  });
  const store = load("store-data", {
    react: { cache: (fn) => fn },
    "@/lib/supabase/public-server": { createPublicServerClient: () => client },
    "@/lib/supabase/server": { createServerSupabaseClient: async () => client },
    "@/lib/public-presentation-cache": {
      cachePublicPresentation: (_tag, fn) => fn,
    },
    "@/lib/catalog/pricing": pricing,
    "@/lib/catalog/routes": routes,
  });
  const search = load("catalog/product-search-server", {
    "@/lib/i18n": { locales: ["he", "en"] },
    "@/lib/store-data": store,
    "./routes": routes,
    "./product-search": searchSettings,
  });
  return { client, store, search, requests };
}

function summarize(plan) {
  const scans = new Map();
  function visit(node) {
    if (node["Relation Name"] || node["Index Name"]) {
      const identity = [
        node["Node Type"],
        node["Relation Name"],
        node["Index Name"],
      ]
        .filter(Boolean)
        .join(" ");
      scans.set(
        identity,
        Math.max(scans.get(identity) ?? 0, node["Actual Loops"]),
      );
    }
    node.Plans?.forEach(visit);
  }
  visit(plan.Plan);
  return {
    planningMs: plan["Planning Time"],
    executionMs: plan["Execution Time"],
    hits: plan.Plan["Shared Hit Blocks"],
    reads: plan.Plan["Shared Read Blocks"],
    scans: Object.fromEntries(scans),
  };
}

async function explain(request) {
  const headers = new Headers(request.init.headers);
  headers.set(
    "accept",
    "application/vnd.pgrst.plan+json; options=analyze|buffers",
  );
  const response = await fetch(request.url, {
    ...request.init,
    headers,
    signal: AbortSignal.timeout(60_000),
  });
  assert.equal(response.status, 200, await response.clone().text());
  const [plan] = await response.json();
  return {
    query: request.url.pathname + request.url.search,
    summary: summarize(plan),
    plan,
  };
}

async function timeReads(context, load, label) {
  const elapsed = [];
  let result;
  let requests;
  for (let iteration = 0; iteration < 4; iteration++) {
    context.requests.length = 0;
    const start = performance.now();
    result = await load();
    elapsed.push(performance.now() - start);
    if (result.error) {
      throw new Error(
        `${label} became unavailable after ${Math.round(elapsed.at(-1))} ms (${context.requests.length} responses, attempt ${iteration + 1})`,
      );
    }
    if (iteration === 0) requests = [...context.requests];
  }
  const warm = elapsed.slice(1).sort((a, b) => a - b);
  return {
    result,
    requests,
    wallMs: { first: elapsed[0], warmMedian: warm[1] },
  };
}

function productCounts(catalog) {
  assert.equal(catalog.error, undefined);
  const products = catalog.products;
  return {
    products: products.length,
    variants: products.reduce((sum, row) => sum + row.variants.length, 0),
    photos: products.reduce((sum, row) => sum + row.images.length, 0),
    rootProducts: products.filter((row) => row.category === root).length,
    withBothVariants: products.filter((row) => row.variants.length === 2)
      .length,
    stockShownAsZero: products.filter((row) => row.stockQty === 0).length,
    withoutPhoto: products.filter((row) => !row.images.length).length,
    withRolePrice: products.filter((row) => row.rolePrice !== undefined).length,
  };
}

const results = { size, browse: {}, search: {}, categoryDiagnostics: {} };
for (const [profile, origin] of [
  ["capped", env.MIRO_BENCHMARK_CAPPED_ORIGIN],
  ["uncapped", env.MIRO_BENCHMARK_UNCAPPED_ORIGIN],
]) {
  for (const role of [null, "worker"]) {
    const context = fixtureClient(origin, role);
    const label = `${profile}/${role ?? "anon"}`;
    const { result, requests, wallMs } = await timeReads(
      context,
      () => context.store.getStoreCatalog(role ? "he" : "en", role, !role),
      label,
    );
    const counts = productCounts(result);
    assert.deepEqual(
      counts,
      {
        products: size,
        variants: size * 2,
        photos: size * 1.5,
        rootProducts: Math.ceil(size / 12),
        withBothVariants: size,
        stockShownAsZero: 0,
        withoutPhoto: 0,
        withRolePrice: role ? size / 5 : 0,
      },
      `${label} must retain the complete catalog`,
    );
    const measured = new Map();
    for (const request of requests) {
      const table = request.url.pathname.slice(1);
      if (
        request.status >= 200 &&
        request.status < 300 &&
        [
          "products",
          "product_variants",
          "product_images",
          "product_prices",
        ].includes(table)
      ) {
        const page = request.url.searchParams.get("offset") ?? "0";
        // Keep the first page and one later page for each measured projection.
        const key = page === "0" ? table : `${table}:later`;
        if (!measured.has(key)) measured.set(key, request);
      }
    }
    results.browse[label] = {
      counts,
      wallMs,
      requestCount: requests.length,
      projections: Object.fromEntries(
        await Promise.all(
          [...measured.entries()].map(async ([key, query]) => [
            key,
            { contentRange: query.contentRange, ...(await explain(query)) },
          ]),
        ),
      ),
    };
  }
}

const searchClient = fixtureClient(env.MIRO_BENCHMARK_CAPPED_ORIGIN, null);
for (const [key, term, locale, expected] of [
  ["exactSku", `CATALOG-PRF-${size}-1`, "en", 1],
  ["hebrewBroad", "מצלמת בדיקה", "he", 5],
  ["noMatch", "fixture-missing-product", "en", 0],
]) {
  const { result, requests, wallMs } = await timeReads(searchClient, () =>
    searchClient.search.searchCatalogProducts(
      searchClient.client,
      { q: term, locale, page: 1 },
      AbortSignal.timeout(6000),
    ),
  );
  assert.equal(result.results.length, expected);
  const products = requests.filter(({ url }) => url.pathname === "/products");
  results.search[key] = {
    returned: result.results.length,
    hasMore: result.hasMore,
    wallMs,
    plans: await Promise.all(products.map(explain)),
  };
}

// Probe the indexed SQL shape separately. Category pages currently filter the
// full storefront projection in the application.
const rootId = createHash("md5").update(root).digest("hex");
const childId = createHash("md5").update("perf-child-1-1").digest("hex");
for (const [label, column, id, includeActive] of [
  ["root", "category_id", rootId, false],
  ["rootActive", "category_id", rootId, true],
  ["child", "subcategory_id", childId, true],
]) {
  searchClient.requests.length = 0;
  let query = searchClient.client
    .from("products")
    .select("id,slug,category_id,subcategory_id")
    .eq("status", "active")
    .eq(column, id);
  if (includeActive) query = query.eq("is_active", true);
  const { data, error } = await query
    .order("sort_order")
    .abortSignal(AbortSignal.timeout(6000));
  assert.equal(error, null);
  results.categoryDiagnostics[label] = {
    rows: data.length,
    ...(await explain(searchClient.requests[0])),
  };
}

const filename = path.join(env.MIRO_BENCHMARK_OUTPUT_DIR, `${size}.json`);
await writeFile(filename, JSON.stringify(results, null, 2));
console.log(
  JSON.stringify({
    size,
    browse: Object.fromEntries(
      Object.entries(results.browse).map(([name, { counts, wallMs }]) => [
        name,
        { counts, wallMs },
      ]),
    ),
    search: Object.fromEntries(
      Object.entries(results.search).map(([name, { returned, wallMs }]) => [
        name,
        { returned, wallMs },
      ]),
    ),
    plans: filename,
  }),
);
