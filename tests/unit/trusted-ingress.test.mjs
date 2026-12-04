import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const source = await readFile(
  new URL("../../src/lib/trusted-ingress.ts", import.meta.url),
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
    process,
    require,
  },
);

function clientIp(headers, vercel = "0") {
  process.env.VERCEL = vercel;
  return exports.getTrustedClientIp({ headers: new Headers(headers) });
}

test("only valid Vercel ingress addresses are used for rate-limit identity", () => {
  assert.equal(
    clientIp({ "x-vercel-forwarded-for": "203.0.113.8" }, "1"),
    "203.0.113.8",
  );
  assert.equal(
    clientIp({ "x-vercel-forwarded-for": "2001:db8::8, 10.0.0.1" }, "1"),
    "2001:db8::8",
  );
  assert.equal(
    clientIp(
      { "x-vercel-forwarded-for": "not-an-ip", "x-real-ip": "203.0.113.9" },
      "1",
    ),
    "unknown",
  );
  assert.equal(
    clientIp({ "x-forwarded-for": "203.0.113.9", "x-real-ip": "203.0.113.10" }),
    "unknown",
  );
  assert.equal(clientIp({}, "1"), "unknown");
});
