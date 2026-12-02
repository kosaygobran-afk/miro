import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { AsyncLocalStorage } from "node:async_hooks";
import ts from "typescript";

async function loadModule(path, dependencies, globals = {}) {
  const source = await readFile(
    new URL(`../../${path}`, import.meta.url),
    "utf8",
  );
  const exports = {};
  runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      exports,
      process: { env: { NEXT_PUBLIC_SUPABASE_URL: "https://public.test" } },
      structuredClone,
      require(name) {
        if (name === "server-only") return {};
        assert.ok(name in dependencies, `unexpected import: ${name}`);
        return dependencies[name];
      },
      ...globals,
    },
  );
  return exports;
}

function fakeDataCache() {
  const registrations = [];
  const entries = new Map();
  const wrapper = (load, keys, options) => {
    registrations.push({
      keys: [...keys],
      options: { ...options, tags: [...options.tags] },
    });
    const key = keys.join(":");
    return async () => {
      if (entries.has(key)) return entries.get(key);
      const value = await load();
      entries.set(key, value);
      return value;
    };
  };
  return { registrations, wrapper, entries };
}

test("public presentation reuses successful reads across requests with bounded tagged cache", async () => {
  const dataCache = fakeDataCache();
  const loaded = await loadModule("src/lib/public-presentation-cache.ts", {
    react: { cache: (fn) => fn },
    "next/cache": { unstable_cache: dataCache.wrapper },
  });
  let reads = 0;
  const read = loaded.cachePublicPresentation(
    loaded.PUBLIC_ANIMATION_SETTINGS_TAG,
    async () => ({ version: ++reads }),
  );
  assert.equal((await read()).version, 1);
  assert.equal((await read()).version, 1);
  assert.equal(reads, 1);
  assert.deepEqual(dataCache.registrations[0].keys, [
    "public-animation-settings",
    "https://public.test",
  ]);
  assert.equal(dataCache.registrations[0].options.revalidate, 120);
  assert.deepEqual(dataCache.registrations[0].options.tags, [
    "public-animation-settings",
  ]);
});

for (const { path, method, tag, rpc, schema, fallback } of [
  {
    path: "src/lib/storefront-design-server.ts",
    method: "getPublicStorefrontDesign",
    tag: "PUBLIC_STOREFRONT_DESIGN_TAG",
    rpc: "get_public_storefront_design_with_fractional_rail_settings",
    schema: "./storefront-design",
    fallback: "defaultStorefrontDesign",
  },
  {
    path: "src/lib/animation-settings-server.ts",
    method: "getPublicAnimationSettings",
    tag: "PUBLIC_ANIMATION_SETTINGS_TAG",
    rpc: "get_public_animation_settings",
    schema: "./animation-settings",
    fallback: "DEFAULT_ANIMATION_SETTINGS",
  },
]) {
  test(`${method} uses only public RPC, never persists outage or invalid payload fallbacks`, async () => {
    const entries = new Map();
    let reads = 0;
    const valid = { revision: "approved" },
      defaultValue = { revision: "fallback" };
    const schemaModule = {
      [fallback]: defaultValue,
      parseAnimationSettings: (value) => value,
    };
    const parse = (data) => {
      if (data !== valid) throw new Error("invalid public payload");
      return data;
    };
    schemaModule.storefrontDesignSchema = { parse };
    schemaModule.animationSettingsSchema = { parse };
    const loaded = await loadModule(path, {
      "@/lib/supabase/public-server": {
        createPublicServerClient: () => ({
          rpc: async (name) => {
            assert.equal(name, rpc);
            reads++;
            return reads === 1
              ? { error: { code: "outage" } }
              : reads === 2
                ? { data: { invalid: true } }
                : { data: valid };
          },
        }),
      },
      "./public-presentation-cache": {
        [tag]: tag,
        cachePublicPresentation: (key, fn) => async () => {
          if (entries.has(key)) return entries.get(key);
          const result = await fn();
          entries.set(key, result);
          return result;
        },
      },
      [schema]: schemaModule,
    });
    assert.deepEqual(await loaded[method](), defaultValue);
    assert.equal(entries.size, 0);
    assert.deepEqual(await loaded[method](), defaultValue);
    assert.equal(entries.size, 0);
    assert.deepEqual(await loaded[method](), valid);
    assert.deepEqual(await loaded[method](), valid);
    assert.equal(reads, 3);
  });
}

