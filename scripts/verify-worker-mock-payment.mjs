import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { fixtureCookie } from "./commerce-fixture-cookie.mjs";

const app = new URL(process.env.COMMERCE_NEXT_URL);
const fixture = new URL(process.env.COMMERCE_FIXTURE_URL);
const { worker, customer } = JSON.parse(process.env.COMMERCE_TEST_ACTORS);
for (const origin of [app, fixture]) {
  assert.equal(origin.protocol, "http:");
  assert.equal(origin.hostname, "127.0.0.1");
  assert.ok(origin.port);
}
assert.equal(process.env.COMMERCE_PAYMENT_PROVIDER, "mock");
assert.equal(process.env.NODE_ENV, "development");
assert.equal(process.env.VERCEL, "0");

const product = "00000000-0000-4000-8000-000000008011";
const baseVariant = "00000000-0000-4000-8000-000000008021";
const alternateVariant = "00000000-0000-4000-8000-000000008022";
const mountVariant = "00000000-0000-4000-8000-000000008023";
const offer = "00000000-0000-4000-8000-000000008031";

function readSql(query) {
  const result = spawnSync(
    process.env.COMMERCE_PSQL,
    [
      "-X",
      "-h",
      "127.0.0.1",
      "-p",
      process.env.COMMERCE_PG_PORT,
      "-d",
      "postgres",
      "-qAt",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    { input: query, encoding: "utf8", timeout: 12_000 },
  );
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout.trim() || "null");
}

