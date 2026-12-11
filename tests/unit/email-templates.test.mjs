import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const nodeRequire = createRequire(import.meta.url);
const moduleCache = new Map();

async function loadTs(key, file, stubs = {}) {
  if (moduleCache.has(key)) return moduleCache.get(key);
  const source = await readFile(
    new URL(`../../src/${file}.ts`, import.meta.url),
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
      if (Object.hasOwn(stubs, specifier)) return stubs[specifier];
      if (specifier === "server-only") return {};
      if (specifier === "./templates") return moduleCache.get("templates");
      if (specifier === "@/lib/i18n") return { locales: ["he", "en"] };
      return nodeRequire(specifier);
    },
    process,
    Intl,
    URL,
    console,
  });
  return exports;
}

const templates = await loadTs("templates", "lib/email/templates");
const transportModule = await loadTs("transport", "lib/email/transport");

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
  assert.match(english.text, /checkout request was recorded/i);
  assert.match(english.text, /No payment was collected/);
  assert.match(english.text, /before confirming an order/);

  const password = templates.renderTransactionalEmail({
    kind: "password_changed",
    locale: "en",
    data: { name: "Dana", changedAt: "2026-12-04 10:00" },
  });
  assert.match(password.subject, /password changed/);
  assert.match(password.text, /2026-12-04 10:00/);
});

test("registration, recovery, request status and support render in both languages", () => {
  for (const locale of ["en", "he"]) {
    const reference = { name: "<Dana>", reference: "REQ-14" };
    for (const event of [
      { kind: "registration_confirmed", data: reference },
      { kind: "password_reset_requested" },
      {
        kind: "request_status_changed",
        data: { ...reference, status: "in_progress" },
      },
      { kind: "support_received", data: reference },
    ]) {
      const rendered = templates.renderTransactionalEmail({ ...event, locale });
      assert.match(rendered.html, new RegExp(`lang="${locale}"`));
      assert.ok(rendered.subject);
      if (event.data) assert.match(rendered.html, /&lt;Dana&gt;/);
      if (event.kind === "request_status_changed") {
        assert.match(rendered.text, locale === "he" ? /בטיפול/ : /In progress/);
      }
    }
  }
});

test("the signup callback captures only a confirmed account after successful code exchange", async () => {
  const messages = [];
  const user = {
    id: "registration-fixture",
    email: "new@example.test",
    email_confirmed_at: "2026-12-08T12:00:00Z",
    user_metadata: { full_name: "Fixture Customer" },
  };
  const { GET } = await loadTs("registration", "app/auth/callback/route", {
    "next/server": { NextResponse: { redirect: (url) => url.pathname } },
    "@/lib/supabase/server": {
      createServerSupabaseClient: () => ({
        auth: {
          exchangeCodeForSession: (code) => ({
            error: code === "invalid" ? new Error("Rejected") : null,
            data: {
              user:
                code === "unconfirmed"
                  ? { ...user, email_confirmed_at: null }
                  : user,
              redirectType: code === "recovery" ? "recovery" : null,
            },
          }),
        },
      }),
    },
    "@/lib/password-recovery": { authRequestUrl: ({ url }) => new URL(url) },
    "@/lib/email/transport": {
      mockEmailEnabled: () => true,
      async deliverMockEmail(to, email, key) {
        messages.push({ to, email, key });
      },
    },
  });
  const callback = "http://127.0.0.1/auth/callback?";
  for (const code of ["invalid", "unconfirmed", "recovery"]) {
    await GET({ url: `${callback}code=${code}&next=/en/account` });
  }
  await GET({ url: `${callback}code=valid&next=/en/reset-password` });
  assert.equal(messages.length, 0);
  assert.equal(
    await GET({ url: `${callback}code=valid&next=/he/account` }),
    "/he/account",
  );
  assert.equal(messages[0].to, user.email);
  assert.equal(messages[0].key, "registration:registration-fixture");
  assert.equal(messages[0].email.kind, "registration_confirmed");
  assert.equal(messages[0].email.locale, "he");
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

test("mock application delivery is confined to synthetic recipients and deduplicates a recorded event", async () => {
  const env = {
    EMAIL_DELIVERY_ENABLED: "true",
    EMAIL_PROVIDER: "mock",
    NODE_ENV: "development",
  };
  const event = {
    kind: "support_received",
    locale: "he",
    data: { name: "Fixture", reference: "REQ-42" },
  };
  const state = transportModule.loadEmailTransport(env);
  const before = state.messages.length;
  const first = await transportModule.deliverMockEmail(
    "fixture@local.test",
    event,
    "support:42",
    env,
  );
  const replay = await transportModule.deliverMockEmail(
    "fixture@local.test",
    event,
    "support:42",
    env,
  );
  assert.equal(first.id, replay.id);
  assert.equal(state.messages.length, before + 1);
  assert.equal(
    await transportModule.deliverMockEmail(
      "person@example.org",
      event,
      "support:43",
      env,
    ),
    null,
  );
  assert.equal(
    await transportModule.deliverMockEmail(
      "fixture@local.test",
      event,
      "support:44",
      { ...env, NODE_ENV: "production" },
    ),
    null,
  );
});
