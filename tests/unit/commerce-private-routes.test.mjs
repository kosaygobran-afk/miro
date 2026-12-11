import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const nodeRequire = createRequire(import.meta.url);
const expenseId = "ee790000-0000-4000-8000-000000000001";
const attachmentId = "ee790000-0000-4000-8000-000000000002";
const otherId = "ee790000-0000-4000-8000-000000000003";
const mediaKey = `fixture/expenses/${expenseId}/receipt.pdf`;
const signedURL = "https://storage.example.invalid/synthetic-signed-download";
const origin = "https://miro.example.invalid";

async function compile(path) {
  const source = await readFile(
    new URL(`../../src/${path}.ts`, import.meta.url),
    "utf8",
  );
  return ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
}

function load(source, imports = {}) {
  const exports = {};
  runInNewContext(source, {
    exports,
    URL,
    Response,
    Buffer,
    require(name) {
      if (name === "server-only") return {};
      return imports[name] ?? nodeRequire(name);
    },
  });
  return exports;
}

const [
  httpSource,
  attachmentSource,
  previewSource,
  originSource,
  permissionsSource,
  previewHeaders,
] = await Promise.all([
  compile("lib/commerce/http"),
  compile("app/api/management/commerce/expenses/[id]/attachments/route"),
  compile("app/api/management/commerce/documents/[id]/preview/route"),
  compile("lib/request-origin"),
  compile("lib/permissions"),
  compile("lib/commerce/documents/preview-response"),
]);

function harness(role, status = "active", rate = "ok") {
  const signed = [];
  const previews = [];
  const filters = [];
  const admin = {
    from(table) {
      assert.equal(table, "commerce_expense_attachments");
      const query = {
        select: () => query,
        eq(column, value) {
          filters.push([column, value]);
          return query;
        },
        async maybeSingle() {
          const selection = Object.fromEntries(filters);
          return {
            data:
              selection.expense_id === expenseId &&
              selection.id === attachmentId
                ? {
                    storage_key: mediaKey,
                    original_name: "Synthetic receipt.pdf",
                  }
                : null,
            error: null,
          };
        },
      };
      return query;
    },
    storage: {
      from(bucket) {
        assert.equal(bucket, "commerce-private");
        return {
          async createSignedUrl(key, seconds, options) {
            signed.push([key, seconds, options.download]);
            return { data: { signedUrl: signedURL }, error: null };
          },
        };
      },
    },
  };
  const adminImport = { createAdminClient: () => admin };
  const http = load(httpSource, {
    "next/server": { NextResponse: { json: Response.json } },
    "@/lib/supabase/admin": adminImport,
    "@/lib/supabase/server": { createServerSupabaseClient: async () => ({}) },
    "@/lib/auth": {
      getAuthContext: async () =>
        role ? { role, status, user: { id: otherId } } : null,
    },
    "@/lib/permissions": load(permissionsSource),
    "@/lib/request-origin": load(originSource),
    "@/app/api/management/_shared": {
      checkManagementRateLimit: async () => rate,
      getClientIp: () => "unknown",
    },
  });
  const attachments = load(attachmentSource, {
    "@/lib/supabase/admin": adminImport,
    "@/lib/commerce/http": http,
    "@/lib/commerce/attachments": {
      COMMERCE_PRIVATE_BUCKET: "commerce-private",
    },
  });
  const documents = load(previewSource, {
    "@/lib/commerce/http": http,
    "@/lib/commerce/documents/preview-response": load(previewHeaders),
    "@/lib/commerce/document-service": {
      async renderStoredDraftHtml(id, layout) {
        previews.push([id, layout]);
        return "<p>Fictional draft preview</p>";
      },
    },
  });
  return { attachments, documents, filters, previews, signed };
}

function download(
  route,
  expense = expenseId,
  attachment = attachmentId,
  headers = {},
) {
  return route.GET(
    new Request(
      `${origin}/api/management/commerce/expenses/${expense}/attachments?attachment_id=${attachment}`,
      { headers },
    ),
    { params: Promise.resolve({ id: expense }) },
  );
}

function preview(route, headers = {}) {
  return route.GET(
    new Request(
      `${origin}/api/management/commerce/documents/${expenseId}/preview?layout=a4&format=html`,
      { headers },
    ),
    { params: Promise.resolve({ id: expenseId }) },
  );
}

test("private routes reject guest, customer, worker and suspended management before protected reads", async () => {
  for (const [role, status, expected] of [
    [null, "active", 401],
    ["customer", "active", 403],
    ["worker", "active", 403],
    ["admin", "suspended", 401],
    ["ceo", "blocked", 401],
  ]) {
    const fixture = harness(role, status);
    assert.equal((await download(fixture.attachments)).status, expected);
    assert.equal((await preview(fixture.documents)).status, expected);
    assert.deepEqual(fixture.filters, []);
    assert.deepEqual(fixture.signed, []);
    assert.deepEqual(fixture.previews, []);
  }
});

test("authorized staff can sign the matching attachment for 60 seconds and view a private draft", async () => {
  for (const role of ["admin", "ceo"]) {
    const fixture = harness(role);
    const response = await download(fixture.attachments);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.deepEqual(await response.json(), { url: signedURL, expires_in: 60 });
    assert.deepEqual(fixture.filters, [
      ["expense_id", expenseId],
      ["id", attachmentId],
    ]);
    assert.deepEqual(fixture.signed, [[mediaKey, 60, "Synthetic receipt.pdf"]]);
    const draft = await preview(fixture.documents);
    assert.equal(draft.status, 200);
    assert.equal(draft.headers.get("Cache-Control"), "private, no-store");
    assert.equal(draft.headers.get("Referrer-Policy"), "no-referrer");
    assert.match(
      draft.headers.get("Content-Security-Policy"),
      /frame-ancestors 'none'/,
    );
    assert.deepEqual(fixture.previews, [[expenseId, "a4"]]);
  }
});

test("attachment signing rejects mismatched IDs, cross-site access and exhausted budgets", async () => {
  const fixture = harness("admin");
  assert.equal((await download(fixture.attachments, otherId)).status, 404);
  const crossSite = { "Sec-Fetch-Site": "cross-site" };
  assert.equal(
    (await download(fixture.attachments, expenseId, attachmentId, crossSite))
      .status,
    403,
  );
  assert.equal((await preview(fixture.documents, crossSite)).status, 403);
  assert.deepEqual(fixture.signed, []);
  assert.deepEqual(fixture.previews, []);

  const limited = harness("admin", "active", "limited");
  const response = await download(limited.attachments);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "60");
  assert.deepEqual(limited.filters, []);
});
