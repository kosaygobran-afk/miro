import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = await readFile(
  new URL("../../src/lib/catalog/product-image-source.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const legacyPaths = JSON.parse(
  await readFile(
    new URL(
      "../../src/lib/catalog/legacy-product-image-paths.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
const exports = {};
runInNewContext(compiled, {
  exports,
  require: () => ({ default: legacyPaths }),
  URL,
  process: {
    env: { NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co" },
  },
});

test("product images allow same-origin paths and the owned public bucket plus saved legacy paths", () => {
  const { isAllowedProductImageSource } = exports;
  assert.equal(isAllowedProductImageSource("/images/catalog/camera.svg"), true);
  assert.equal(
    isAllowedProductImageSource(
      "https://project.supabase.co/storage/v1/object/public/product-media/products/item.webp?width=640",
    ),
    true,
  );
  assert.equal(
    isAllowedProductImageSource(
      "https://project.supabase.co/storage/v1/object/public/other/item.webp",
    ),
    false,
  );
  assert.equal(
    isAllowedProductImageSource("https://cdsassets.apple.com/camera.png"),
    false,
  );
  assert.equal(isAllowedProductImageSource("//example.com/camera.png"), false);
  assert.equal(isAllowedProductImageSource("/\\example.com/camera.png"), false);
  assert.equal(
    isAllowedProductImageSource("http://project.supabase.co/image"),
    false,
  );
  for (const { hostname, pathname } of legacyPaths) {
    assert.equal(
      isAllowedProductImageSource(`https://${hostname}${pathname}`),
      true,
    );
  }
  assert.equal(isAllowedProductImageSource(undefined), false);
});

test("the unavailable Fruugo catalog image is excluded from rendering and optimization", () => {
  const path = "/product/4/88/1764580884_max.jpg";
  const host = "img.fruugo.com";
  assert.equal(
    exports.isAllowedProductImageSource(`https://${host}${path}`),
    false,
  );
  assert.equal(
    legacyPaths.some(
      ({ hostname, pathname }) => hostname === host && pathname === path,
    ),
    false,
  );
});
