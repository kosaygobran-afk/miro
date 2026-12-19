import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const nodeRequire = createRequire(import.meta.url);
const compiled = new Map();
function load(file, imports = {}, globals = {}) {
  if (!compiled.has(file))
    compiled.set(
      file,
      ts.transpileModule(readFileSync(file, "utf8"), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      }).outputText,
    );
  const exports = {};
  runInNewContext(compiled.get(file), {
    exports,
    Request,
    Response,
    URL,
    Uint8Array,
    TextDecoder,
    Map,
    Set,
    Number,
    console: { error() {}, warn() {} },
    process: { env: { COMMERCE_PUBLIC_CHECKOUT_ENABLED: "true" } },
    require(name) {
      if (name === "server-only") return {};
      if (name === "@/lib/trusted-ingress")
        return { getTrustedClientIp: () => "fixture-ip" };
      if (name in imports) return imports[name];
      if (name.startsWith("@/") || name.startsWith("./"))
        throw new Error(`Unexpected import ${name} in ${file}`);
      return nodeRequire(name);
    },
    ...globals,
  });
  return exports;
}
const json = (body, options) => Response.json(body, options);
const next = { NextResponse: { json } };
const validation = load("src/lib/commerce/validation.ts", {
  "./money": load("src/lib/commerce/money.ts"),
});
const shared = {
  checkManagementRateLimit: async () => "ok",
  getClientIp: () => "fixture-ip",
};
const origin = {
  hasSameOrigin: (request) =>
    request.headers.get("origin") === "https://miro.example",
};
const http = load("src/lib/commerce/http.ts", {
  "next/server": next,
  "@/lib/auth": {},
  "@/lib/permissions": {},
  "@/lib/request-origin": origin,
  "@/lib/supabase/server": {},
  "@/lib/supabase/admin": {},
  "@/app/api/management/_shared": shared,
});
const dto = load("src/lib/commerce/checkout-dto.ts", {
  "./validation": validation,
  "./http": http,
});
const offerSchemas = load("src/lib/catalog/product-options-schema.ts");
const offerPure = load("src/lib/catalog/product-options.ts");
const ids = {
  parent: "10000000-0000-4000-8000-000000000001",
  target: "10000000-0000-4000-8000-000000000002",
  pv: "20000000-0000-4000-8000-000000000001",
  tv: "20000000-0000-4000-8000-000000000002",
  offer: "30000000-0000-4000-8000-000000000001",
  intent: "40000000-0000-4000-8000-000000000001",
};
const rawOffer = {
  id: ids.offer,
  parent_product_id: ids.parent,
  target_product_id: ids.target,
  target_variant_id: ids.tv,
  kind: "complementary",
  label_he: "תוספת",
  label_en: "Selected extra",
  pricing_mode: "percent",
  discount_bps: 1000,
  fixed_price_agorot: null,
  is_active: true,
  sort_order: 0,
  catalog_price_agorot: 999,
  effective_price_agorot: 899,
};
const catalog = [
  {
    id: ids.parent,
    name: "Canonical parent",
    slug: "parent",
    category: "c",
    priceIls: 10.01,
    variants: [{ id: ids.pv, sku: "P", stockQty: 10, isDefault: true }],
    images: [],
  },
  {
    id: ids.target,
    name: "Canonical target",
    slug: "target",
    category: "c",
    priceIls: 700,
    variants: [{ id: ids.tv, sku: "T", stockQty: 10, isDefault: true }],
    images: [],
    private_cost: "PRIVATE",
  },
];
const eligibilityLines = [
  {
    line_id: "parent-line",
    product_id: ids.parent,
    variant_id: ids.pv,
    quantity: 2,
  },
  {
    line_id: "extra-line",
    product_id: ids.target,
    variant_id: ids.tv,
    quantity: 2,
    offer_id: ids.offer,
    parent_line_id: "parent-line",
    offer_revision: 3,
  },
];
const checkoutLines = eligibilityLines.map((line) =>
  Object.fromEntries(
    Object.entries(line).filter(([key]) => key !== "product_id"),
  ),
);
const customer = {
  user: { id: "customer" },
  role: "customer",
  status: "active",
};
function request(path, body, requestOrigin = "https://miro.example") {
  return new Request(`https://miro.example/api/${path}`, {
    method: "POST",
    headers: { origin: requestOrigin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
function storedItem(extra = {}) {
  return {
    line_no: 1,
    product_id: ids.target,
    variant_id: ids.tv,
    quantity: 2,
    unit_price_agorot: 899,
    discount_per_unit_agorot: 0,
    discount_agorot: 0,
    gross_agorot: 1798,
    net_agorot: 1524,
    vat_agorot: 274,
    vat_rate: 18,
    sku_snapshot: "T",
    product_name_he: "תוספת",
    product_name_en: "Extra",
    line_id: "extra-line",
    offer_id: ids.offer,
    parent_line_id: "parent-line",
    offer_revision: 3,
    offer_snapshot: { ...rawOffer, revision: 3 },
    unit_cost_agorot: 123,
    private_provider_reference: "PRIVATE",
    ...extra,
  };
}
const websitePaymentSettings = load(
  "src/lib/commerce/website-payment-settings.ts",
);
const testMerchant = "a".repeat(64);
function readPublication(options = {}) {
  return {
    select: () => ({
      eq: () => ({
        single: async () => ({
          data: {
            revision: 1,
            paused: false,
            merchant_ref: testMerchant,
            requested_methods: ["credit_card"],
            max_card_installments: 1,
            updated_at: null,
            ...options.publication,
          },
          error: null,
        }),
      }),
    }),
  };
}

function paymentPolicy(options = {}) {
  return load(
    "src/lib/commerce/payment-policy.ts",
    {
      "./website-payment-settings": websitePaymentSettings,
      "@/lib/supabase/admin": {
        createAdminClient: () => ({ from: () => readPublication(options) }),
      },
      "./config": {
        loadCommerceRuntime: () => {
          if (options.runtimeMissing) throw new Error("No runtime");
          return {
            provider: options.provider ?? "mock",
            environment: "sandbox",
            merchantRef: testMerchant,
            gateway: {
              capabilities: { hostedCard: "enabled", bit: "enabled" },
              limits: {
                currencies: ["ILS"],
                methods: options.methods ?? ["credit_card"],
                installments: null,
              },
            },
          };
        },
      },
    },
    options.enabled === false ? { process: { env: {} } } : {},
  );
}

function checkoutAuth(options) {
  return {
    readAuthContext: async () => ({
      kind: options.authUnavailable
        ? "unavailable"
        : options.actor
          ? "verified"
          : "anonymous",
      actor: options.actor ?? null,
    }),
  };
}

function checkoutHarness(options = {}) {
  const calls = [],
    cookies = [];
  function client(scope) {
    return {
      from: () => readPublication(options),
      async rpc(name, payload) {
        calls.push({ scope, name, payload });
        if (options.throwRpc) throw new Error("PRIVATE upstream diagnostic");
        return (
          options.rpcResult ?? {
            error: null,
            data: {
              intent: { id: ids.intent },
              items: [storedItem()],
              replayed: false,
              guest_capability: "private-capability",
            },
          }
        );
      },
    };
  }
  const route = load(
    "src/app/api/commerce/checkout/route.ts",
    {
      "@/lib/request-origin": origin,
      "@/lib/supabase/server": {
        createServerSupabaseClient: async () => client("user"),
      },
      "@/lib/supabase/admin": { createAdminClient: () => client("service") },
      "@/lib/auth": checkoutAuth(options),
      "@/app/api/management/_shared": shared,
      "@/lib/commerce/validation": validation,
      "@/lib/commerce/http": http,
      "@/lib/commerce/checkout-service": {
        storeGuestCapability: async (...args) => cookies.push(args),
      },
      "@/lib/commerce/checkout-dto": dto,
      "@/lib/commerce/payment-policy": paymentPolicy(options),
      "@/lib/commerce/config": {
        loadCommerceRuntime: () => ({ merchantRef: testMerchant }),
      },
    },
    options.enabled === false ? { process: { env: {} } } : {},
  );
  return { ...route, calls, cookies };
}
const checkoutBody = (items = checkoutLines) => ({
  locale: "en",
  expected_policy_revision: 1,
  idempotency_key: "optional-offer-checkout-key",
  customer_snapshot: { name: "Fixture customer", email: "test@example.com" },
  items,
});

for (const actor of [null, customer]) {
  const kind = actor ? "customer" : "guest";
  test(`${kind} checkout routes configured identities to protected optional-offer RPC and returns safe snapshots`, async () => {
    const h = checkoutHarness({ actor });
    const response = await h.POST(request("commerce/checkout", checkoutBody()));
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].scope, "service");
    assert.equal(h.calls[0].name, "commerce_create_website_intent");
    assert.equal(h.calls[0].payload.p_actor_id, actor?.user.id ?? null);
    assert.equal(h.calls[0].payload.p_optional_offers, true);
    assert.equal(h.calls[0].payload.p_policy_revision, 1);
    assert.deepEqual(
      JSON.parse(JSON.stringify(h.calls[0].payload.p_payload.items)),
      checkoutLines,
    );
    assert.equal(h.calls[0].payload.p_payload.channel, "website");
    assert.equal("locale" in h.calls[0].payload.p_payload, false);
    assert.equal(JSON.stringify(body).includes("PRIVATE"), false);
    assert.equal("unit_cost_agorot" in body.items[0], false);
    assert.equal("is_active" in body.items[0].offer_snapshot, false);
    assert.equal(body.items[0].offer_snapshot.effective_price_agorot, 899);
    assert.equal(body.next_url, `/en/pay/${ids.intent}`);
    assert.equal(h.cookies.length, actor ? 0 : 1);
    assert.match(response.headers.get("cache-control"), /no-store/);
  });
  test(`${kind} standalone checkout uses the protected writer and strips optional line identity`, async () => {
    const h = checkoutHarness({ actor });
    const response = await h.POST(
      request("commerce/checkout", checkoutBody([checkoutLines[0]])),
    );
    assert.equal(response.status, 200);
    assert.equal(h.calls[0].name, "commerce_create_website_intent");
    assert.equal(h.calls[0].payload.p_optional_offers, false);
    assert.deepEqual(
      JSON.parse(JSON.stringify(h.calls[0].payload.p_payload.items)),
      [{ variant_id: ids.pv, quantity: 2 }],
    );
  });
}

test("checkout rejects a paused or stale publication before calling the intent writer", async () => {
  for (const [publication, status, code] of [
    [{ paused: true }, 503, "online_checkout_unavailable"],
    [{ revision: 2 }, 409, "checkout_review_required"],
  ]) {
    const h = checkoutHarness({ publication });
    const response = await h.POST(request("commerce/checkout", checkoutBody()));
    assert.equal(response.status, status);
    assert.equal((await response.json()).code, code);
    assert.deepEqual(h.calls, []);
  }
});

test("checkout rejects monetary injection and incomplete offer context before every RPC", async () => {
  for (const patch of [
    { unit_price_agorot: 1 },
    { discount_per_unit_agorot: 100 },
    { offer_revision: undefined },
    { parent_line_id: "extra-line" },
    { line_id: undefined },
    { offer_id: undefined },
  ]) {
    const h = checkoutHarness();
    const response = await h.POST(
      request(
        "commerce/checkout",
        checkoutBody([checkoutLines[0], { ...checkoutLines[1], ...patch }]),
      ),
    );
    assert.equal(response.status, 400);
    assert.equal(h.calls.length, 0);
  }
});

test("checkout preserves role, origin and disabled-payment gates", async () => {
  for (const [options, foreign, status] of [
    [{ actor: { ...customer, role: "admin" } }, false, 403],
    [{ actor: { ...customer, role: "worker" } }, false, 403],
    [{ actor: { ...customer, status: "suspended" } }, false, 403],
    [{}, true, 403],
    [{ enabled: false }, false, 503],
    [{ runtimeMissing: true }, false, 503],
    [{ methods: [] }, false, 503],
    [{ methods: ["google_pay"] }, false, 503],
    [{ provider: "payplus" }, false, 503],
  ]) {
    const h = checkoutHarness(options);
    const response = await h.POST(
      request(
        "commerce/checkout",
        checkoutBody(),
        foreign ? "https://foreign.example" : undefined,
      ),
    );
    assert.equal(response.status, status);
    assert.equal(h.calls.length, 0);
  }
});

test("stale or uncertain optional checkout never retries or writes a guest capability", async () => {
  const conflict = checkoutHarness({
    rpcResult: {
      data: null,
      error: { code: "PT409", message: "Offer revision changed" },
    },
  });
  assert.equal(
    (await conflict.POST(request("commerce/checkout", checkoutBody()))).status,
    409,
  );
  assert.equal(conflict.calls.length, 1);
  assert.equal(conflict.cookies.length, 0);
  const uncertain = checkoutHarness({ throwRpc: true });
  const response = await uncertain.POST(
    request("commerce/checkout", checkoutBody()),
  );
  assert.equal(response.status, 503);
  assert.equal(uncertain.calls.length, 1);
  assert.equal(uncertain.cookies.length, 0);
  assert.equal(
    JSON.stringify(await response.json()).includes("PRIVATE"),
    false,
  );
});

function offerHarness(options = {}) {
  const rpcCalls = [];
  const loader = load("src/lib/catalog/product-options-server.ts", {
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => ({
        async rpc(name, args) {
          rpcCalls.push({ name, args });
          if (options.readFailure)
            return { data: null, error: { message: "PRIVATE" } };
          return {
            data: options.projection ?? {
              revision: 3,
              offers: [{ ...rawOffer, ...options.offer }],
            },
            error: null,
          };
        },
      }),
    },
    "./product-options": offerPure,
    "./product-options-schema": offerSchemas,
  });
  const resolver = load("src/lib/catalog/product-options-cart-server.ts", {
    "./product-options-server": loader,
  });
  return { ...loader, ...resolver, rpcCalls };
}

test("public loader uses authoritative exact cents, caller-visible catalog and a minimal DTO", async () => {
  const h = offerHarness();
  const result = await h.getProductOptionalOffers(ids.parent, catalog, "en");
  assert.equal(result.revision, 3);
  assert.equal(result.offers[0].unitPrice, 8.99);
  assert.equal(result.offers[0].regularPrice, 9.99);
  assert.equal(result.offers[0].label, "Selected extra");
  assert.equal(JSON.stringify(result).includes("PRIVATE"), false);
  assert.equal("discount_bps" in result.offers[0], false);
  assert.equal(
    (await h.getProductOptionalOffers(ids.parent, [catalog[0]], "he")).offers
      .length,
    0,
  );
  const unpublished = await offerHarness({
    offer: { catalog_price_agorot: null, effective_price_agorot: null },
  }).getProductOptionalOffers(ids.parent, catalog, "he");
  assert.equal(unpublished.offers[0].unitPrice, null);
});

test("public loader fails closed for missing authoritative prices, foreign parent or malformed projection", async () => {
  for (const options of [
    { readFailure: true },
    { offer: { parent_product_id: ids.target } },
    { offer: { parent_product_id: undefined } },
    { offer: { catalog_price_agorot: undefined } },
    { offer: { effective_price_agorot: undefined } },
    { offer: { effective_price_agorot: -1 } },
  ])
    await assert.rejects(() =>
      offerHarness(options).getProductOptionalOffers(ids.parent, catalog, "he"),
    );
});

function eligibilityHarness(options = {}) {
  const offers = offerHarness(options);
  const quoteChecks = [];
  const products = (options.catalog ?? catalog).map((product) => ({
    id: product.id,
    status: "active",
    sales_channel: "online_checkout",
    price: product.priceIls,
    product_variants: product.variants.map((variant) => ({
      ...variant,
      is_active: true,
      is_default: true,
    })),
  }));
  const route = load("src/app/api/commerce/eligibility/route.ts", {
    "@/lib/supabase/admin": {
      createAdminClient: () => ({
        from: () => ({
          select: () => ({ in: async () => ({ data: products, error: null }) }),
        }),
        async rpc(name, payload) {
          quoteChecks.push({ name, payload });
          return { data: options.quoteable ?? true, error: null };
        },
      }),
    },
    "@/lib/auth": {
      getAuthContext: async () =>
        options.role
          ? {
              ...customer,
              role: options.role,
              status: options.status ?? "active",
            }
          : null,
    },
    "@/lib/commerce/payment-policy": paymentPolicy(options),
    "@/lib/request-origin": origin,
    "@/lib/commerce/validation": validation,
    "@/lib/store-data": {
      getStoreCatalog: async () => ({
        products: options.catalog ?? catalog,
        error: options.catalogError,
      }),
    },
    "@/lib/catalog/product-options-cart-server": offers,
    "@/app/api/management/_shared": shared,
    "@/lib/commerce/http": http,
  });
  return { ...route, offers, quoteChecks };
}

test("eligibility verifies fresh offer projection and forwards complete identity without browser prices", async () => {
  const h = eligibilityHarness();
  const response = await h.POST(
    request("commerce/eligibility", { locale: "en", items: eligibilityLines }),
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.eligible, true);
  assert.deepEqual(body.items, checkoutLines);
  assert.equal(h.offers.rpcCalls.length, 1);
  assert.equal(h.quoteChecks[0].name, "commerce_website_items_quoteable");
  assert.equal(h.quoteChecks[0].payload.p_customer_id, null);
});

test("eligibility accepts a priced variant with no product base and keeps an unpriced variant request-only", async () => {
  const variantOnly = catalog.map((product) => ({
    ...product,
    priceIls: null,
  }));
  for (const quoteable of [true, false]) {
    const h = eligibilityHarness({
      role: "customer",
      catalog: variantOnly,
      quoteable,
    });
    const response = await h.POST(
      request("commerce/eligibility", { items: [eligibilityLines[0]] }),
    );
    assert.equal(response.status, 200);
    assert.equal((await response.json()).eligible, quoteable);
    assert.equal(h.quoteChecks[0].payload.p_customer_id, customer.user.id);
  }
});

test("eligibility refuses stale, orphaned, aggregate-stock or privileged selections", async () => {
  for (const [options, lines] of [
    [{}, [eligibilityLines[0], { ...eligibilityLines[1], offer_revision: 2 }]],
    [{}, [{ ...eligibilityLines[1], parent_line_id: "missing" }]],
    [
      {},
      [
        ...eligibilityLines,
        {
          ...eligibilityLines[1],
          line_id: "standalone",
          quantity: 9,
          offer_id: undefined,
          parent_line_id: undefined,
          offer_revision: undefined,
        },
      ],
    ],
    [{ role: "admin" }, eligibilityLines],
    [{ role: "worker" }, eligibilityLines],
    [{ role: "customer", status: "suspended" }, eligibilityLines],
    [{ enabled: false }, eligibilityLines],
    [{ runtimeMissing: true }, eligibilityLines],
    [{ methods: [] }, eligibilityLines],
    [{ methods: ["apple_pay"] }, eligibilityLines],
  ]) {
    const response = await eligibilityHarness(options).POST(
      request("commerce/eligibility", { items: lines }),
    );
    assert.equal(response.status, 200);
    assert.equal((await response.json()).eligible, false);
  }
});

test("eligibility reports unavailable after fresh catalog or offer read failure", async () => {
  for (const options of [
    { readFailure: true },
    { catalogError: "unavailable" },
  ]) {
    const response = await eligibilityHarness(options).POST(
      request("commerce/eligibility", { items: eligibilityLines }),
    );
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "commerce_unavailable");
  }
});

