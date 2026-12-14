import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
async function load(path, imports = {}, globals = {}) {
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
      URL,
      AbortSignal,
      Buffer,
      process,
      ...globals,
      require: (name) =>
        name === "server-only" ? {} : (imports[name] ?? require(name)),
    },
  );
  return exports;
}

const diagnostics = [
  [404, false, "missing"],
  [410, false, "missing"],
  [403, false, "access_denied"],
  [200, false, "invalid_image"],
  [503, false, "upstream_error"],
  [200, true, "ok"],
  [null, false, "unreachable"],
];

test("image health separates denied, missing, invalid, reachable and inconclusive sources", async () => {
  let probeResult;
  let requests = 0;
  const { checkProductImage } = await load(
    "src/lib/catalog/product-image-health.ts",
    {
      "./product-image-source": {
        isAllowedProductImageSource: (source) =>
          source === "https://asset.example/image.png",
      },
      "../remote-product-image": {
        probePublicProductImage: async () => {
          requests++;
          return probeResult;
        },
      },
    },
  );
  for (const [status, image, outcome] of diagnostics) {
    probeResult = status === null ? null : { status, image };
    const checked = await checkProductImage("https://asset.example/image.png");
    assert.equal(checked.outcome, outcome);
    assert.equal(checked.http_status, status);
  }
  assert.equal(
    (await checkProductImage("https://foreign.example/image.png")).outcome,
    "source_not_allowed",
  );
  assert.equal(requests, diagnostics.length);
  probeResult = { status: 403, image: false };
  assert.equal(
    (
      await checkProductImage(
        "https://img.fruugo.com/product/4/88/1764580884_max.jpg",
      )
    ).outcome,
    "access_denied",
  );
});

const next = {
  NextResponse: { json: (body, options) => Response.json(body, options) },
};

test("only the CEO route can list findings, run a scan, or clear a reviewed legacy reference", async () => {
  const { can } = await load("src/lib/permissions.ts");
  let role = "admin";
  let scans = 0;
  const reads = [];
  const writes = [];
  const admin = {
    rpc: async (name, data) => {
      reads.push([name, data.p_offset]);
      return { data: { issue_count: 1 } };
    },
  };
  const { GET, POST, DELETE } = await load(
    "src/app/api/management/catalog-image-health/route.ts",
    {
      "next/server": next,
      "next/cache": { revalidatePath() {} },
      "@/lib/supabase/server": {
        createServerSupabaseClient: async () => ({
          rpc: async (name, args) => {
            writes.push([name, args.p_source_key]);
            return {
              error: args.p_source_key.startsWith("b")
                ? { code: "PT409" }
                : null,
            };
          },
        }),
      },
      "@/app/api/management/_shared": {
        withManagementAuth: async (_, capability) =>
          can(role, capability)
            ? { ok: true, actor: { user: { id: "synthetic-ceo" } }, admin }
            : { ok: false, response: new Response(null, { status: 403 }) },
        checkManagementRateLimit: async () => "ok",
        getClientIp: () => "loopback",
      },
      "@/lib/catalog/catalog-image-scan": {
        scanCatalogImageBatch: async (_, recheck) => {
          assert.equal(recheck, true);
          return ++scans;
        },
      },
    },
  );
  const url = "https://local.invalid/api/management/catalog-image-health";
  const remove = (key) =>
    DELETE(
      new Request(
        `${url}?product_id=bd900000-0000-4000-8000-000000000002&source_key=${key}`,
        { method: "DELETE" },
      ),
    );
  for (const denied of ["admin", "customer", "worker"]) {
    role = denied;
    assert.equal((await GET(new Request(url))).status, 403);
    assert.equal(
      (await POST(new Request(url, { method: "POST" }))).status,
      403,
    );
    assert.equal((await remove("a".repeat(64))).status, 403);
  }
  assert.equal(scans, 0);
  assert.equal(reads.length, 0);
  assert.equal(writes.length, 0);
  role = "ceo";
  const read = await GET(new Request(`${url}?offset=20`));
  assert.equal(read.headers.get("Cache-Control"), "private, no-store");
  assert.equal(scans, 0);
  const scan = await POST(new Request(`${url}?recheck=1`, { method: "POST" }));
  assert.equal(scan.status, 200);
  assert.equal((await scan.json()).checked, 1);
  assert.deepEqual(reads, [
    ["catalog_image_health_report", 20],
    ["catalog_image_health_report", 0],
  ]);
  assert.equal((await remove("invalid")).status, 400);
  assert.equal((await remove("b".repeat(64))).status, 409);
  assert.equal((await remove("a".repeat(64))).status, 200);
  assert.deepEqual(writes, [
    ["catalog_clear_checked_legacy_image", "b".repeat(64)],
    ["catalog_clear_checked_legacy_image", "a".repeat(64)],
  ]);
});

test("scheduled scanning requires the dedicated Vercel bearer and returns counts only", async () => {
  const password = "synthetic-cron-credential-for-unit-tests";
  let batches = 0;
  const { GET } = await load(
    "src/app/api/catalog-image-checks/route.ts",
    {
      "next/server": next,
      "@/lib/catalog/catalog-image-scan": {
        scanCatalogImageBatch: async () => (++batches === 1 ? 12 : 0),
      },
      "@/lib/supabase/admin": { createAdminClient: () => ({}) },
    },
    { process: { env: { CRON_SECRET: password } } },
  );
  const url = "https://local.invalid/api/catalog-image-checks";
  assert.equal((await GET(new Request(url))).status, 401);
  assert.equal(
    (
      await GET(
        new Request(url, {
          headers: {
            authorization: `Bearer ${password.replace("synthetic", "incorrect")}`,
          },
        }),
      )
    ).status,
    401,
  );
  assert.equal(batches, 0);
  const accepted = await GET(
    new Request(url, { headers: { authorization: `Bearer ${password}` } }),
  );
  assert.deepEqual(await accepted.json(), { checked: 12 });
  assert.equal(batches, 2);
});
