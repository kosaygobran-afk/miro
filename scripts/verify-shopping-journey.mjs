import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chromium, expect } from "@playwright/test";

const base = process.env.COMMERCE_NEXT_URL;
const fixture = process.env.COMMERCE_FIXTURE_URL;
const actors = JSON.parse(process.env.COMMERCE_TEST_ACTORS || "{}");
const productId = "00000000-0000-4000-8000-000000008011";
const defaultVariant = "00000000-0000-4000-8000-000000008021";
const alternateVariant = "00000000-0000-4000-8000-000000008022";
const optionalOfferId = "00000000-0000-4000-8000-000000008031";
const password = "Synthetic-Shopping-Only!";

if (!base || !fixture || !actors.customer || !actors.worker || !actors.admin)
  throw new Error("Shopping acceptance requires the isolated app and actors");

const rejectedOrigin = await fetch(`${fixture}/fixture/health`, {
  headers: { origin: "http://127.0.0.1:1" },
});
assert.equal(rejectedOrigin.status, 403);
const acceptedOrigin = await fetch(`${fixture}/fixture/health`, {
  headers: { origin: base },
});
assert.equal(acceptedOrigin.status, 200);
assert.equal(acceptedOrigin.headers.get("access-control-allow-origin"), base);

function sqlJson(sql) {
  const result = spawnSync(
    process.env.COMMERCE_PSQL,
    [
      "-h",
      "127.0.0.1",
      "-p",
      process.env.COMMERCE_PG_PORT,
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-q",
      "-A",
      "-t",
    ],
    { input: sql, encoding: "utf8", timeout: 15_000 },
  );
  if (result.status !== 0)
    throw new Error(result.stderr || "Fixture SQL failed");
  return JSON.parse(result.stdout.trim() || "null");
}

