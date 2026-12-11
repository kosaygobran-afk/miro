import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { hasRemoteMatch } from "next/dist/shared/lib/match-remote-pattern.js";
import ts from "typescript";

const source = await readFile(
  new URL("../../next.config.ts", import.meta.url),
  "utf8",
);
const legacyPaths = JSON.parse(
  await readFile(
    new URL(
      "../../src/lib/catalog/legacy-product-image-paths.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
}).outputText;

test("the installed Next image matcher accepts public catalog media and rejects private project paths", () => {
  const exports = {};
  const hostname = "project.example.invalid";
  runInNewContext(compiled, {
    exports,
    URL,
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: `https://${hostname}` } },
    require(name) {
      if (name === "next-intl/plugin") return () => (config) => config;
      assert.equal(name, "./src/lib/catalog/legacy-product-image-paths.json");
      return legacyPaths;
    },
  });
  const accepts = (url) =>
    hasRemoteMatch([], exports.default.images.remotePatterns, new URL(url));
  assert.equal(
    accepts(
      `https://${hostname}/storage/v1/object/public/product-media/storefront/fixture.png`,
    ),
    true,
  );
  for (const { hostname, pathname } of legacyPaths) {
    assert.equal(accepts(`https://${hostname}${pathname}`), true);
  }
  for (const path of [
    "/storage/v1/object/sign/commerce-private/fixture.png",
    "/storage/v1/object/authenticated/commerce-private/fixture.png",
    "/storage/v1/object/public/another-bucket/fixture.png",
    "/rest/v1/fiscal_documents",
  ]) {
    assert.equal(accepts(`https://${hostname}${path}`), false);
  }
  assert.equal(
    accepts(
      `https://${hostname}:444/storage/v1/object/public/product-media/fixture.png`,
    ),
    false,
  );
});