for (const { path, schemaImport, schemaName, bodyKey, tagName } of [
  {
    path: "src/app/api/management/storefront/design/route.ts",
    schemaImport: "@/lib/storefront-design",
    schemaName: "storefrontDesignSchema",
    bodyKey: "design",
    tagName: "PUBLIC_STOREFRONT_DESIGN_TAG",
  },
  {
    path: "src/app/api/management/settings/animation/route.ts",
    schemaImport: "@/lib/animation-settings",
    schemaName: "animationSettingsSchema",
    bodyKey: "settings",
    tagName: "PUBLIC_ANIMATION_SETTINGS_TAG",
  },
]) {
  test(`${bodyKey} save expires public cache only after authorized successful SQL write`, async () => {
    let allowed = false,
      sqlError = null,
      writes = 0;
    const invalidations = [];
    const schema = { safeParse: (data) => ({ success: true, data }) };
    const chain = { strict: () => schema };
    const loaded = await loadModule(path, {
      "next/server": { NextResponse: { json: (body) => body } },
      "next/cache": {
        revalidateTag: (tag, profile) =>
          invalidations.push({ tag, expire: profile.expire }),
        revalidatePath: () => {},
      },
      zod: {
        z: { object: () => chain, string: () => ({ datetime: () => ({}) }) },
      },
      "@/app/api/management/_shared": {
        withManagementAuth: async () =>
          allowed
            ? { ok: true, actor: { role: "ceo" } }
            : { ok: false, response: { status: 403 } },
        errorResponse: (_message, status) => ({ status }),
        mapPostgresError: () => ({ status: 500 }),
      },
      [schemaImport]: { [schemaName]: schema, DEFAULT_RAIL_IDLE_SECONDS: 10 },
      "@/lib/appearance-presets": { appearancePresetSchema: schema },
      "@/lib/supabase/server": {
        createServerSupabaseClient: async () => ({
          rpc: async (name, args) => {
            if (bodyKey === "design") {
              assert.equal(
                name,
                "update_storefront_design_with_fractional_rail_settings",
              );
              assert.equal(args.p_rail_idle_seconds, 1.5);
              assert.equal(args.p_dark_logo_background, "white");
              assert.equal("railIdleSeconds" in args.p_value, false);
            }
            writes++;
            return { data: "revision-2", error: sqlError };
          },
        }),
      },
      "@/lib/public-presentation-cache": { [tagName]: tagName },
    });
    const request = {
      json: async () => ({
        [bodyKey]:
          bodyKey === "design"
            ? { brands: { darkLogoBackground: "white" }, railIdleSeconds: 1.5 }
            : { public: true },
        revision: "revision-1",
      }),
    };
    assert.equal((await loaded.PUT(request)).status, 403);
    assert.equal(writes, 0);
    assert.equal(invalidations.length, 0);
    allowed = true;
    sqlError = { code: "PT409" };
    assert.equal((await loaded.PUT(request)).status, 409);
    assert.equal(invalidations.length, 0);
    sqlError = null;
    await loaded.PUT(request);
    assert.deepEqual(invalidations, [{ tag: tagName, expire: 0 }]);
  });
}

test("contact configuration caches only validated anonymous RPC data and recovers after outage", async () => {
  const { z } = await import("zod");
  const dataCache = fakeDataCache();
  let reads = 0;
  const publicPayload = {
    phone: "+972123456789",
    email: null,
    whatsapp: null,
    address_en: "Approved public address",
    hours_en: "Approved public hours",
    configured_fields: ["phone", "email"],
  };
  const loaded = await loadModule(
    "src/lib/contact-config.ts",
    {
      zod: { z },
      react: { cache: (fn) => fn },
      "@/lib/public-presentation-cache": {
        PUBLIC_CONTACT_CONFIG_TAG: "contact",
        cachePublicPresentation: (tag, fn) =>
          dataCache.wrapper(fn, [tag], { tags: [tag] }),
      },
      "@/lib/supabase/public-server": {
        createPublicServerClient: () => ({
          rpc: async (name) => {
            assert.equal(name, "get_public_contact_config");
            reads++;
            return reads === 1
              ? { error: { code: "outage" } }
              : { data: publicPayload };
          },
        }),
      },
    },
    {
      process: {
        env: {
          NEXT_PUBLIC_CONTACT_PHONE: "+972987654321",
          NEXT_PUBLIC_CONTACT_EMAIL: "deployment@example.test",
          NEXT_PUBLIC_CONTACT_WHATSAPP: "1234567",
        },
      },
      console: { warn: () => {} },
    },
  );
  const fallback = await loaded.getPublicContactConfig();
  assert.equal(fallback.phone, "+972987654321");
  assert.equal(fallback.email, "deployment@example.test");
  assert.equal(dataCache.entries.size, 0);
  const config = await loaded.getPublicContactConfig();
  assert.equal(config.phone, publicPayload.phone);
  assert.equal(config.phoneHref, publicPayload.phone);
  assert.equal(config.email, null, "an intentional clear suppresses fallback");
  assert.equal(config.whatsapp, "1234567", "an unset field uses fallback");
  assert.equal(config.addressEn, publicPayload.address_en);
  assert.equal(config.hoursEn, publicPayload.hours_en);
  await loaded.getPublicContactConfig();
  assert.equal(reads, 2);
});