const cartOffer = {
  id: ids.offer,
  revision: 3,
  kind: "accompanying",
  label: "FORGED LABEL",
  productId: ids.target,
  variantId: ids.tv,
  name: "FORGED NAME",
  sku: "FORGED SKU",
  slug: "target",
  category: "c",
  imageUrl: null,
  unitPrice: 0.01,
};
const enquiryBody = () => ({
  name: "Fixture",
  email: "fixture@example.com",
  phone: "0500000000",
  message: "Fixture request",
  locale: "en",
  source: "checkout_page",
  cart: [
    {
      productId: ids.parent,
      variantId: ids.pv,
      slug: "parent",
      name: "FORGED PARENT",
      unitPrice: 0.01,
      quantity: 2,
      lineId: "parent-line",
      optionalOffers: [cartOffer],
    },
  ],
  shipping: { address: "Fixture street", city: "Fixture city", postalCode: "" },
});
function enquiryHarness(options = {}) {
  const calls = [],
    offers = offerHarness(options);
  const route = load("src/app/api/enquiries/route.ts", {
    "@/lib/enquiry-timing": load("src/lib/enquiry-timing.ts"),
    "@/features/cart/cart-validation": load(
      "src/features/cart/cart-validation.ts",
    ),
    "@/features/cart/cart-items": load("src/features/cart/cart-items.ts"),
    "next/server": next,
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => ({
        async rpc(name, payload) {
          calls.push({ name, payload });
          return {
            data: name === "check_rate_limit" ? true : "request-id",
            error: null,
          };
        },
      }),
    },
    "@/lib/supabase/admin": {
      createAdminClient: () => {
        if (options.adminUnavailable) throw new Error("Missing server key");
        return {
          async rpc(name, payload) {
            calls.push({ name, payload });
            if (name === "check_rate_limit") {
              return { data: true, error: null };
            }
            if (!payload.p_request) {
              return {
                data: options.replay ?? null,
                error: options.replayError ?? null,
              };
            }
            return {
              data: options.emptyWrite ? null : "request-id",
              error: null,
            };
          },
        };
      },
    },
    "@/lib/auth": checkoutAuth(options),
    "@/lib/request-origin": origin,
    "@/lib/store-data": {
      getStoreViewer: async () => ({ role: null }),
      getStoreCatalog: async () => ({ products: catalog, error: null }),
    },
    "@/lib/catalog/pricing": {
      resolvePrice: ({ basePrice }) => ({ effectivePrice: basePrice }),
    },
    "@/lib/catalog/product-options-cart-server": offers,
    "@/lib/commerce/http": http,
  });
  return { ...route, calls };
}