async function call(
  path,
  { method = "GET", actor, body, headers = {}, base = app } = {},
) {
  if (actor) {
    const cookie = fixtureCookie(actor, app.origin);
    headers = { ...headers, cookie: `${cookie.name}=${cookie.value}` };
  }
  const response = await fetch(new URL(path, base), {
    method,
    headers: {
      origin: app.origin,
      "content-type": "application/json",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  return { status: response.status, body: await response.json() };
}

function quoteBody(locale, items) {
  return {
    locale,
    idempotency_key: randomUUID(),
    customer_snapshot: { name: "Synthetic mock shopper", email: worker.email },
    items,
  };
}

async function checkout(body, actor = worker) {
  return call("/api/commerce/checkout", { method: "POST", actor, body });
}

async function rpc(name, body, service = false) {
  return call(`/rest/v1/rpc/${name}`, {
    method: "POST",
    base: fixture,
    body,
    headers: service
      ? { apikey: process.env.COMMERCE_TEST_SECRET_KEY }
      : {
          apikey: process.env.COMMERCE_TEST_PUBLISHABLE_KEY,
          authorization: `Bearer ${worker.token}`,
        },
  });
}

const plain = quoteBody("en", [{ variant_id: baseVariant, quantity: 2 }]);
const directPayload = {
  channel: "website",
  idempotency_key: plain.idempotency_key,
  customer_snapshot: plain.customer_snapshot,
  items: plain.items,
};
for (const name of [
  "commerce_create_intent",
  "commerce_create_optional_offers_intent",
  "commerce_create_mock_worker_intent",
]) {
  const parameters =
    name === "commerce_create_mock_worker_intent"
      ? { p_payload: directPayload, p_actor_id: worker.id }
      : { p_payload: directPayload };
  assert.equal((await rpc(name, parameters)).status, 403);
}
assert.equal(
  (
    await rpc(
      "commerce_create_mock_worker_intent",
      { p_payload: directPayload, p_actor_id: customer.id },
      true,
    )
  ).status,
  403,
);

assert.match(worker.id, /^[a-f0-9-]{36}$/);
readSql(
  `update public.profiles set account_status = 'suspended' where id = '${worker.id}';`,
);
assert.equal(
  (
    await rpc(
      "commerce_create_mock_worker_intent",
      { p_payload: directPayload, p_actor_id: worker.id },
      true,
    )
  ).status,
  403,
);
assert.equal((await checkout(plain)).status, 403);
readSql(
  `update public.profiles set account_status = 'active' where id = '${worker.id}';`,
);

const eligibility = await call("/api/commerce/eligibility", {
  method: "POST",
  actor: worker,
  body: {
    locale: "en",
    items: [{ product_id: product, variant_id: baseVariant, quantity: 1 }],
  },
});
assert.equal(eligibility.status, 200, JSON.stringify(eligibility.body));
assert.equal(eligibility.body.eligible, false);
const enquiry = await call("/api/enquiries", {
  method: "POST",
  actor: worker,
  body: {
    locale: "he",
    source: "checkout_page",
    fulfillment: "pickup",
    submissionId: randomUUID(),
    name: "Synthetic worker",
    email: worker.email,
    phone: "0500000000",
    message: "Request-only test",
    cart: [
      {
        productId: product,
        variantId: baseVariant,
        slug: "review-camera",
        name: "Browser estimate",
        quantity: 1,
        unitPrice: 0.01,
      },
    ],
  },
});
assert.equal(enquiry.status, 200, JSON.stringify(enquiry.body));
assert.match(enquiry.body.requestId, /^[a-f0-9-]{36}$/);
assert.deepEqual(
  readSql(
    `select json_build_array(customer_id, metadata#>'{checkout,payment_collected}') from public.service_requests where id='${enquiry.body.requestId}';`,
  ),
  [worker.id, false],
);
assert.deepEqual(
  readSql(
    "select json_build_array((select count(*) from public.commerce_intents), (select count(*) from public.payment_attempts));",
  ),
  [0, 0],
);
console.log(
  "PASS plain worker/optional RPCs and suspended account denied, worker request-only checkout remains available",
);

const first = await checkout(plain);
assert.equal(first.status, 200, JSON.stringify(first.body));
assert.equal(first.body.intent.total_agorot, 16200);
assert.equal(first.body.items[0].unit_price_agorot, 8100);
const firstId = first.body.intent.id;
assert.match(firstId, /^[a-f0-9-]{36}$/);
assert.deepEqual(
  readSql(
    `select json_build_array(customer_id, idempotency_actor_id, guest_capability_digest) from public.commerce_intents where id='${firstId}';`,
  ),
  [worker.id, worker.id, null],
);

readSql(
  `update public.product_prices set price=101 where product_id='${product}' and role='worker';`,
);
const same = await checkout(plain);
assert.equal(same.status, 200, JSON.stringify(same.body));
assert.deepEqual(
  [same.body.intent.id, same.body.intent.total_agorot, same.body.replayed],
  [firstId, 16200, true],
);
const conflicting = await checkout({
  ...plain,
  items: [{ variant_id: baseVariant, quantity: 1 }],
});
assert.equal(conflicting.status, 409);
assert.equal(
  readSql(
    `select to_jsonb(count(*)) from public.stock_reservations where intent_id='${firstId}' and quantity=2 and state='active';`,
  ),
  1,
);
readSql(
  `update public.product_prices set price=90 where product_id='${product}' and role='worker';`,
);
console.log(
  "PASS standalone worker pricing, persisted buyer ownership, price-change replay and conflicting retry",
);

const withOffer = quoteBody("he", [
  { line_id: "parent", variant_id: alternateVariant, quantity: 1 },
  {
    line_id: "mount",
    variant_id: mountVariant,
    quantity: 1,
    offer_id: offer,
    offer_revision: 1,
    parent_line_id: "parent",
  },
]);
const forged = await checkout({
  ...withOffer,
  items: [{ ...withOffer.items[0], unit_price_agorot: 1 }, withOffer.items[1]],
});
assert.equal(forged.status, 400);
const quoted = await checkout(withOffer);
assert.equal(quoted.status, 200, JSON.stringify(quoted.body));
const intent = quoted.body.intent.id;
assert.match(intent, /^[a-f0-9-]{36}$/);
assert.equal(quoted.body.intent.total_agorot, 13950);
assert.deepEqual(
  quoted.body.items.map(({ gross_agorot }) => gross_agorot),
  [12150, 1800],
);
assert.equal(quoted.body.items[1].offer_snapshot.catalog_price_agorot, 2400);
assert.equal(
  (await call(`/api/commerce/intents/${intent}`, { actor: customer })).status,
  404,
);
const quoteReplay = await checkout(withOffer);
assert.deepEqual(
  [quoteReplay.status, quoteReplay.body.intent.id, quoteReplay.body.replayed],
  [200, intent, true],
);
console.log(
  "PASS variant-specific override, optional worker discount, forged price denial and active owner-only read",
);

const attemptBody = {
  intent_id: intent,
  idempotency_key: randomUUID(),
  method: "credit_card",
  installments: 1,
  locale: "he",
};
const attempts = "/api/commerce/attempts";
assert.equal(
  (
    await call(attempts, {
      method: "POST",
      actor: worker,
      body: { ...attemptBody, amount_agorot: 1 },
    })
  ).status,
  400,
);
assert.equal(
  (await call(attempts, { method: "POST", actor: customer, body: attemptBody }))
    .status,
  404,
);
const started = await call(attempts, {
  method: "POST",
  actor: worker,
  body: attemptBody,
});
assert.equal(started.status, 200, JSON.stringify(started.body));
const attempt = started.body.attempt_id;
assert.match(attempt, /^[a-f0-9-]{36}$/);
assert.equal(new URL(started.body.redirect_url).origin, app.origin);
const attemptReplay = await call(attempts, {
  method: "POST",
  actor: worker,
  body: attemptBody,
});
assert.deepEqual(
  [
    attemptReplay.status,
    attemptReplay.body.attempt_id,
    attemptReplay.body.replayed,
  ],
  [200, attempt, true],
);
assert.deepEqual(
  readSql(
    `select json_build_array(provider,environment,amount_agorot,state) from public.payment_attempts where id='${attempt}';`,
  ),
  ["mock", "sandbox", 13950, "pending"],
);

const notification = JSON.stringify({
  attempt_reference: attempt,
  state: "captured",
  amount_agorot: 1,
});
const webhook = "/api/commerce/webhooks/mock";
assert.equal(
  (
    await call(webhook, {
      method: "POST",
      body: notification,
      headers: { "x-mock-signature": "incorrect" },
    })
  ).status,
  401,
);
const signature = createHmac("sha256", process.env.COMMERCE_MOCK_WEBHOOK_SECRET)
  .update(notification)
  .digest("hex");
for (let delivery = 0; delivery < 2; delivery++) {
  const accepted = await call(webhook, {
    method: "POST",
    body: notification,
    headers: { "x-mock-signature": signature },
  });
  assert.equal(accepted.status, 202, JSON.stringify(accepted.body));
}
const jobs = await call("/api/commerce/jobs", {
  headers: { authorization: `Bearer ${process.env.COMMERCE_JOB_AUTH_SECRET}` },
});
assert.equal(jobs.status, 200, JSON.stringify(jobs.body));
const paid = await call(`/api/commerce/intents/${intent}`, { actor: worker });
assert.equal(paid.status, 200, JSON.stringify(paid.body));
assert.deepEqual(
  [
    paid.body.intent.total_agorot,
    paid.body.intent.remaining_agorot,
    paid.body.attempts[0].state,
  ],
  [13950, 0, "captured"],
);
assert.equal(
  paid.body.intent.subtotal_agorot + paid.body.intent.vat_agorot,
  13950,
);
assert.match(paid.body.intent.order_id, /^[a-f0-9-]{36}$/);

const effects = readSql(`select json_build_object(
  'orders', (select count(*) from public.orders),
  'lines', (select count(*) from public.order_items where order_id='${paid.body.intent.order_id}'),
  'attempts', (select count(*) from public.payment_attempts),
  'consumed', (select count(*) from public.stock_reservations where intent_id='${intent}' and state='consumed'),
  'remaining_stock', (select array_agg(stock_qty order by id) from public.product_variants where id in ('${baseVariant}','${alternateVariant}','${mountVariant}')),
  'fiscal_issued', (select count(*) from public.fiscal_documents where state='issued')
);`);
assert.deepEqual(effects, {
  orders: 1,
  lines: 2,
  attempts: 1,
  consumed: 2,
  remaining_stock: [30, 29, 29],
  fiscal_issued: 0,
});
console.log(
  "PASS one mock capture after duplicate attempt and callback, authoritative amount, two consumed reservations and zero fiscal issuance",
);
