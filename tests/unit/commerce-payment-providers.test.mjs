import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const nodeRequire = createRequire(import.meta.url);
const moduleCache = new Map();

async function loadTs(key, file, localRequireOverrides = {}) {
  if (moduleCache.has(key)) return moduleCache.get(key);
  const source = await readFile(
    new URL(`../../src/lib/commerce/${file}.ts`, import.meta.url),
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
  const localRequire = (specifier) => {
    if (specifier === "server-only") return {};
    if (localRequireOverrides[specifier])
      return localRequireOverrides[specifier];
    if (specifier === "./index") return moduleCache.get("payments/index");
    if (specifier === "./payments") return moduleCache.get("payments/index");
    if (specifier === "./payments/mock")
      return moduleCache.get("payments/mock");
    if (specifier === "./payments/payplus")
      return moduleCache.get("payments/payplus");
    return nodeRequire(specifier);
  };
  runInNewContext(output, {
    exports,
    require: localRequire,
    process,
    Buffer,
    URL,
    fetch,
    Response,
    Headers,
    AbortController,
    TextDecoder,
    console,
    setTimeout,
    clearTimeout,
  });
  return exports;
}

class StubCommerceError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const httpStub = { CommerceError: StubCommerceError };

const index = await loadTs("payments/index", "payments/index");
const mockModule = await loadTs("payments/mock", "payments/mock", {
  "./index": index,
});
const payplusModule = await loadTs("payments/payplus", "payments/payplus", {
  "./index": index,
});
const config = await loadTs("config", "config", {
  "./http": httpStub,
  "./payments/mock": mockModule,
  "./payments/payplus": payplusModule,
});

const hostedInput = (overrides = {}) => ({
  attemptId: "5c2f1f3a-0000-4000-8000-000000000001",
  amountMinor: 12345,
  currency: "ILS",
  method: "credit_card",
  locale: "he",
  callbackUrl: "https://miro.example/api/commerce/webhooks/mock",
  successUrl: "https://miro.example/pay/success",
  failureUrl: "https://miro.example/pay/failed",
  cancelUrl: "https://miro.example/pay/cancelled",
  ...overrides,
});

test("mock provider is deterministic, signed and idempotent", async () => {
  const gateway = mockModule.createMockPaymentGateway({
    webhookSecret: "local-secret",
  });
  const first = await gateway.createHostedSession(hostedInput());
  const second = await gateway.createHostedSession(hostedInput());
  assert.deepEqual({ ...first }, { ...second });
  assert.equal(
    first.providerRequestId,
    `mock-request-${hostedInput().attemptId}`,
  );
  assert.equal(first.hostedUrl, hostedInput().successUrl);

  await assert.rejects(
    gateway.createHostedSession(hostedInput({ currency: "USD" })),
    /ILS only/,
  );
  await assert.rejects(
    gateway.createHostedSession(hostedInput({ installments: 1 })),
    /installments/,
  );
  await assert.rejects(
    gateway.createHostedSession(hostedInput({ amountMinor: 0 })),
    /positive supported/,
  );

  const pending = await gateway.queryPayment({
    attemptReference: hostedInput().attemptId,
  });
  assert.equal(pending.state, "pending");
  assert.equal(pending.amountMinor, 12345);

  const body = JSON.stringify({
    attempt_reference: hostedInput().attemptId,
    state: "captured",
    transaction_id: "txn-1",
    request_id: first.providerRequestId,
  });
  const signature = createHmac("sha256", "local-secret")
    .update(body)
    .digest("hex");
  assert.throws(
    () =>
      gateway.verifyNotification(
        body,
        new Headers({ "x-mock-signature": "bad" }),
      ),
    /Invalid mock signature/,
  );
  const verified = gateway.verifyNotification(
    body,
    new Headers({ "x-mock-signature": signature }),
  );
  assert.equal(verified.attemptReference, hostedInput().attemptId);
  assert.equal(
    verified.fingerprint,
    createHash("sha256").update(body).digest("hex"),
  );
  assert.equal(
    (await gateway.queryPayment({ attemptReference: "missing" })).state,
    "unknown",
  );
  const captured = await gateway.queryPayment({
    providerRequestId: first.providerRequestId,
  });
  assert.equal(captured.state, "captured");

  const refund = await gateway.refund({
    transactionId: "txn-1",
    amountMinor: 5000,
    effectKey: "refund-effect-1",
  });
  assert.equal(refund.state, "verified");
  const replayed = await gateway.refund({
    transactionId: "txn-1",
    amountMinor: 5000,
    effectKey: "refund-effect-1",
  });
  assert.equal(replayed.providerTransactionId, refund.providerTransactionId);
  await assert.rejects(
    gateway.refund({
      transactionId: "txn-1",
      amountMinor: 1,
      effectKey: "refund-effect-1",
    }),
    /details conflict/,
  );
  const unknownRefund = await gateway.queryRefund({ effectKey: "missing" });
  assert.equal(unknownRefund.state, "unknown");
});

const localMockEnv = {
  COMMERCE_GATEWAY_ENABLED: "true",
  COMMERCE_PAYMENT_PROVIDER: "mock",
  COMMERCE_APP_ORIGIN: "http://127.0.0.1:3210",
  COMMERCE_MOCK_PAYMENTS_ENABLED: "true",
  COMMERCE_MOCK_WEBHOOK_SECRET: "m".repeat(32),
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NODE_ENV: "development",
};

test("the mock runtime shares provider state and requires a disposable loopback setup", async () => {
  const base = localMockEnv;
  const runtime = config.loadCommerceRuntime(base);
  assert.equal(runtime.provider, "mock");
  assert.equal(runtime.environment, "sandbox");
  assert.equal(runtime.webhookPath, "/api/commerce/webhooks/mock");
  assert.equal(runtime.gateway.capabilities.hostedCard, "enabled");
  const hosted = await runtime.gateway.createHostedSession(hostedInput());
  const callbackRuntime = config.loadCommerceRuntime(base);
  const body = JSON.stringify({
    attempt_reference: hostedInput().attemptId,
    state: "captured",
  });
  const headers = new Headers({
    "x-mock-signature": createHmac("sha256", base.COMMERCE_MOCK_WEBHOOK_SECRET)
      .update(body)
      .digest("hex"),
  });
  callbackRuntime.gateway.verifyNotification(body, headers);
  const workerRuntime = config.loadCommerceRuntime(base);
  const result = await workerRuntime.gateway.queryPayment({
    providerRequestId: hosted.providerRequestId,
  });
  assert.equal(result.state, "captured");
  assert.equal(result.amountMinor, hostedInput().amountMinor);
  for (const invalid of [
    { NEXT_PUBLIC_SUPABASE_URL: "https://hosted.example" },
    { COMMERCE_MOCK_WEBHOOK_SECRET: "" },
    { COMMERCE_APP_ORIGIN: "https://hosted.example" },
  ]) {
    assert.throws(
      () => config.loadCommerceRuntime({ ...base, ...invalid }),
      /payment_configuration_invalid/,
    );
  }
  assert.throws(
    () => config.loadCommerceRuntime({ ...base, VERCEL: "1" }),
    /mock_provider_not_allowed/,
  );

  assert.throws(
    () => config.loadCommerceRuntime({ ...base, NODE_ENV: "production" }),
    /mock_provider_not_allowed/,
  );
  assert.throws(
    () =>
      config.loadCommerceRuntime({
        ...base,
        COMMERCE_MOCK_PAYMENTS_ENABLED: "false",
      }),
    /payment_provider_not_configured/,
  );
  assert.throws(
    () =>
      config.loadCommerceRuntime({
        ...base,
        COMMERCE_APP_ORIGIN: "http://miro.example",
      }),
    /payment_configuration_invalid/,
  );
  assert.throws(
    () => config.loadCommerceRuntime({ ...base, COMMERCE_APP_ORIGIN: "" }),
    /payment_configuration_invalid/,
  );
  assert.throws(
    () =>
      config.loadCommerceRuntime({
        ...base,
        COMMERCE_PAYMENT_PROVIDER: "other",
      }),
    /payment_provider_not_configured/,
  );
});

test("readiness reports blocked checks without echoing secrets", () => {
  const mockReady = config.commerceReadiness({
    ...localMockEnv,
    COMMERCE_PAYMENT_PROVIDER: " Mock ",
  });
  assert.equal(mockReady.configured, true);
  assert.equal(mockReady.provider, "mock");
  assert.equal(mockReady.verification, "mock_only");
  assert.equal(mockReady.official_issuance_enabled, false);
  assert.ok(
    mockReady.checks.some(
      (item) =>
        item.key === "fiscal_issuance_approved" && item.state === "unverified",
    ),
  );

  const unconfigured = config.commerceReadiness({
    PAYPLUS_SANDBOX_API_KEY: "super-secret-value",
    PAYPLUS_SANDBOX_SECRET_KEY: "super-secret-value",
  });
  assert.equal(unconfigured.configured, false);
  assert.equal(unconfigured.environment, null);
  assert.equal(unconfigured.capabilities.hostedCard, "disabled");
  const serialized = JSON.stringify(unconfigured);
  assert.equal(serialized.includes("super-secret-value"), false);
  assert.ok(
    unconfigured.checks.some((item) => String(item.key).startsWith("blocked_")),
  );

  const payplusSandbox = config.commerceReadiness({
    COMMERCE_GATEWAY_ENABLED: "true",
    COMMERCE_APP_ORIGIN: "https://miro.example",
    PAYPLUS_ENVIRONMENT: "sandbox",
    PAYPLUS_SANDBOX_API_KEY: "key",
    PAYPLUS_SANDBOX_SECRET_KEY: "secret",
    PAYPLUS_SANDBOX_PAGE_UID: "page",
  });
  assert.equal(payplusSandbox.configured, true);
  assert.equal(payplusSandbox.provider, "payplus");
  assert.equal(payplusSandbox.verification, "sandbox_verification_required");
  assert.equal(JSON.stringify(payplusSandbox).includes("secret"), false);
});