test("enquiries fail closed with a JSON response when the server limiter key is unavailable", async () => {
  const h = enquiryHarness({ adminUnavailable: true });
  const response = await h.POST(request("enquiries", enquiryBody()));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "unavailable");
  assert.deepEqual(h.calls, []);
});

test("quote-only enquiry rebuilds selected product metadata and exact totals from fresh server prices", async () => {
  const h = enquiryHarness();
  const response = await h.POST(request("enquiries", enquiryBody()));
  assert.equal(response.status, 200);
  const write = h.calls.find(
    (entry) => entry.name === "record_checkout_request",
  );
  const checkout = write.payload.p_request.checkout;
  assert.equal(checkout.estimated_subtotal, 38);
  assert.equal(checkout.payment_collected, false);
  assert.equal(checkout.cart.length, 2);
  assert.equal(checkout.cart[0].unitPrice, 10.01);
  assert.equal(checkout.cart[1].unitPrice, 8.99);
  assert.equal(checkout.cart[1].offerKind, "complementary");
  assert.equal(checkout.cart[1].label, "Selected extra");
  assert.equal(checkout.cart[1].parentLineId, "parent-line");
  assert.equal(checkout.cart[1].offerRevision, 3);
  assert.equal(JSON.stringify(write.payload).includes("FORGED"), false);
});

