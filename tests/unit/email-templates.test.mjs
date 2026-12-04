import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const nodeRequire = createRequire(import.meta.url);
const moduleCache = new Map();

async function loadTs(key, file) {
  if (moduleCache.has(key)) return moduleCache.get(key);
  const source = await readFile(
    new URL(`../../src/lib/email/${file}.ts`, import.meta.url),
    "utf8",
  );
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {};
  moduleCache.set(key, exports);
  runInNewContext(output, {
    exports,
    require: (specifier) => {
      if (specifier === "server-only") return {};
      if (specifier === "./templates") return moduleCache.get("templates");
      if (specifier === "@/lib/i18n") return { locales: ["he", "en"] };
      return nodeRequire(specifier);
    },
    process,
    Intl,
    console,
  });
  return exports;
}

const templates = await loadTs("templates", "templates");
const transportModule = await loadTs("transport", "transport");

test("bilingual templates escape untrusted values and keep direction", () => {
  const hebrew = templates.renderTransactionalEmail({
    kind: "enquiry_received",
    locale: "he",
    data: { name: "<script>alert(1)</script>", reference: "REQ-1" },
  });
  assert.match(hebrew.subject, /קיבלנו/);
  assert.match(hebrew.html, /dir="rtl"/);
  assert.match(hebrew.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.equal(hebrew.html.includes("<script>"), false);
  assert.match(hebrew.text, /REQ-1/);

  const english = templates.renderTransactionalEmail({
    kind: "checkout_recorded",
    locale: "en",
    data: {
      name: "Dana",
      reference: "ORD-2",
      totalMinor: 12345,
      currency: "ILS",
    },
  });
  assert.match(english.subject, /recorded/);
  assert.match(english.html, /dir="ltr"/);
  assert.match(english.text, /ORD-2/);
  assert.match(english.text, /123\.45/);

  const password = templates.renderTransactionalEmail({
    kind: "password_changed",
    locale: "en",
    data: { name: "Dana", changedAt: "2026-12-04 10:00" },
  });
  assert.match(password.subject, /password changed/);
  assert.match(password.text, /2026-12-04 10:00/);
});

test("amounts must be integer minor units", () => {
  assert.throws(
    () =>
      templates.renderTransactionalEmail({
        kind: "checkout_recorded",
        locale: "en",
        data: {
          name: "Dana",
          reference: "ORD-3",
          totalMinor: 12.5,
          currency: "ILS",
        },
      }),
    /minor units/,
  );
});

test("mock delivery captures messages and is rejected in production", async () => {
  const { transport, messages } = transportModule.loadEmailTransport({
    EMAIL_DELIVERY_ENABLED: "true",
    EMAIL_PROVIDER: "mock",
    NODE_ENV: "development",
  });
  const rendered = templates.renderTransactionalEmail({
    kind: "enquiry_received",
    locale: "en",
    data: { name: "Dana", reference: "REQ-9" },
  });
  const result = await transport.send({
    ...rendered,
    to: "dana@example.invalid",
  });
  assert.equal(result.id, "mock-email-1");
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to, "dana@example.invalid");
  await assert.rejects(
    transport.send({ ...rendered, to: "not-an-address" }),
    /valid recipient/,
  );

  assert.throws(
    () =>
      transportModule.loadEmailTransport({
        EMAIL_DELIVERY_ENABLED: "true",
        EMAIL_PROVIDER: "mock",
        NODE_ENV: "production",
      }),
    /not_allowed/,
  );
  assert.throws(
    () =>
      transportModule.loadEmailTransport({
        EMAIL_DELIVERY_ENABLED: "false",
        EMAIL_PROVIDER: "mock",
        NODE_ENV: "development",
      }),
    /not_configured/,
  );
  assert.throws(
    () =>
      transportModule.loadEmailTransport({
        EMAIL_DELIVERY_ENABLED: "true",
        EMAIL_PROVIDER: "smtp",
        NODE_ENV: "development",
      }),
    /not_configured/,
  );
});
