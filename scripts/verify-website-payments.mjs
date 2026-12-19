import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium, expect, request } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const base = new URL(process.env.COMMERCE_NEXT_URL);
assert.equal(base.hostname, "127.0.0.1");
assert.equal(process.env.COMMERCE_PAYMENT_PROVIDER, "mock");
const actors = JSON.parse(process.env.COMMERCE_TEST_ACTORS);
const product = "00000000-0000-4000-8000-000000008011";
const variant = "00000000-0000-4000-8000-000000008021";
const settingsPath = "/api/management/commerce/payment-settings";
const eligibilityPath = "/api/commerce/eligibility";
const checkoutPath = "/api/commerce/checkout";
const attemptsPath = "/api/commerce/attempts";
const cookieName = "sb-127-auth-token";

function session(actor) {
  const user = {
    id: actor.id,
    aud: "authenticated",
    role: "authenticated",
    email: actor.email,
    app_metadata: {},
    user_metadata: { full_name: actor.name },
  };
  return (
    "base64-" +
    Buffer.from(
      JSON.stringify({
        access_token: actor.token,
        refresh_token: "fixture-only",
        token_type: "bearer",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user,
      }),
    ).toString("base64url")
  );
}

const clients = [];
async function client(actor) {
  const context = await request.newContext({
    baseURL: base.origin,
    extraHTTPHeaders: { origin: base.origin },
    storageState: {
      cookies: actor
        ? [
            {
              name: cookieName,
              value: session(actor),
              domain: base.hostname,
              path: "/",
              expires: -1,
              sameSite: "Lax",
              httpOnly: true,
              secure: false,
            },
          ]
        : [],
      origins: [],
    },
  });
  clients.push(context);
  return context;
}

async function json(response, status) {
  const body = await response.json();
  assert.equal(
    response.status(),
    status,
    JSON.stringify({
      path: new URL(response.url()).pathname,
      error: body.code ?? body.error,
    }),
  );
  return body;
}