test("large checkout requests fit the body limit and exclude cart display data without losing identities", async () => {
  const { checkoutRequestCart } = load("src/features/cart/cart-items.ts");
  const { checkoutCartItemSchema, cartItemSchema } = load(
    "src/features/cart/cart-validation.ts",
  );
  const body = enquiryBody();
  const fullItem = {
    ...body.cart[0],
    category: "c",
    imageUrl: null,
    optionalOffers: Array.from({ length: 99 }, (_, index) => ({
      ...cartOffer,
      id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      imageUrl: "https://example.com/" + "x".repeat(700),
    })),
  };
  assert.equal(cartItemSchema.safeParse(fullItem).success, true);
  assert.ok(Buffer.byteLength(JSON.stringify(fullItem)) > 65_536);
  const cart = checkoutRequestCart([fullItem]);
  assert.ok(Buffer.byteLength(JSON.stringify({ ...body, cart })) < 65_536);
  assert.equal(checkoutCartItemSchema.parse(cart[0]).optionalOffers.length, 99);
  assert.equal(cartItemSchema.safeParse(cart[0]).success, false);
  assert.equal(JSON.stringify(cart).includes("FORGED"), false);
  assert.equal(JSON.stringify(cart).includes("unitPrice"), false);
  const h = enquiryHarness();
  const response = await h.POST(
    request("enquiries", { ...body, cart: checkoutRequestCart(body.cart) }),
  );
  assert.equal(response.status, 200);
  const write = h.calls.find(({ name }) => name === "record_checkout_request");
  assert.equal(write.payload.p_request.checkout.estimated_subtotal, 38);
});