test("contact refresh failures stay catchable in the installed Next cache and never persist fallbacks", async (t) => {
  // Exercise Next's actual App Router revalidation path, rather than a mock
  // which only covers cache misses and cannot reproduce the reported error.
  globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
  const { unstable_cache } =
    await import("next/dist/server/web/spec-extension/unstable-cache.js");
  const { workAsyncStorage } =
    await import("next/dist/server/app-render/work-async-storage.external.js");
  const { z } = await import("zod");
  const entries = new Map();
  const errors = [];
  const warnings = [];
  let now = 0;
  let reads = 0;
  let reply = async () => ({
    data: { email: "shop@example.test", address_en: "Approved public address" },
  });
  t.mock.method(console, "error", (...args) => errors.push(args));
  const incrementalCache = {
    generateSimpleCacheKey: async (key) => key,
    get: async (key) => {
      const entry = entries.get(key);
      return entry
        ? {
            value: entry.value,
            isStale: now - entry.savedAt > entry.value.revalidate * 1000,
          }
        : null;
    },
    set: async (key, value, { tags }) => {
      assert.deepEqual(Array.from(tags), ["public-contact-config"]);
      entries.set(key, { value, savedAt: now });
    },
  };
  const presentation = await loadModule(
    "src/lib/public-presentation-cache.ts",
    { react: { cache: (fn) => fn }, "next/cache": { unstable_cache } },
    { Date: { now: () => now } },
  );
  const loaded = await loadModule(
    "src/lib/contact-config.ts",
    {
      zod: { z },
      react: { cache: (fn) => fn },
      "@/lib/public-presentation-cache": presentation,
      "@/lib/supabase/public-server": {
        createPublicServerClient: () => ({
          rpc: async (name) => {
            assert.equal(name, "get_public_contact_config");
            reads++;
            return reply();
          },
        }),
      },
    },
    {
      process: { env: { NEXT_PUBLIC_CONTACT_PHONE: "+972987654321" } },
      console: { warn: (...args) => warnings.push(args) },
    },
  );
  const render = async () => {
    const store = { incrementalCache };
    const result = await workAsyncStorage.run(store, () =>
      loaded.getPublicContactConfig(),
    );
    await Promise.all(Object.values(store.pendingRevalidates ?? {}));
    return result;
  };

  assert.equal((await render()).email, "shop@example.test");
  now = 59_999;
  assert.equal((await render()).email, "shop@example.test");
  assert.equal(reads, 1, "successful contact reads are shared across renders");

  for (const fail of [
    async () => ({ error: { code: "SUPABASE_TIMEOUT", details: "private" } }),
    async () => {
      throw new TypeError("fetch failed: private upstream details");
    },
    async () => ({ data: null }),
  ]) {
    now += 60_001;
    reply = fail;
    const size = entries.size;
    const fallback = await render();
    assert.equal(
      errors.length,
      0,
      "Next must not log background refresh errors",
    );
    assert.equal(fallback.phone, "+972987654321");
    assert.equal(fallback.email, null);
    assert.equal(fallback.addressEn, null);
    assert.equal(entries.size, size, "failed refreshes never cache a fallback");

    reply = async () => ({ data: { email: "recovered@example.test" } });
    assert.equal((await render()).email, "recovered@example.test");
    const recoveredReads = reads;
    await render();
    assert.equal(
      reads,
      recoveredReads,
      "recovery is cached in the same window",
    );
  }

  // Simulate an expired tag after an authorized save, within the same minute.
  entries.clear();
  reply = async () => ({ data: { email: "updated@example.test" } });
  assert.equal((await render()).email, "updated@example.test");
  assert.deepEqual(warnings, [
    ["Public contact configuration unavailable."],
    ["Public contact configuration unavailable."],
    ["Public contact configuration unavailable."],
  ]);
});