function sqlText(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function requestRecord(id) {
  return (
    sqlJson(`
    select coalesce(json_agg(row_to_json(r)), '[]'::json)::text
    from (
      select id, customer_id, name, email, locale, source, status,
        checkout_payload_hash, metadata,
        (select count(*) from public.audit_events a
          where a.entity_type='service_request' and a.entity_id=sr.id
            and a.action='service_request_created') as audit_count
      from public.service_requests sr where id=${sqlText(id)}::uuid
    ) r;
  `)[0] ?? null
  );
}

function accountCartLines(ownerId) {
  return (
    sqlJson(`
    select coalesce(lines, '{}'::jsonb)::text
    from public.customer_carts where user_id=${sqlText(ownerId)}::uuid;
  `) ?? {}
  );
}

function accountHasWishlist(ownerId) {
  return (
    sqlJson(`
    select to_jsonb(exists(select 1 from public.saved_products
      where user_id=${sqlText(ownerId)}::uuid and product_id=${sqlText(productId)}::uuid))::text;
  `) === true
  );
}

async function waitFor(predicate, description) {
  await expect
    .poll(predicate, { message: description, timeout: 20_000 })
    .toBe(true);
}

async function waitForSettledRoute(page) {
  await expect(page.locator("html")).toHaveAttribute(
    "data-motion-ready",
    "true",
  );
  await expect(page.locator('[data-route-loading="true"]')).toHaveCount(0);
}

async function expectCheckout(page, locale, emptyCheckout = false) {
  const headings =
    locale === "en"
      ? { request: "Checkout request", empty: "Your cart is empty" }
      : { request: "בקשת הזמנה", empty: "סל הקניות ריק" };
  const checkout = page.locator(
    '.sf-checkout-page:not([data-route-loading="true"])',
  );
  await expect(
    checkout.getByRole("heading", {
      name: emptyCheckout ? headings.empty : headings.request,
    }),
  ).toBeVisible();
  await waitForSettledRoute(page);
}

async function browseAndAdd(page, locale, variantId) {
  const english = locale === "en";
  const productName = english ? "Review camera" : "מצלמת בדיקה";
  const categoryName = english ? "Shopping review" : "בדיקת חנות";
  const searchTerm = english ? "Review camera" : "מצלמת בדיקה";

  await page.goto(`${base}/${locale}`, { waitUntil: "domcontentloaded" });
  await waitForSettledRoute(page);
  const search = page.getByRole("searchbox", {
    name: english
      ? "Search products or categories"
      : "חיפוש מוצרים או קטגוריות",
  });
  await expect(search).toBeVisible();
  await search.fill(searchTerm);
  await expect(
    page.locator("#store-items .sf-catalog-summary [data-count-target]"),
  ).toHaveAttribute("data-count-target", "1");
  await expect(
    page
      .locator('#store-items .sf-catalog-grid a[href*="/review-camera"]')
      .first(),
  ).toBeVisible();
  const filteredCards = await page
    .locator("#store-items .sf-catalog-grid > article")
    .evaluateAll((cards) => cards.map((card) => card.textContent?.trim()));
  assert.equal(
    filteredCards.length,
    1,
    JSON.stringify({ locale, searchTerm, filteredCards }),
  );

  const categoryHref = `/${locale}/store/shopping-review`;
  await page.locator(`a[href="${categoryHref}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`${locale}/store/shopping-review`));
  await expect(page.locator("h1")).toHaveText(categoryName);
  await waitForSettledRoute(page);
  await page.locator('a[href*="/review-camera"]').first().click();
  await expect(page).toHaveURL(new RegExp(`${locale}/store/.*/review-camera`));
  await expect(page.getByRole("heading", { name: productName })).toBeVisible();
  await waitForSettledRoute(page);

  const variant = page.locator(`input[type="radio"][value="${variantId}"]`);
  await variant.focus();
  await variant.press("Space");
  await expect(variant).toBeChecked();
  const option = page.locator(
    `input[name="product-option-complementary"][value="${optionalOfferId}"]`,
  );
  await expect(option).toBeVisible();
  await option.check();

  const save = page.locator(".sf-detail-purchase .sf-wishlist-button");
  if ((await save.getAttribute("aria-pressed")) !== "true") await save.click();
  await expect(save).toHaveAttribute("aria-pressed", "true");

  await page.locator(".sf-detail-purchase button.sf-add-cart-button").click();
  await expect(page.locator(".sf-cart-quantity")).toBeVisible();
  await page.goto(`${base}/${locale}/cart`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: productName })).toBeVisible();
  await expect(
    page.getByText(english ? "Camera mount" : "מתאם חיבור"),
  ).toBeVisible();
  await waitForSettledRoute(page);
}

async function signIn(page, locale, actor, { emptyCheckout = false } = {}) {
  const authTrace = [];
  const failures = [];
  page.on("request", (request) => {
    if (request.url().includes("/auth/v1/"))
      authTrace.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  page.on("response", (response) => {
    if (response.url().includes("/auth/v1/"))
      authTrace.push(
        `${response.status()} ${new URL(response.url()).pathname}`,
      );
  });
  page.on("requestfailed", (request) => {
    if (request.url().includes("/auth/v1/"))
      failures.push(
        `${new URL(request.url()).pathname}: ${request.failure()?.errorText}`,
      );
  });
  page.on("console", (message) => {
    if (message.type() === "error") failures.push(message.text());
  });
  await page.goto(`${base}/${locale}/login?next=checkout`, {
    waitUntil: "domcontentloaded",
  });
  await waitForSettledRoute(page);
  await page.locator('input[name="email"]').fill(actor.email);
  await page.locator('input[name="password"]').fill(password);
  const formState = await page.evaluate(() => {
    const form = document.querySelector('form:has(input[name="password"])');
    const values = form ? new FormData(form) : null;
    return {
      emailPresent: Boolean(values?.get("email")),
      passwordLength: String(values?.get("password") ?? "").length,
      fields: Array.from(form?.querySelectorAll("input") ?? []).map(
        (input) => ({
          name: input.name,
          type: input.type,
          disabled: input.disabled,
          valueLength: input.value.length,
        }),
      ),
    };
  });
  await page
    .locator('form:has(input[name="password"]) button[type="submit"]')
    .click();
  const target =
    actor === actors.admin ? `/${locale}/admin` : `/${locale}/checkout`;
  try {
    await page.waitForURL((url) => url.pathname === target, {
      timeout: 12_000,
    });
  } catch {
    const status = await page
      .locator('[role="status"]')
      .allTextContents()
      .catch(() => []);
    throw new Error(
      `Synthetic sign-in did not redirect; page=${new URL(page.url()).pathname}; status=${status.join(" | ")}; form=${JSON.stringify(formState)}; auth=${authTrace.join(", ")}; errors=${failures.join(" | ")}`,
    );
  }
  if (actor.id !== actors.admin.id)
    await expectCheckout(page, locale, emptyCheckout);
}

async function fillCheckout(page, locale, { name, email, phone, delivery }) {
  const labels =
    locale === "en"
      ? {
          name: "Full name",
          email: "Email",
          phone: "Phone",
          fulfillment: "How would you like to receive your order?",
          address: "Street address",
          city: "City",
          postalCode: "Postal code",
          submit: "Send checkout request",
        }
      : {
          name: "שם מלא",
          email: "דוא״ל",
          phone: "טלפון",
          fulfillment: "איך תרצו לקבל את ההזמנה?",
          address: "כתובת רחוב",
          city: "עיר",
          postalCode: "מיקוד",
          submit: "שליחת בקשת ההזמנה",
        };
  await page.getByLabel(labels.name).fill(name);
  await page.getByLabel(labels.email).fill(email);
  await page.getByLabel(labels.phone).fill(phone);
  await page
    .getByLabel(labels.fulfillment)
    .selectOption(delivery ? "delivery" : "pickup");
  if (delivery) {
    await page.getByLabel(labels.address).fill("12 Synthetic Street");
    await page.getByLabel(labels.city).fill("Example City");
    await page.getByLabel(labels.postalCode).fill("0000000");
  }
  return labels.submit;
}

async function submitCheckout(
  page,
  locale,
  payload,
  { loseFirstResponse = false } = {},
) {
  if (new URL(page.url()).pathname.endsWith("/cart")) {
    await page
      .getByRole("link", {
        name: locale === "en" ? "Continue to checkout" : "המשך לקופה",
      })
      .click();
    await page.waitForURL((url) => url.pathname === `/${locale}/checkout`);
  }
  await expectCheckout(page, locale);
  const submitLabel = await fillCheckout(page, locale, payload);
  if (loseFirstResponse) {
    let first = true;
    await page.route("**/api/enquiries", async (route) => {
      const response = await route.fetch();
      if (first) {
        first = false;
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ ok: false, code: "unavailable" }),
        });
      } else {
        await route.fulfill({ response });
      }
    });
    await page.getByRole("button", { name: submitLabel }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByRole("button", { name: submitLabel }).click();
  } else {
    await page.getByRole("button", { name: submitLabel }).click();
  }
  await expect(
    page.getByRole("heading", {
      name: locale === "en" ? "Your request was received" : "הבקשה התקבלה",
    }),
  ).toBeVisible({ timeout: 30_000 });
  const reference = await page
    .locator(".sf-checkout-success bdi")
    .textContent();
  assert.ok(reference, "the success screen must show the recorded request id");
  return reference.trim();
}

async function directRequestRows(actor) {
  const response = await fetch(
    `${fixture}/rest/v1/service_requests?select=id,customer_id,source`,
    {
      headers: {
        apikey: process.env.COMMERCE_TEST_PUBLISHABLE_KEY,
        authorization: `Bearer ${actor.token}`,
      },
    },
  );
  const body = await response.text();
  assert.equal(response.status, 200, body);
  return JSON.parse(body);
}

const browser = await chromium.launch({ headless: true });
const pageErrors = [];
try {
  const guestContext = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 1000 },
    extraHTTPHeaders: { "x-vercel-forwarded-for": "198.51.100.11" },
  });
  const guest = await guestContext.newPage();
  guest.on("pageerror", (error) => pageErrors.push(error.message));
  await browseAndAdd(guest, "he", alternateVariant);
  const staleBody = {
    name: "Synthetic stale guest",
    email: "stale-guest@local.test",
    phone: "0500000000",
    message: "Stale fixture line",
    locale: "he",
    source: "checkout_page",
    fulfillment: "pickup",
    submissionId: "00000000-0000-4000-8000-000000008091",
    cart: [
      {
        productId: "00000000-0000-4000-8000-000000008099",
        variantId: defaultVariant,
        slug: "missing-product",
        name: "Missing fixture product",
        unitPrice: 1,
        quantity: 1,
      },
    ],
  };
  const stale = await guest.evaluate(async (data) => {
    const response = await fetch("/api/enquiries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    return { status: response.status, body: await response.json() };
  }, staleBody);
  assert.equal(stale.status, 409, JSON.stringify(stale.body));
  assert.equal(stale.body.code, "cart_changed");
  assert.equal(requestRecord(staleBody.submissionId), null);

  const changedPriceBody = {
    ...staleBody,
    name: "Synthetic changed price",
    email: "changed-price@local.test",
    submissionId: "00000000-0000-4000-8000-000000008093",
    cart: [
      {
        productId,
        variantId: alternateVariant,
        slug: "review-camera",
        name: "מצלמת בדיקה",
        unitPrice: 121.5,
        quantity: 1,
      },
    ],
  };
  sqlJson(
    `update public.product_variants set price_override=150.00 where id=${sqlText(alternateVariant)}::uuid;`,
  );
  const changedPrice = await guest.evaluate(async (data) => {
    const response = await fetch("/api/enquiries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    return { status: response.status, body: await response.json() };
  }, changedPriceBody);
  assert.equal(changedPrice.status, 200, JSON.stringify(changedPrice.body));
  const changedPriceRecord = requestRecord(changedPriceBody.submissionId);
  assert.equal(changedPriceRecord.customer_id, null);
  assert.equal(changedPriceRecord.audit_count, 1);
  assert.equal(
    changedPriceRecord.metadata.checkout.cart[0].unitPrice,
    135,
    "a stale client estimate must not replace the current server price",
  );
  sqlJson(
    `update public.product_variants set price_override=135.00 where id=${sqlText(alternateVariant)}::uuid;`,
  );

  const changedStockBody = {
    ...staleBody,
    name: "Synthetic changed stock",
    email: "changed-stock@local.test",
    submissionId: "00000000-0000-4000-8000-000000008094",
    cart: [
      {
        productId,
        variantId: defaultVariant,
        slug: "review-camera",
        name: "מצלמת בדיקה",
        unitPrice: 108,
        quantity: 1,
      },
    ],
  };
  sqlJson(
    `update public.product_variants set stock_qty=0 where id=${sqlText(defaultVariant)}::uuid;`,
  );
  const changedStock = await guest.evaluate(async (data) => {
    const response = await fetch("/api/enquiries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    return { status: response.status, body: await response.json() };
  }, changedStockBody);
  assert.equal(changedStock.status, 409, JSON.stringify(changedStock.body));
  assert.equal(changedStock.body.code, "cart_changed");
  assert.equal(requestRecord(changedStockBody.submissionId), null);
  sqlJson(
    `update public.product_variants set stock_qty=30 where id=${sqlText(defaultVariant)}::uuid;`,
  );

  const guestId = await submitCheckout(guest, "he", {
    name: "Synthetic Guest HE",
    email: "guest-he@local.test",
    phone: "0500000001",
    delivery: false,
  });
  const guestRecord = requestRecord(guestId);
  assert.equal(guestRecord.customer_id, null);
  assert.equal(guestRecord.locale, "he");
  assert.equal(guestRecord.source, "checkout_page");
  assert.equal(guestRecord.audit_count, 1);
  assert.equal(guestRecord.metadata.checkout.payment_collected, false);
  assert.equal(guestRecord.metadata.checkout.cart[0].unitPrice, 121.5);
  assert.equal(guestRecord.metadata.checkout.cart[1].unitPrice, 22.5);
  await browseAndAdd(guest, "en", defaultVariant);
  const guestEnglishId = await submitCheckout(guest, "en", {
    name: "Synthetic Guest EN",
    email: "guest-en@local.test",
    phone: "0500000005",
    delivery: false,
  });
  assert.equal(requestRecord(guestEnglishId).customer_id, null);
  assert.equal(requestRecord(guestEnglishId).locale, "en");
  assert.equal(
    requestRecord(guestEnglishId).metadata.checkout.cart[0].unitPrice,
    108,
  );
  await guestContext.close();
  process.stdout.write(
    `PASS Hebrew/English guest storefront, changed price and stale stock → ${guestId}, ${guestEnglishId}\n`,
  );

  const customerContext = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 1000 },
    extraHTTPHeaders: { "x-vercel-forwarded-for": "198.51.100.12" },
  });
  const customer = await customerContext.newPage();
  customer.on("pageerror", (error) => pageErrors.push(error.message));
  const shoppingWriteResponses = [];
  await customer.route("**/api/account/shopping", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const request = route.request().postDataJSON() ?? {};
    const response = await route.fetch();
    const bodyText = await response.text();
    const body = JSON.parse(bodyText || "{}");
    const line = request.operation?.data?.cart?.[0] ?? {};
    shoppingWriteResponses.push(
      JSON.stringify({
        status: response.status(),
        code: body.error ?? body.code ?? null,
        operation: request.operation?.action,
        cartCount: request.operation?.data?.cart?.length,
        lineFields: Object.keys(line),
        line: {
          productId: line.productId,
          variantId: line.variantId,
          slug: line.slug,
          category: line.category,
          quantity: line.quantity,
          imageUrl: line.imageUrl,
          lineId: line.lineId,
          optionalOfferFields: Object.keys(line.optionalOffers?.[0] ?? {}),
        },
      }),
    );
    await route.fulfill({ response, body: bodyText });
  });
  await browseAndAdd(customer, "en", alternateVariant);
  await customer.evaluate(() => {
    const key = "miro-cart-v1";
    const cart = JSON.parse(localStorage.getItem(key) || "[]");
    cart[0].unitPrice = 0.01;
    localStorage.setItem(key, JSON.stringify(cart));
    window.dispatchEvent(new StorageEvent("storage", { key }));
  }, productId);
  await signIn(customer, "en", actors.customer);
  try {
    await waitFor(
      () => Object.keys(accountCartLines(actors.customer.id)).length === 1,
      "guest cart import must be persisted to the account",
    );
  } catch (error) {
    throw new Error(
      `${error.message}; account API writes=${shoppingWriteResponses.join(" | ")}`,
    );
  }
  assert.equal(accountHasWishlist(actors.customer.id), true);
  const importedLine = Object.values(accountCartLines(actors.customer.id))[0];
  assert.equal(importedLine.productId, productId);
  assert.equal(
    importedLine.unitPrice,
    0.01,
    "the fixture must include a forged display estimate",
  );

  const secondSession = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 1000 },
    extraHTTPHeaders: { "x-vercel-forwarded-for": "198.51.100.13" },
  });
  const secondCustomer = await secondSession.newPage();
  secondCustomer.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(secondCustomer, "en", actors.customer);
  await secondCustomer.goto(`${base}/en/cart`, {
    waitUntil: "domcontentloaded",
  });
  await expect(
    secondCustomer.getByRole("heading", { name: "Review camera" }),
  ).toBeVisible();
  await expect(secondCustomer.getByText("Camera mount")).toBeVisible();

  const customerRequestId = await submitCheckout(
    secondCustomer,
    "en",
    {
      name: "Fixture Customer",
      email: actors.customer.email,
      phone: "0500000002",
      delivery: true,
    },
    { loseFirstResponse: true },
  );
  const customerRecord = requestRecord(customerRequestId);
  assert.equal(customerRecord.customer_id, actors.customer.id);
  assert.equal(customerRecord.locale, "en");
  assert.equal(customerRecord.audit_count, 1);
  assert.equal(customerRecord.metadata.checkout.payment_collected, false);
  assert.equal(
    customerRecord.metadata.checkout.shipping.address,
    "12 Synthetic Street",
  );
  assert.equal(customerRecord.metadata.checkout.cart[0].unitPrice, 121.5);
  assert.equal(customerRecord.metadata.checkout.cart[1].unitPrice, 22.5);
  await waitFor(
    () => Object.keys(accountCartLines(actors.customer.id)).length === 0,
    "a successful checkout clears the persisted customer cart",
  );
  await browseAndAdd(secondCustomer, "he", defaultVariant);
  const customerHebrewId = await submitCheckout(secondCustomer, "he", {
    name: "Fixture Customer HE",
    email: actors.customer.email,
    phone: "0500000006",
    delivery: false,
  });
  assert.equal(requestRecord(customerHebrewId).customer_id, actors.customer.id);
  assert.equal(requestRecord(customerHebrewId).locale, "he");
  assert.equal(
    requestRecord(customerHebrewId).metadata.checkout.cart[0].unitPrice,
    108,
  );
  const customerRequestCount = sqlJson(
    `select count(*) from public.service_requests where customer_id=${sqlText(actors.customer.id)}::uuid and source='checkout_page';`,
  );
  assert.equal(
    customerRequestCount,
    2,
    "lost response retry must not create a duplicate request",
  );
  assert.equal(
    (await directRequestRows(actors.customer)).every(
      (row) => row.customer_id === actors.customer.id,
    ),
    true,
  );
  assert.equal(
    (await directRequestRows(actors.worker)).some(
      (row) => row.id === customerRequestId,
    ),
    false,
  );
  const otherContext = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-vercel-forwarded-for": "198.51.100.16" },
  });
  const other = await otherContext.newPage();
  other.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(other, "en", actors.other, { emptyCheckout: true });
  const isolatedShopping = await other.evaluate(async () => {
    const response = await fetch("/api/account/shopping", {
      cache: "no-store",
    });
    return { status: response.status, body: await response.json() };
  });
  assert.equal(isolatedShopping.status, 200);
  assert.equal(isolatedShopping.body.account.id, actors.other.id);
  assert.deepEqual(isolatedShopping.body.data.cart, []);
  assert.deepEqual(isolatedShopping.body.data.wishlist, []);
  assert.deepEqual(await directRequestRows(actors.other), []);
  await otherContext.close();
  await secondSession.close();
  await customerContext.close();
  process.stdout.write(
    `PASS Hebrew/English customer import, second-session sync and idempotent retry → ${customerRequestId}, ${customerHebrewId}\n`,
  );

  const workerContext = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 1000 },
    extraHTTPHeaders: { "x-vercel-forwarded-for": "198.51.100.14" },
  });
  const worker = await workerContext.newPage();
  worker.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(worker, "he", actors.worker, { emptyCheckout: true });
  await browseAndAdd(worker, "he", defaultVariant);
  const workerId = await submitCheckout(worker, "he", {
    name: "Fixture Worker",
    email: actors.worker.email,
    phone: "0500000003",
    delivery: false,
  });
  const workerRecord = requestRecord(workerId);
  assert.equal(workerRecord.customer_id, actors.worker.id);
  assert.equal(workerRecord.locale, "he");
  assert.equal(workerRecord.metadata.checkout.cart[0].unitPrice, 81);
  assert.equal(workerRecord.metadata.checkout.cart[1].unitPrice, 18);
  assert.equal(workerRecord.metadata.checkout.payment_collected, false);
  assert.equal(
    (await directRequestRows(actors.worker)).some((row) => row.id === workerId),
    true,
  );
  assert.equal(
    (await directRequestRows(actors.customer)).some(
      (row) => row.id === workerId,
    ),
    false,
  );
  await waitFor(
    () => Object.keys(accountCartLines(actors.worker.id)).length === 0,
    "a successful worker checkout clears the persisted account cart",
  );

  await worker.goto(`${base}/en`, { waitUntil: "domcontentloaded" });
  await browseAndAdd(worker, "en", defaultVariant);
  const workerEnglishId = await submitCheckout(worker, "en", {
    name: "Fixture Worker EN",
    email: actors.worker.email,
    phone: "0500000004",
    delivery: false,
  });
  assert.equal(requestRecord(workerEnglishId).locale, "en");
  assert.equal(
    requestRecord(workerEnglishId).metadata.checkout.cart[0].unitPrice,
    81,
  );
  await workerContext.close();
  process.stdout.write(
    `PASS Hebrew/English worker customer flow with authoritative role price → ${workerId}, ${workerEnglishId}\n`,
  );

  const adminContext = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 1000 },
    extraHTTPHeaders: { "x-vercel-forwarded-for": "198.51.100.15" },
  });
  const admin = await adminContext.newPage();
  admin.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(admin, "en", actors.admin);
  await admin.goto(`${base}/en/admin/requests?status=new`, {
    waitUntil: "domcontentloaded",
  });
  await waitForSettledRoute(admin);
  const managementResult = await admin.evaluate(async () => {
    const response = await fetch(
      "/api/management/requests?source=checkout_page&limit=100",
    );
    return { status: response.status, body: await response.json() };
  });
  assert.equal(
    managementResult.status,
    200,
    JSON.stringify(managementResult.body),
  );
  const managedIds = new Set(managementResult.body.rows.map((row) => row.id));
  for (const id of [
    guestId,
    guestEnglishId,
    customerRequestId,
    customerHebrewId,
    workerId,
    workerEnglishId,
  ])
    assert.ok(
      managedIds.has(id),
      `management queue is missing checkout request ${id}`,
    );
  await expect(
    admin.getByText("Fixture Customer", { exact: true }),
  ).toBeVisible();
  const patchResult = await admin.evaluate(async (id) => {
    const response = await fetch("/api/management/requests", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, status: "in_progress", assignedTo: null }),
    });
    return { status: response.status, body: await response.json() };
  }, customerRequestId);
  assert.equal(patchResult.status, 200, JSON.stringify(patchResult.body));
  assert.equal(requestRecord(customerRequestId).status, "in_progress");
  await adminContext.close();
  process.stdout.write("PASS management visibility and staff status update\n");

  const checkoutRequestIds = sqlJson(
    "select coalesce(json_agg(id), '[]'::json)::text from public.service_requests where source='checkout_page';",
  );
  assert.equal(checkoutRequestIds.length, 7);
  for (const id of checkoutRequestIds) {
    const record = requestRecord(id);
    assert.equal(record.audit_count, 1, `Checkout ${id} creation audit count`);
    assert.equal(record.metadata.checkout.payment_collected, false);
  }
  const paymentRecords = sqlJson(
    "select json_build_object('orders',(select count(*) from public.orders),'attempts',(select count(*) from public.payment_attempts))::text;",
  );
  assert.deepEqual(
    paymentRecords,
    { orders: 0, attempts: 0 },
    "request-only checkout must not create orders or payment attempts",
  );
  assert.deepEqual(
    pageErrors,
    [],
    `browser page errors: ${pageErrors.join(" | ")}`,
  );
  process.stdout.write(
    "PASS no payment collection; seven verified requests, audit events, no browser errors\n",
  );
} finally {
  await browser.close();
}