test("enquiry rejects stale offers, forged target slugs and unknown reads without creating requests", async () => {
  for (const [options, patch, status] of [
    [{}, { revision: 2 }, 409],
    [{}, { slug: "forged-target" }, 409],
    [{ readFailure: true }, {}, 503],
  ]) {
    const h = enquiryHarness(options),
      body = enquiryBody();
    body.cart[0].optionalOffers = [{ ...cartOffer, ...patch }];
    const response = await h.POST(request("enquiries", body));
    assert.equal(response.status, status);
    assert.equal(
      h.calls.some((entry) => entry.name === "record_checkout_request"),
      false,
    );
  }
});

test("checkout enquiries accept pickup without an address and require contact details for either method", async () => {
  const h = enquiryHarness();
  const { shipping, ...fields } = enquiryBody();
  const requested = { ...fields, fulfillment: "pickup", startedAt: Date.now() };
  const submit = (body) =>
    h.POST(
      new Request("https://miro.example/api/enquiries", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "https://miro.example",
        },
        body: JSON.stringify(body),
      }),
    );

  const pickup = await submit(requested);
  assert.equal(pickup.status, 200);
  const checkout = h.calls.find(
    ({ name }) => name === "record_checkout_request",
  ).payload.p_request.checkout;
  assert.equal(checkout.fulfillment, "pickup");
  assert.equal(checkout.shipping, undefined);
  assert.equal((await submit({ ...requested, shipping })).status, 400);
  assert.equal(
    (await submit({ ...requested, fulfillment: "delivery" })).status,
    400,
  );
  assert.equal((await submit({ ...requested, phone: "" })).status, 400);
  assert.equal(
    h.calls.filter(({ name }) => name === "record_checkout_request").length,
    1,
  );
});

