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
      process,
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
const trustedIngress = load(
  await readFile(
    new URL("../../src/lib/trusted-ingress.ts", import.meta.url),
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
    "@/lib/request-origin": requestOrigin,
    "@/lib/trusted-ingress": trustedIngress,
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

function request(origin, host, extraHeaders = {}, method = "GET") {
  const scheme = origin?.startsWith("http://") ? "http" : "https";
  return new Request(`${scheme}://example.com/`, {
    method,
    headers: {
      ...(origin === undefined ? {} : { origin }),
      host,
      ...extraHeaders,
    },
  });
}

test("management origin checks reject cross-origin reads before auth", async () => {
  authCalls.length = 0;
  for (const probe of [
    request("https://outside.example", "example.com"),
    request(undefined, "example.com", { "sec-fetch-site": "same-site" }),
    request("https://example.com", "example.com", {
      "sec-fetch-site": "cross-site",
    }),
  ]) {
    const result = await shared.withManagementAuth(probe, "viewAnalytics");
    assert.equal(result.ok, false);
    assert.equal(result.response.status, 403);
  }
  assert.equal(authCalls.length, 0, "auth must not run for cross-origin reads");
});

test("normal management reads reach auth with or without Origin", async () => {
  authCalls.length = 0;
  const reads = [
    request("https://example.com", "example.com"),
    request(undefined, "example.com", { "sec-fetch-site": "same-origin" }),
    request(undefined, "example.com", { "sec-fetch-site": "none" }),
    request(undefined, "example.com", {}, "HEAD"),
  ];
  for (const read of reads) {
    const result = await shared.withManagementAuth(read, "viewAnalytics");
    assert.equal(result.ok, false);
    assert.equal(result.response.status, 403);
  }
  assert.equal(authCalls.length, reads.length, "every read checks the session");
});

test("management writes require an explicit serialized same-origin header", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    for (const origin of [
      undefined,
      "",
      "null",
      "https://outside.example",
      "https://example.com/path",
      "https://example.com, https://outside.example",
    ]) {
      const write = request(origin, "example.com", {}, method);
      assert.equal(requestOrigin.hasAllowedManagementOrigin(write), false);
      assert.equal(requestOrigin.hasSameOrigin(write), false);
    }
    const write = request("https://example.com", "example.com", {}, method);
    assert.equal(requestOrigin.hasAllowedManagementOrigin(write), true);
    assert.equal(requestOrigin.hasSameOrigin(write), true);
  }
});

test("origin uses the public Host and supported HTTPS or loopback HTTP ingress", () => {
  const { hasSameOrigin } = requestOrigin;
  const forwarding = {
    "x-forwarded-host": "outside.example",
    "x-forwarded-proto": "http",
  };
  assert.equal(
    hasSameOrigin(request("https://example.com", "example.com", forwarding)),
    true,
  );
  assert.equal(
    hasSameOrigin(
      request("https://outside.example", "example.com", forwarding),
    ),
    false,
  );
  assert.equal(
    hasSameOrigin(request("http://example.com", "example.com", forwarding)),
    false,
  );
  assert.equal(
    hasSameOrigin(request("https://example.com", "example.com/path")),
    false,
  );
  assert.equal(
    hasSameOrigin(request("http://127.0.0.1:3000", "127.0.0.1:3000")),
    true,
  );
  assert.equal(
    hasSameOrigin(request("http://127.0.0.1:3001", "127.0.0.1:3000")),
    false,
  );
  assert.equal(hasSameOrigin(request("http://[::1]:3000", "[::1]:3000")), true);
  assert.equal(
    hasSameOrigin(request("https://localhost:3000", "localhost:3000")),
    false,
  );
  assert.equal(
    hasSameOrigin(
      request("https://localhost:3000", "localhost:3000", {
        "sec-fetch-site": "same-origin",
      }),
    ),
    true,
  );
  assert.equal(
    hasSameOrigin(
      request("https://localhost:3000", "localhost:3000", {
        "sec-fetch-site": "same-site",
      }),
    ),
    false,
  );
  assert.equal(
    hasSameOrigin(
      new Request("https://localhost:3000", {
        method: "POST",
        headers: { host: "localhost:3000", origin: "http://localhost:3000" },
      }),
    ),
    false,
  );
});

test("client IP trusts only validated Vercel ingress and ignores forwarded headers elsewhere", () => {
  const previous = process.env.VERCEL;
  try {
    process.env.VERCEL = "1";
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
          "x-vercel-forwarded-for": "not-an-ip",
          "x-real-ip": "7.7.7.7",
        }),
      ),
      "unknown",
    );
    process.env.VERCEL = "0";
    assert.equal(
      shared.getClientIp(
        request("https://example.com", "example.com", {
          "x-forwarded-for": "5.6.7.8, 1.1.1.1",
          "x-real-ip": "7.7.7.7",
          "x-vercel-forwarded-for": "1.2.3.4",
        }),
      ),
      "unknown",
    );
    assert.equal(
      shared.getClientIp(request("https://example.com", "example.com")),
      "unknown",
    );
  } finally {
    if (previous === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previous;
  }
});
