import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
const nodeRequire = createRequire(import.meta.url);
class CommerceError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
function checkRpcError(error) {
  if (error) throw new CommerceError("rpc_failed", 503);
}
const source = await readFile(
  new URL("../../src/lib/commerce/checkout-service.ts", import.meta.url),
  "utf8",
);
const output = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const policyOutput = ts.transpileModule(
  await readFile(
    new URL("../../src/lib/commerce/payment-policy.ts", import.meta.url),
    "utf8",
  ),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;
const settingsOutput = ts.transpileModule(
  await readFile(
    new URL(
      "../../src/lib/commerce/website-payment-settings.ts",
      import.meta.url,
    ),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
const websiteSettings = {};
runInNewContext(settingsOutput, { exports: websiteSettings });
const testMerchant = "a".repeat(64);
const intentId = "123e4567-e89b-42d3-a456-426614174000";
const attemptId = "123e4567-e89b-42d3-a456-426614174001";
function harness(options = {}) {
  const calls = [];
  let hostedCalls = 0;
  const intent = {
    id: intentId,
    channel: "pos",
    customer_id: null,
    total_agorot: 12345,
    status: "reserved",
    currency: "ILS",
    revision: 1,
    expires_at: "2099-12-13T10:00:00Z",
  };
  const attempt = {
    id: attemptId,
    provider: options.provider ?? "payplus",
    environment: "sandbox",
    merchant_ref: options.provider === "mock" ? testMerchant : "merchant",
    request_uid: "request",
    amount_agorot: 12345,
    currency: "ILS",
    state: "pending",
    safe_metadata: options.savedMetadata ?? {},
  };
  const rpc = async (name, payload) => {
    calls.push({ name, payload });
    if (name === "commerce_guest_status")
      return {
        data: null,
        error: options.validGuest ? null : { code: "42501" },
      };
    if (name === "commerce_start_provider_attempt")
      return { data: { attempt, replayed: !!options.replayed }, error: null };
    return { data: { state: "captured" }, error: null };
  };
  const admin = {
    rpc,
    from(table) {
      const query = {
        select() {
          return query;
        },
        eq() {
          return query;
        },
        async maybeSingle() {
          return {
            data:
              table === "commerce_intents"
                ? { ...intent, ...options.intent }
                : attempt,
            error: null,
          };
        },
        async single() {
          if (table === "website_payment_publication") {
            return {
              data: options.missingPublication
                ? null
                : {
                    merchant_ref: testMerchant,
                    revision: 3,
                    paused: false,
                    requested_methods: ["credit_card", "bit"],
                    max_card_installments: 12,
                    updated_at: null,
                    ...options.publication,
                  },
              error: null,
            };
          }
          return { data: { ...attempt, ...options.attempt }, error: null };
        },
      };
      return query;
    },
  };
  const gateway = {
    provider: options.provider ?? "payplus",
    capabilities: {
      hostedCard: "enabled",
      bit: "enabled",
      installments: "enabled",
      ...options.capabilities,
    },
    limits: {
      methods: options.methods ?? ["credit_card", "bit"],
      currencies: ["ILS"],
      installments: { method: "credit_card", min: 2, max: 12 },
    },
    async createHostedSession() {
      hostedCalls++;
      if (options.timeout) throw new Error("PRIVATE provider diagnostic");
      return {
        providerRequestId: "request",
        hostedUrl: "https://checkout.payplus.co.il/session",
      };
    },
    async queryPayment() {
      return {
        state: "captured",
        transactionKind: "charge",
        amountMinor: 12345,
        currency: "ILS",
        attemptReference: attemptId,
        transactionId: "txn",
        merchantReference: null,
        ...options.snapshot,
      };
    },
  };
  const actor =
    options.actor === undefined
      ? { user: { id: "operator" }, role: "admin", status: "active" }
      : options.actor;
  const cookieStore = {
    get() {
      return options.cookie ? { value: options.cookie } : undefined;
    },
    set() {},
  };
  const exports = {};
  const policy = {};
  runInNewContext(policyOutput, {
    exports: policy,
    require: (name) =>
      name === "./website-payment-settings" ? websiteSettings : {},
  });
  runInNewContext(output, {
    exports,
    process: {
      env: {
        COMMERCE_PUBLIC_CHECKOUT_ENABLED: options.websiteEnabled
          ? "true"
          : "false",
      },
    },
    Buffer,
    URL,
    Request,
    console,
    require(specifier) {
      if (specifier === "server-only") return {};
      if (specifier === "next/headers")
        return { cookies: async () => cookieStore };
      if (specifier === "@/lib/supabase/admin")
        return { createAdminClient: () => admin };
      if (specifier === "@/lib/supabase/server")
        return { createServerSupabaseClient: async () => ({ rpc }) };
      if (specifier === "@/lib/auth")
        return { getAuthContext: async () => actor };
      if (specifier === "@/lib/permissions")
        return { can: (role) => ["ceo", "admin"].includes(role) };
      if (specifier === "@/lib/request-origin")
        return {
          hasSameOrigin: (request) =>
            request.headers.get("origin") === "https://miro.example",
        };
      if (specifier === "@/app/api/management/_shared")
        return {
          checkManagementRateLimit: async () => "ok",
          getClientIp: () => "test",
        };
      if (specifier === "./http") return { CommerceError, checkRpcError };
      if (specifier === "./payment-policy") return policy;
      if (specifier === "./config")
        return {
          loadCommerceRuntime: () => ({
            gateway,
            provider: gateway.provider,
            environment: "sandbox",
            merchantRef:
              options.provider === "mock" ? testMerchant : "merchant",
            providerMerchantId: "page-id",
            origin: "https://miro.example",
          }),
        };
      return nodeRequire(specifier);
    },
  });
  return { ...exports, calls, hostedCalls: () => hostedCalls };
}
const request = () =>
  new Request("https://miro.example/api/commerce/attempts", {
    method: "POST",
    headers: { origin: "https://miro.example" },
  });
const input = {
  intent_id: intentId,
  method: "credit_card",
  locale: "he",
  installments: 1,
  idempotency_key: "persisted-intent-key",
};

test("hosted request is persisted before remote creation and binding; replay never creates again", async () => {
  const fresh = harness();
  const result = await fresh.startHostedCheckout(request(), input);
  assert.equal(result.state, "pending");
  assert.deepEqual(
    fresh.calls.map((entry) => entry.name),
    ["commerce_start_provider_attempt", "commerce_bind_attempt"],
  );
  assert.equal(fresh.hostedCalls(), 1);
  const replay = harness({
    replayed: true,
    savedMetadata: { hosted_url: "https://checkout.payplus.co.il/session" },
  });
  assert.equal(
    (await replay.startHostedCheckout(request(), input)).replayed,
    true,
  );
  assert.equal(replay.hostedCalls(), 0);
  const unknown = harness({ replayed: true });
  assert.equal(
    (await unknown.startHostedCheckout(request(), input))
      .reconciliation_required,
    true,
  );
  assert.equal(unknown.hostedCalls(), 0);
});

test("timeout is marked unknown and queues a query without retrying GenerateLink", async () => {
  const context = harness({ timeout: true });
  const result = await context.startHostedCheckout(request(), input);
  assert.equal(result.state, "unknown");
  assert.equal(context.hostedCalls(), 1);
  assert.deepEqual(
    context.calls.map((entry) => entry.name),
    [
      "commerce_start_provider_attempt",
      "commerce_mark_attempt_unknown",
      "commerce_queue_reconciliation",
    ],
  );
  assert.equal(JSON.stringify(result).includes("PRIVATE"), false);
});

test("reconciliation refuses foreign amount, currency, intent reference and missing transaction", async () => {
  for (const snapshot of [
    { amountMinor: 12344 },
    { currency: "USD" },
    { attemptReference: "another-attempt" },
    { transactionId: null },
    { state: "unknown" },
  ]) {
    const context = harness({ snapshot });
    await assert.rejects(
      context.reconcileAttempt(attemptId),
      (error) => error.code === "payment_reconciliation_required",
    );
    assert.equal(
      context.calls.some((entry) => entry.name === "commerce_provider_result"),
      false,
    );
  }
  const context = harness();
  await context.reconcileAttempt(attemptId);
  const applied = context.calls.find(
    (entry) => entry.name === "commerce_provider_result",
  );
  assert.equal(applied.payload.p_result.verification_source, "server_query");
  assert.equal(applied.payload.p_result.merchant_ref, "merchant");
});

test("guest scopes cannot authorize POS or another customer's intent without a verified capability", async () => {
  const guest = harness({ actor: null });
  await assert.rejects(
    guest.authorizeCheckout(request(), intentId, true),
    (error) => error.status === 404,
  );
  const foreign = harness({
    actor: { user: { id: "customer-a" }, role: "customer", status: "active" },
    intent: { channel: "website", customer_id: "customer-b" },
  });
  await assert.rejects(
    foreign.authorizeCheckout(request(), intentId),
    (error) => error.status === 404,
  );
  const scoped = harness({
    actor: null,
    cookie: "scoped-capability",
    validGuest: true,
  });
  const authorized = await scoped.authorizeCheckout(request(), intentId, true);
  assert.equal(authorized.actor, null);
  assert.equal(authorized.capability, "scoped-capability");
});

const website = {
  provider: "mock",
  actor: { user: { id: "buyer" }, role: "customer", status: "active" },
  intent: {
    channel: "website",
    customer_id: "buyer",
    website_test_merchant_ref: testMerchant,
  },
};

test("a paused website intent cannot start a provider attempt or replay a saved redirect", async () => {
  for (const replayed of [false, true]) {
    const h = harness({
      ...website,
      replayed,
      savedMetadata: { hosted_url: "https://checkout.payplus.co.il/session" },
    });
    await assert.rejects(h.startHostedCheckout(request(), input), {
      code: "online_checkout_unavailable",
    });
    assert.deepEqual(h.calls, []);
    assert.equal(h.hostedCalls(), 0);
  }
});

test("out-of-range installments never reserve a POS attempt", async () => {
  const h = harness();
  await assert.rejects(
    h.startHostedCheckout(request(), { ...input, installments: 13 }),
    {
      code: "installments_unavailable",
    },
  );
  assert.deepEqual(h.calls, []);
  assert.equal(h.hostedCalls(), 0);
});

test("legacy and differently bound reservations cannot start a mock attempt", async () => {
  for (const binding of [null, "b".repeat(64)]) {
    const h = harness({
      ...website,
      websiteEnabled: true,
      intent: { ...website.intent, website_test_merchant_ref: binding },
    });
    await assert.rejects(h.startHostedCheckout(request(), websiteInput), {
      code: "online_checkout_unavailable",
    });
    assert.deepEqual(h.calls, []);
    assert.equal(h.hostedCalls(), 0);
  }
});

const websiteInput = {
  ...input,
  expected_intent_revision: 1,
  expected_policy_revision: 3,
  amount_agorot: 12345,
};
test("website rejects disabled methods, wallet-only configuration, stale terms and worker without payment effects", async () => {
  for (const [options, requestInput, code] of [
    [{ methods: ["bit"] }, websiteInput, "payment_method_unavailable"],
    [
      { publication: { paused: true } },
      websiteInput,
      "online_checkout_unavailable",
    ],
    [{ missingPublication: true }, websiteInput, "online_checkout_unavailable"],
    [
      { publication: { merchant_ref: "b".repeat(64) } },
      websiteInput,
      "online_checkout_unavailable",
    ],
    [
      { publication: { requested_methods: ["bit"], max_card_installments: 1 } },
      websiteInput,
      "payment_method_unavailable",
    ],
    [
      { publication: { revision: 4 } },
      websiteInput,
      "checkout_review_required",
    ],
    [
      { publication: { max_card_installments: 2 } },
      { ...websiteInput, installments: 3 },
      "installments_unavailable",
    ],
    [{ methods: ["apple_pay"] }, websiteInput, "online_checkout_unavailable"],
    [{ methods: [] }, websiteInput, "online_checkout_unavailable"],
    [{ provider: "payplus" }, websiteInput, "online_checkout_unavailable"],
    [
      { actor: { ...website.actor, role: "worker" } },
      websiteInput,
      "online_checkout_unavailable",
    ],
    [
      {},
      { ...websiteInput, expected_intent_revision: 0 },
      "checkout_review_required",
    ],
    [{}, { ...websiteInput, installments: 13 }, "installments_unavailable"],
  ]) {
    const h = harness({ ...website, websiteEnabled: true, ...options });
    await assert.rejects(h.startHostedCheckout(request(), requestInput), {
      code,
    });
    assert.deepEqual(h.calls, []);
    assert.equal(h.hostedCalls(), 0);
  }
});

test("mock checkout accepts the advertised maximum and a pause preserves verification", async () => {
  const enabled = harness({ ...website, websiteEnabled: true });
  const result = await enabled.startHostedCheckout(request(), {
    ...websiteInput,
    installments: 12,
  });
  assert.equal(result.state, "pending");
  assert.equal(enabled.hostedCalls(), 1);
  const paused = harness({
    ...website,
    websiteEnabled: true,
    publication: { paused: true },
  });
  await assert.rejects(paused.startHostedCheckout(request(), websiteInput), {
    code: "online_checkout_unavailable",
  });
  await paused.reconcileAttempt(result.attempt_id);
  assert.deepEqual(
    paused.calls.map(({ name }) => name),
    ["commerce_provider_result"],
  );
  assert.equal(paused.hostedCalls(), 0);
});
