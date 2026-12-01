import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
const require = createRequire(import.meta.url);
function load(source, imports = {}) {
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
      Uint8Array,
      TextDecoder,
      Request,
      Response,
      require: (name) =>
        name === "server-only" ? {} : (imports[name] ?? require(name)),
    },
  );
  return exports;
}

const requestOrigin = load(
  await readFile(
    new URL("../../src/lib/request-origin.ts", import.meta.url),
    "utf8",
  ),
);

const authCalls = [];
const shared = load(
  await readFile(
    new URL("../../src/app/api/management/_shared.ts", import.meta.url),
    "utf8",
  ),
  {
    "@/lib/request-origin": {
      hasSameOrigin: requestOrigin.hasSameOrigin,
    },
    "@/lib/auth": {
      getAuthContext: () => {
        authCalls.push(1);
        return null;
      },
    },
    "@/lib/supabase/admin": {
      createAdminClient: () => ({}),
    },
    "@/lib/permissions": {
      can: () => true,
    },
    "next/navigation": {
      forbidden: () => ({}),
      redirect: () => ({}),
    },
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => ({}),
    },
    "@/lib/i18n": {
      withLocale: (fn) => fn,
    },
    "@/lib/roles": {},
  },
);

function request(origin, host, extraHeaders = {}) {
  return new Request("https://example.com/", {
    headers: { origin, host, ...extraHeaders },
  });
}

test("management GET requires same origin and does not reach auth cross-origin", async () => {
  authCalls.length = 0;
  const crossOrigin = await shared.withManagementAuth(
    request("https://evil.com", "example.com"),
    "viewAnalytics",
  );
  assert.equal(crossOrigin.ok, false);
  assert.equal(crossOrigin.response.status, 403);
  assert.equal(authCalls.length, 0, "auth must not run for cross-origin reads");

  authCalls.length = 0;
  const sameOrigin = await shared.withManagementAuth(
    request("https://example.com", "example.com"),
    "viewAnalytics",
  );
  assert.equal(authCalls.length, 1, "auth runs for same-origin reads");
  assert.equal(sameOrigin.ok, false); // stubbed actor is inactive
  assert.equal(sameOrigin.response.status, 403);
});

test("getClientIp trusts the Vercel edge header first, then falls back safely", () => {
  assert.equal(
    shared.getClientIp(
      request("https://example.com", "example.com", {
        "x-vercel-forwarded-for": "1.2.3.4",
      }),
    ),
    "1.2.3.4",
  );
  // Vercel edge header wins over a client-supplied x-forwarded-for.
  assert.equal(
    shared.getClientIp(
      request("https://example.com", "example.com", {
        "x-vercel-forwarded-for": "1.2.3.4",
        "x-forwarded-for": "9.9.9.9",
      }),
    ),
    "1.2.3.4",
  );
  assert.equal(
    shared.getClientIp(
      request("https://example.com", "example.com", {
        "x-forwarded-for": "5.6.7.8, 1.1.1.1",
      }),
    ),
    "5.6.7.8",
  );
  assert.equal(
    shared.getClientIp(
      request("https://example.com", "example.com", {
        "x-real-ip": "7.7.7.7",
      }),
    ),
    "7.7.7.7",
  );
  assert.equal(
    shared.getClientIp(request("https://example.com", "example.com")),
    "unknown",
  );
});