test("an identical checkout retry reads the existing reference before catalog validation", async () => {
  const h = enquiryHarness({ replay: "request-id", readFailure: true });
  const response = await h.POST(
    request("enquiries", {
      ...enquiryBody(),
      submissionId: "40000000-0000-4000-8000-000000000010",
    }),
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).requestId, "request-id");
  const [call] = h.calls.filter(
    ({ name }) => name === "record_checkout_request",
  );
  assert.equal(call.payload.p_customer_id, null);
  assert.match(call.payload.p_payload_hash, /^[a-f0-9]{64}$/);
  assert.equal(call.payload.p_request, undefined);
  assert.equal(
    h.calls.filter(({ name }) => name === "record_checkout_request").length,
    1,
  );
});

test("checkout fails closed when an authenticated session cannot be verified or a write returns no reference", async () => {
  const brokenSession = enquiryHarness();
  const base = request("enquiries", enquiryBody());
  const headers = new Headers(base.headers);
  headers.set("cookie", "sb-fixture-auth-token=fixture");
  const response = await brokenSession.POST(new Request(base, { headers }));
  assert.equal(response.status, 503);
  assert.equal(
    brokenSession.calls.some(({ name }) => name === "record_checkout_request"),
    false,
  );

  const emptyWrite = enquiryHarness({ emptyWrite: true });
  const missingReference = await emptyWrite.POST(
    request("enquiries", enquiryBody()),
  );
  assert.equal(missingReference.status, 503);
});

