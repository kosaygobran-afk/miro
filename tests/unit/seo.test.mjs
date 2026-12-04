import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const source = await readFile(
  new URL("../../src/lib/seo.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

function loadSeo(env) {
  const exports = {};
  const locales = ["he", "en"];
  runInNewContext(compiled, {
    exports,
    process: { env },
    URL,
    require: () => ({
      locales,
      isLocale: (value) => locales.includes(value),
      getMessages: () => ({ site: { name: "MIRO", description: "Fixture" } }),
    }),
  });
  return exports;
}

test("development and preview use their configured origins or documented fallbacks", () => {
  assert.equal(
    loadSeo({ NODE_ENV: "development" }).getSiteUrl(),
    "http://localhost:3000",
  );
  assert.equal(
    loadSeo({
      NODE_ENV: "production",
      NEXT_PUBLIC_APP_URL: "http://127.0.0.1:3100",
    }).getSiteUrl(),
    "http://127.0.0.1:3100",
  );
  assert.equal(
    loadSeo({
      NODE_ENV: "production",
      VERCEL_ENV: "preview",
      VERCEL_URL: "preview.example",
    }).getSiteUrl(),
    "https://preview.example",
  );
});

test("production metadata has one canonical origin and localized alternates", async () => {
  const environment = {
    NODE_ENV: "production",
    VERCEL_ENV: "production",
    VERCEL_PROJECT_PRODUCTION_URL: "fallback.example",
  };
  const path = "store/cameras/fixture";
  assert.equal(
    loadSeo(environment).localizedUrl("he", path),
    "https://fallback.example/he/store/cameras/fixture",
  );
  const seo = loadSeo({
    ...environment,
    NEXT_PUBLIC_SITE_URL: "https://miro.example/",
  });
  for (const locale of ["he", "en"]) {
    const metadata = await seo.pageMetadata({ locale, path, title: "Fixture" });
    assert.equal(
      metadata.alternates.canonical,
      `https://miro.example/${locale}/${path}`,
    );
    assert.equal(metadata.openGraph.url, metadata.alternates.canonical);
    assert.equal(
      metadata.alternates.languages.he,
      `https://miro.example/he/${path}`,
    );
    assert.equal(
      metadata.alternates.languages.en,
      `https://miro.example/en/${path}`,
    );
  }
});

test("production rejects invalid, insecure and loopback canonical settings without echoing them", () => {
  for (const raw of [
    "not an origin",
    "http://miro.example",
    "https://localhost",
    "http://127.0.0.1:3000",
    "https://[::1]",
    "https://demo.localhost",
    "https://miro.example/path",
    "https://name:sample-password@miro.example",
  ]) {
    const seo = loadSeo({
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      NEXT_PUBLIC_SITE_URL: raw,
    });
    assert.throws(
      () => seo.getSiteUrl(),
      (error) =>
        error.message ===
        "The production site URL must be a valid HTTPS origin.",
    );
  }
  assert.throws(
    () =>
      loadSeo({
        NODE_ENV: "production",
        VERCEL_ENV: "production",
      }).getSiteUrl(),
    /requires NEXT_PUBLIC_SITE_URL/,
  );
});
