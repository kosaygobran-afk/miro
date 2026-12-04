import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const nodeRequire = createRequire(import.meta.url);

async function loadRoute(state) {
  const source = await readFile(
    new URL(
      "../../src/app/api/management/commerce/outbox/route.ts",
      import.meta.url,
    ),
    "utf8",
  );
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {};
  const imports = {
    "next/server": {
      NextResponse: {
        json: (body, options = {}) => ({
          status: options.status ?? 200,
          body,
        }),
      },
    },
    "@/app/api/management/_shared": {
      withManagementAuth: async () => state.auth,
      checkManagementRateLimit: async () => state.rateLimit ?? "ok",
      getClientIp: () => "192.0.2.1",
      tooManyRequests: () => ({ status: 429, body: { error: "rate_limited" } }),
      errorResponse: (message, status = 503) => ({
        status,
        body: { error: message },
      }),
    },
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => state.client,
    },
  };
  runInNewContext(compiled, {
    exports,
    console: { error() {} },
    Request,
    require: (name) => imports[name] ?? nodeRequire(name),
  });
  return exports;
}

function request(body) {
  return new Request("https://miro.example/api/management/commerce/outbox", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const authorized = {
  ok: true,
  actor: { user: { id: "00000000-0000-4000-8000-000000000001" } },
  admin: {},
};
const payload = {
  outbox_id: "00000000-0000-4000-8000-000000000010",
  reason: "Reviewed synthetic failure",
};

test("outbox requeue rejects unauthorized callers before the RPC", async () => {
  const calls = [];
  const route = await loadRoute({
    auth: {
      ok: false,
      response: { status: 403, body: { error: "Forbidden" } },
    },
    client: { rpc: async (...args) => calls.push(args) },
  });
  const response = await route.POST(request(payload));
  assert.equal(response.status, 403);
  assert.equal(calls.length, 0);
});

test("outbox requeue validates the closed payload", async () => {
  const calls = [];
  const route = await loadRoute({
    auth: authorized,
    client: { rpc: async (...args) => calls.push(args) },
  });
  for (const body of [
    { ...payload, outbox_id: "not-a-uuid" },
    { ...payload, reason: "x" },
    { ...payload, extra: true },
  ]) {
    const response = await route.POST(request(body));
    assert.equal(response.status, 400);
  }
  assert.equal(calls.length, 0);
});

test("outbox requeue calls the CEO-only database function once", async () => {
  const calls = [];
  const route = await loadRoute({
    auth: authorized,
    client: {
      rpc: async (name, args) => {
        calls.push({ name, args });
        return {
          data: { id: payload.outbox_id, state: "pending", requeued: true },
          error: null,
        };
      },
    },
  });
  const response = await route.POST(request(payload));
  assert.equal(response.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "commerce_requeue_outbox");
  assert.equal(calls[0].args.p_outbox_id, payload.outbox_id);
  assert.equal(calls[0].args.p_reason, payload.reason);
  assert.equal(response.body.state, "pending");
});

test("outbox requeue maps permission and conflict failures", async () => {
  for (const [code, status] of [
    ["42501", 403],
    ["PT409", 409],
    ["22023", 400],
    ["XX000", 503],
  ]) {
    const route = await loadRoute({
      auth: authorized,
      client: {
        rpc: async () => ({ data: null, error: { code, message: "fixture" } }),
      },
    });
    const response = await route.POST(request(payload));
    assert.equal(response.status, status);
  }
});

test("outbox requeue honors the management rate limit", async () => {
  const calls = [];
  const route = await loadRoute({
    auth: authorized,
    rateLimit: "limited",
    client: { rpc: async (...args) => calls.push(args) },
  });
  const response = await route.POST(request(payload));
  assert.equal(response.status, 429);
  assert.equal(calls.length, 0);
});