test("explicit guest checkout works with stale cookies and never treats an Auth outage as a sign-out", async () => {
  for (const authUnavailable of [false, true]) {
    const h = enquiryHarness({ authUnavailable });
    const body = request("enquiries", {
      ...enquiryBody(),
      expectedOwner: null,
    });
    body.headers.set("cookie", "sb-obsolete-auth-token.0=fixture");
    const response = await h.POST(body);
    assert.equal(response.status, authUnavailable ? 503 : 200);
    const writes = h.calls.filter(
      ({ name }) => name === "record_checkout_request",
    );
    assert.equal(writes.length, authUnavailable ? 0 : 1);
    if (!authUnavailable) assert.equal(writes[0].payload.p_customer_id, null);

    const online = checkoutHarness({ authUnavailable });
    const result = await online.POST(
      request("commerce/checkout", { ...checkoutBody(), expected_owner: null }),
    );
    assert.equal(result.status, authUnavailable ? 503 : 200);
    assert.equal(online.calls.length, authUnavailable ? 0 : 1);
    if (!authUnavailable) {
      assert.equal(online.calls[0].payload.p_actor_id, null);
      assert.equal(
        "expected_owner" in online.calls[0].payload.p_payload,
        false,
      );
    }
  }
});

test("changed accounts require cart review before checkout writes or replay", async () => {
  for (const [expectedOwner, actor] of [
    [null, customer],
    [ids.intent, null],
    [ids.intent, customer],
  ]) {
    const h = enquiryHarness({ actor, replay: "unrelated" });
    const body = request("enquiries", {
      ...enquiryBody(),
      expectedOwner,
      submissionId: ids.offer,
    });
    if (actor) body.headers.set("cookie", "sb-fixture-auth-token=fixture");
    const response = await h.POST(body);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, "checkout_account_changed");
    assert.equal(
      h.calls.some(({ name }) => name === "record_checkout_request"),
      false,
    );

    const online = checkoutHarness({ actor });
    const result = await online.POST(
      request("commerce/checkout", {
        ...checkoutBody(),
        expected_owner: expectedOwner,
      }),
    );
    assert.equal(result.status, 409);
    assert.equal((await result.json()).code, "checkout_account_changed");
    assert.deepEqual(online.calls, []);
  }
});