test("settings saves return canonical merged values and only authorized contact saves expire the public cache", async () => {
  const { z } = await import("zod");
  let allowed = false,
    sqlError = null;
  const writes = [];
  const invalidations = [];
  const contactFallbacks = {
    phone: "+972500000000",
    whatsapp: null,
    email: "legacy@example.test",
  };
  const rows = [
    { key: "public_contact", value: { address_en: "Original street" } },
    {
      key: "inventory_defaults",
      value: {
        low_stock_threshold: 3,
        out_of_stock_policy: "hide_from_public",
      },
    },
  ];
  const loaded = await loadModule(
    "src/app/api/management/settings/route.ts",
    {
      zod: { z },
      "next/server": {
        NextResponse: { json: (body, options) => ({ body, ...options }) },
      },
      "next/cache": {
        revalidateTag: (tag, profile) =>
          invalidations.push({ tag, expire: profile.expire }),
      },
      "@/lib/public-presentation-cache": {
        PUBLIC_CONTACT_CONFIG_TAG: "contact",
      },
      "@/lib/contact-config": {
        getPublicContactEnvironmentFallbacks: () => contactFallbacks,
      },
      "@/app/api/management/_shared": {
        withManagementAuth: async () =>
          allowed
            ? {
                ok: true,
                admin: {
                  from: () => ({
                    select: () => ({
                      in: (column, keys) => {
                        assert.equal(column, "key");
                        assert.deepEqual(
                          [...keys],
                          [
                            "inventory_defaults",
                            "finance",
                            "storefront",
                            "notifications",
                            "public_contact",
                          ],
                        );
                        return {
                          order: async () => ({ data: rows, error: null }),
                        };
                      },
                    }),
                  }),
                },
              }
            : { ok: false, response: { status: 403 } },
        errorResponse: (_message, status) => ({ status }),
        mapPostgresError: () => ({ status: 500 }),
      },
      "@/lib/supabase/server": {
        createServerSupabaseClient: async () => ({
          rpc: async (name, args) => {
            writes.push({ name, ...JSON.parse(JSON.stringify(args)) });
            const row = rows.find(({ key }) => key === args.p_key);
            return {
              error: sqlError,
              data:
                name === "patch_business_setting"
                  ? { ...row.value, ...args.p_patch }
                  : null,
            };
          },
        }),
      },
    },
    { console: { error: () => {} } },
  );
  const request = {
    json: async () => ({
      key: "public_contact",
      value: { phone: null, email: "  NEW@EXAMPLE.TEST " },
    }),
  };
  assert.equal((await loaded.POST(request)).status, 403);
  assert.equal(writes.length, 0);
  allowed = true;
  const management = (await loaded.GET({})).body;
  assert.equal(management.publicContact.phone, null);
  assert.deepEqual(management.publicContactFallbacks, contactFallbacks);
  sqlError = { code: "42501" };
  assert.equal((await loaded.POST(request)).status, 403);
  assert.equal(invalidations.length, 0);
  sqlError = null;
  const result = (await loaded.POST(request)).body;
  assert.equal(result.ok, true);
  assert.deepEqual(JSON.parse(JSON.stringify(result.value)), {
    address_en: "Original street",
    phone: null,
    email: "new@example.test",
  });
  assert.deepEqual(writes.at(-1), {
    name: "patch_business_setting",
    p_key: "public_contact",
    p_patch: { phone: null, email: "new@example.test" },
  });
  assert.deepEqual(result.publicContactFallbacks, contactFallbacks);

  const inventory = (
    await loaded.POST({
      json: async () => ({
        key: "inventory_defaults",
        value: { low_stock_threshold: 0 },
      }),
    })
  ).body;
  assert.equal(inventory.ok, true);
  assert.deepEqual(writes.at(-1), {
    name: "patch_business_setting",
    p_key: "inventory_defaults",
    p_patch: { low_stock_threshold: 0 },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(inventory.value)), {
    low_stock_threshold: 0,
    out_of_stock_policy: "hide_from_public",
  });
  const legacy = (
    await loaded.POST({
      json: async () => ({
        key: "finance",
        value: { currency: "ILS" },
      }),
    })
  ).body;
  assert.equal(legacy.ok, true);
  assert.deepEqual(writes.at(-1), {
    name: "set_business_setting",
    p_key: "finance",
    p_value: { currency: "ILS" },
  });
  assert.deepEqual(invalidations, [{ tag: "contact", expire: 0 }]);
});