function queryJson(sql) {
  const result = execFileSync(
    process.env.COMMERCE_PSQL,
    [
      "-h",
      "127.0.0.1",
      "-p",
      process.env.COMMERCE_PG_PORT,
      "-d",
      "postgres",
      "-XqAt",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    {
      encoding: "utf8",
      input: sql,
    },
  );
  return JSON.parse(result);
}

function effects() {
  return queryJson(`
    select json_build_object(
      'intents', (select count(*) from public.commerce_intents where channel='website'),
      'holds', (select count(*) from public.stock_reservations where variant_id='${variant}' and state='active'),
      'attempts', (select count(*) from public.payment_attempts),
      'orders', (select count(*) from public.orders where source='website'),
      'payments', (select count(*) from public.order_payments),
      'draft_events', (select count(*) from public.commerce_outbox where effect_type='document.create' and aggregate_type='order'),
      'stock', (select stock_qty from public.product_variants where id='${variant}'),
      'policy_audits', (select count(*) from public.audit_events where action='website_test_payment_policy_published')
    );`);
}

try {
  const [ceo, admin, guest, customer, worker] = await Promise.all(
    [actors.ceo, actors.admin, null, actors.customer, actors.worker].map(
      client,
    ),
  );
  const configure = {
    expected_revision: 0,
    paused: false,
    requested_methods: ["credit_card"],
    max_card_installments: 3,
  };
  const initial = await json(await admin.get(settingsPath), 200);
  assert(initial.publication.paused);
  assert.deepEqual(initial.effective_methods, []);
  assert.equal(JSON.stringify(initial).includes("merchant_ref"), false);
  await json(await admin.post(settingsPath, { data: configure }), 403);
  await json(await worker.get(settingsPath), 403);
  await json(
    await ceo.post(settingsPath, { data: { ...configure, verified: true } }),
    400,
  );
  await json(
    await ceo.post(settingsPath, {
      data: { ...configure, requested_methods: ["apple_pay"] },
    }),
    400,
  );
  await json(
    await ceo.post(settingsPath, {
      data: configure,
      headers: { origin: "https://invalid.example" },
    }),
    403,
  );
  const cart = {
    locale: "en",
    items: [{ product_id: product, variant_id: variant, quantity: 1 }],
  };
  const checkout = {
    locale: "en",
    idempotency_key: randomUUID(),
    expected_policy_revision: 1,
    items: [{ variant_id: variant, quantity: 1 }],
    customer_snapshot: {
      name: "Synthetic buyer",
      email: "buyer@example.invalid",
    },
  };
  assert.deepEqual(
    await json(await guest.post(eligibilityPath, { data: cart }), 200),
    { eligible: false },
  );
  await json(await guest.post(checkoutPath, { data: checkout }), 503);
  const empty = {
    intents: 0,
    holds: 0,
    attempts: 0,
    orders: 0,
    payments: 0,
    draft_events: 0,
    stock: 30,
    policy_audits: 0,
  };
  assert.deepEqual(effects(), empty);

  const active = await json(
    await ceo.post(settingsPath, { data: configure }),
    200,
  );
  assert.equal(active.publication.revision, 1);
  assert.deepEqual(active.card_installments, [1, 2, 3]);
  assert.deepEqual(
    (await json(await admin.get(settingsPath), 200)).publication,
    active.publication,
  );
  assert.equal(
    (await json(await ceo.post(settingsPath, { data: configure }), 409)).code,
    "revision_conflict",
  );
  assert.equal(
    (await json(await worker.post(eligibilityPath, { data: cart }), 200))
      .eligible,
    false,
  );
  assert.equal(
    (await json(await guest.post(eligibilityPath, { data: cart }), 200))
      .policy_revision,
    1,
  );
  assert.equal(
    (
      await json(
        await guest.post(checkoutPath, {
          data: { ...checkout, expected_policy_revision: 0 },
        }),
        409,
      )
    ).code,
    "checkout_review_required",
  );
  assert.deepEqual(effects(), { ...empty, policy_audits: 1 });

  const scenarios = [];
  for (const [shopper, locale, baseAgorot, payableAgorot] of [
    [guest, "en", 12000, 10800],
    [customer, "he", 11000, 9900],
  ]) {
    const payload = { ...checkout, locale, idempotency_key: randomUUID() };
    const reservation = await json(
      await shopper.post(checkoutPath, { data: payload }),
      200,
    );
    assert.equal(reservation.intent.total_agorot, payableAgorot);
    assert.equal(reservation.items[0].unit_price_agorot, baseAgorot);
    assert.equal(
      reservation.items[0].discount_agorot,
      baseAgorot - payableAgorot,
    );
    assert.equal(
      reservation.items[0].vat_agorot + reservation.items[0].net_agorot,
      payableAgorot,
    );
    const replay = await json(
      await shopper.post(checkoutPath, { data: payload }),
      200,
    );
    assert.equal(reservation.intent.id, replay.intent.id);
    assert.equal(replay.replayed, true);
    const statusPath = `/api/commerce/intents/${reservation.intent.id}`;
    const before = await json(await shopper.get(statusPath), 200);
    assert.deepEqual(before.collection.methods, ["credit_card"]);
    assert.equal(before.intent.remaining_agorot, payableAgorot);
    const input = {
      intent_id: reservation.intent.id,
      method: "credit_card",
      installments: 3,
      locale,
      idempotency_key: randomUUID(),
      expected_policy_revision: 1,
      expected_intent_revision: before.intent.revision,
      amount_agorot: payableAgorot,
    };
    await json(
      await shopper.post(attemptsPath, {
        data: { ...input, method: "bit", installments: 1 },
      }),
      409,
    );
    await json(
      await shopper.post(attemptsPath, { data: { ...input, installments: 4 } }),
      409,
    );
    await json(
      await shopper.post(attemptsPath, {
        data: { ...input, amount_agorot: baseAgorot },
      }),
      409,
    );
    const started = await json(
      await shopper.post(attemptsPath, { data: input }),
      200,
    );
    assert.equal(new URL(started.redirect_url).pathname, reservation.next_url);
    scenarios.push({ shopper, statusPath, input, started });
  }
  assert.deepEqual(effects(), {
    ...empty,
    intents: 2,
    holds: 2,
    attempts: 2,
    policy_audits: 1,
  });

  const paused = await json(
    await ceo.post(settingsPath, {
      data: { ...configure, expected_revision: 1, paused: true },
    }),
    200,
  );
  assert.equal(paused.publication.revision, 2);
  assert.deepEqual(paused.effective_methods, []);
  for (const { shopper, statusPath, input, started } of scenarios) {
    const blocked = await json(
      await shopper.post(attemptsPath, { data: input }),
      503,
    );
    assert.equal(blocked.redirect_url, undefined);
    const pending = await json(await shopper.get(statusPath), 200);
    assert.equal(pending.collection.can_start, false);
    assert.equal(pending.attempts[0].state, "pending");

    const notification = JSON.stringify({
      attempt_reference: started.attempt_id,
      state: "captured",
    });
    const signature = createHmac(
      "sha256",
      process.env.COMMERCE_MOCK_WEBHOOK_SECRET,
    )
      .update(notification)
      .digest("hex");
    await json(
      await guest.post("/api/commerce/webhooks/mock", {
        data: notification,
        headers: { "x-mock-signature": "invalid" },
      }),
      401,
    );
    for (let retry = 0; retry < 2; retry++) {
      await json(
        await guest.post("/api/commerce/webhooks/mock", {
          data: notification,
          headers: { "x-mock-signature": signature },
        }),
        202,
      );
    }
    assert.equal(
      (await json(await shopper.get(statusPath), 200)).attempts[0].state,
      "pending",
    );
    const work = await json(
      await guest.get("/api/commerce/jobs", {
        headers: {
          authorization: `Bearer ${process.env.COMMERCE_JOB_AUTH_SECRET}`,
        },
      }),
      200,
    );
    assert(work.completed >= 1, JSON.stringify(work));
    const paid = await json(await shopper.get(statusPath), 200);
    assert.equal(paid.intent.status, "paid");
    assert.equal(paid.intent.remaining_agorot, 0);
    assert(paid.intent.order_number);
  }
  assert.deepEqual(effects(), {
    ...empty,
    intents: 2,
    attempts: 2,
    orders: 2,
    payments: 2,
    draft_events: 2,
    stock: 28,
    policy_audits: 2,
  });
  assert.deepEqual(
    queryJson(`
    select json_agg(json_build_object('order', (o.total*100)::bigint,
      'payment', (op.amount*100)::bigint, 'attempt', pa.amount_agorot)
      order by o.total)
    from public.orders o join public.order_payments op on op.order_id=o.id
    join public.payment_attempts pa on pa.id=op.commerce_attempt_id where o.source='website';
  `),
    [
      { order: 9900, payment: 9900, attempt: 9900 },
      { order: 10800, payment: 10800, attempt: 10800 },
    ],
  );
  console.log(
    "PASS actual management and checkout APIs, signed mock webhooks, worker settlement and exactly-once stock/order effects after pause",
  );

  const refundPath = "/api/management/commerce/refunds";
  for (const [scenario, amount, finalState] of [
    [scenarios[0], 10800, "refunded"],
    [scenarios[1], 3000, "partially_refunded"],
  ]) {
    const payload = {
      attempt_id: scenario.started.attempt_id,
      amount_agorot: amount,
      reason: "Synthetic pricing rehearsal",
      idempotency_key: randomUUID(),
    };
    await json(await admin.post(refundPath, { data: payload }), 403);
    await json(
      await ceo.post(refundPath, {
        data: { ...payload, amount_agorot: scenario.input.amount_agorot + 1 },
      }),
      409,
    );
    const refund = await json(
      await ceo.post(refundPath, { data: payload }),
      200,
    );
    assert.equal(refund.state, "succeeded");
    const replay = await json(
      await ceo.post(refundPath, { data: payload }),
      200,
    );
    assert.equal(replay.refund_id, refund.refund_id);
    assert.equal(replay.replayed, true);
    const status = await json(
      await scenario.shopper.get(scenario.statusPath),
      200,
    );
    assert.equal(status.attempts[0].state, finalState);
    assert.equal(status.collection.can_start, false);
  }
  assert.deepEqual(
    queryJson(`select json_agg(amount_agorot order by amount_agorot)
    from public.payment_refunds where state='succeeded';`),
    [3000, 10800],
  );
  assert.equal(effects().stock, 28);
  console.log(
    "PASS promoted totals match the reservations, payment attempts, and orders, and bound exact full/partial mock refunds",
  );

  if (process.env.PAYMENT_REVIEW_BROWSER !== "1") {
    console.log(
      "SKIP browser workspace review (PAYMENT_REVIEW_BROWSER=1 enables it)",
    );
  } else {
    const browser = await chromium.launch();
    try {
      for (const [locale, width, name] of [
        ["en", 1440, "Online payments"],
        ["he", 320, "תשלומים מקוונים"],
      ]) {
        const context = await browser.newContext({
          viewport: { width, height: 860 },
          reducedMotion: "reduce",
          storageState: await ceo.storageState(),
        });
        try {
          const page = await context.newPage();
          await page.goto(new URL(`/${locale}/admin/settings`, base).href, {
            waitUntil: "domcontentloaded",
            timeout: 60_000,
          });
          await page.getByRole("link", { name, exact: true }).click();
          await expect(page).toHaveURL(/\/admin\/integrations#payments$/, {
            timeout: 20000,
          });
          const title = page.locator("#payments");
          await expect(title).toBeFocused({ timeout: 20_000 });
          const card = page.locator("section").filter({ has: title }).last();
          const edit = card.getByRole("button", {
            name: /Edit test methods|עריכת אמצעי תשלום לבדיקה/,
          });
          await edit.click();
          await card
            .getByRole("checkbox", { name: "bit", exact: true })
            .check();
          await card
            .getByRole("button", { name: /Review changes|בדיקת השינויים/ })
            .click();
          await expect(page.getByRole("dialog")).toContainText("bit");
          await page.keyboard.press("Escape");
          await expect(page.getByRole("dialog")).toHaveCount(0);
          await expect(
            card.getByRole("checkbox", { name: "bit", exact: true }),
          ).toBeChecked();
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          );
          const violations = (
            await new AxeBuilder({ page })
              .include("[data-website-payment-settings]")
              .analyze()
          ).violations;
          assert.deepEqual(
            violations.map(({ id }) => id),
            [],
          );
          if (process.env.COMMERCE_OUTPUT_DIR) {
            await mkdir(process.env.COMMERCE_OUTPUT_DIR, { recursive: true });
            await page.screenshot({
              path: path.join(
                process.env.COMMERCE_OUTPUT_DIR,
                `ceo-payments-${locale}-${width}.png`,
              ),
            });
          }
          if (locale === "en") {
            await card.getByRole("button", { name: "Review changes" }).click();
            await page
              .getByRole("dialog")
              .getByRole("button", { name: "Publish settings" })
              .click();
            await expect(
              card.getByText("Payment settings published."),
            ).toBeVisible();
            const published = await json(await admin.get(settingsPath), 200);
            assert.deepEqual(published.effective_methods, [
              "credit_card",
              "bit",
            ]);

            // Drop the acknowledgement after the actual write. The browser
            // must verify the published revision before accepting it.
            await page.route(`**${settingsPath}`, async (route) => {
              if (route.request().method() !== "POST") return route.continue();
              await route.fetch();
              return route.abort();
            });
            await card
              .getByRole("button", { name: "Pause new payments" })
              .click();
            await page
              .getByRole("dialog")
              .getByRole("button", { name: "Pause checkout" })
              .click();
            await expect(
              card.getByText(/publication result is unknown/),
            ).toBeVisible();
            await card
              .getByRole("button", { name: "Refresh", exact: true })
              .click();
            await expect(
              card.getByText("Payment settings published."),
            ).toBeVisible();
            const verified = await json(await admin.get(settingsPath), 200);
            assert.equal(
              verified.publication.revision,
              published.publication.revision + 1,
            );
            assert.equal(verified.publication.paused, true);
            assert.equal(effects().policy_audits, 4);
          }
        } finally {
          await context.close();
        }
      }
      console.log(
        "PASS bilingual CEO Settings links, focus and draft with Chromium, plus live mock policy publication and lost pause acknowledgement recovery",
      );
    } finally {
      await browser.close();
    }
  }
} finally {
  await Promise.all(clients.map((context) => context.dispose()));
}