test("a signed-in worker checkout is attached to the worker's own account", async () => {
  const workerId = "40000000-0000-4000-8000-000000000020";
  const h = enquiryHarness({
    actor: { user: { id: workerId }, role: "worker", status: "active" },
  });
  const base = request("enquiries", {
    ...enquiryBody(),
    expectedOwner: workerId,
    submissionId: "40000000-0000-4000-8000-000000000021",
  });
  const headers = new Headers(base.headers);
  headers.set("cookie", "sb-fixture-auth-token=fixture");
  const response = await h.POST(new Request(base, { headers }));
  assert.equal(response.status, 200);
  const writes = h.calls.filter(
    (entry) => entry.name === "record_checkout_request",
  );
  assert.equal(writes.length, 2);
  for (const call of writes) assert.equal(call.payload.p_customer_id, workerId);
  assert.equal(
    writes[0].payload.p_payload_hash,
    writes[1].payload.p_payload_hash,
  );
});

test("worker online payment is unavailable even without optional offers", async () => {
  const response = await eligibilityHarness({ role: "worker" }).POST(
    request("commerce/eligibility", { items: [eligibilityLines[0]] }),
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).eligible, false);
});

test("contact intake keeps the time trap and accepts elapsed time despite client clock skew", async () => {
  const h = enquiryHarness();
  const contact = {
    source: "contact_page",
    locale: "en",
    name: "Test",
    email: "qa@example.test",
    message: "Send a quote",
    startedAt: Date.now() + 3600000,
  };
  for (const fields of [
    {},
    { elapsedMs: 1999 },
    { elapsedMs: 2100, company: "trap" },
  ]) {
    const result = await h.POST(
      request("enquiries", { ...contact, ...fields }),
    );
    assert.deepEqual(await result.json(), { ok: true });
  }
  const result = await h.POST(
    request("enquiries", { ...contact, elapsedMs: 2000 }),
  );
  assert.deepEqual(await result.json(), { ok: true, requestId: "request-id" });
  assert.equal(
    h.calls.filter(({ name }) => name === "create_service_request").length,
    1,
  );
});
