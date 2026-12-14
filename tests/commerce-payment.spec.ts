import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const id = "10000000-0000-4000-8000-000000000011";
const other = "10000000-0000-4000-8000-000000000022";
const statusRoute = `**/api/commerce/intents/${id}`;

function paymentStatus() {
  return {
    intent: {
      id,
      status: "reserved",
      total_agorot: 38500,
      remaining_agorot: 38500,
      discount_agorot: 500,
      vat_agorot: 5872,
      revision: 1,
      channel: "website",
      read_only_expired: false,
      order_number: null as string | null,
      order_id: null as string | null,
      currency: "ILS",
      expires_at: "2099-12-13T10:00:00Z",
    },
    resume_pos_url: null,
    attempts: [] as {
      id: string;
      state: string;
      method: string;
      amount_agorot: number;
      idempotency_key: string;
    }[],
    items: [
      {
        line_no: 1,
        quantity: 1,
        gross_agorot: 38500,
        discount_agorot: 500,
        product_name_he: "מצלמה לבדיקת פריסה ".repeat(14),
        product_name_en: "Synthetic camera with a long product name ".repeat(8),
        sku_snapshot: "SIM-CAM/(01)-B",
      },
    ],
    collection: {
      can_start: true,
      provider: "MIRO test",
      test_mode: "mock",
      revision: 1,
      methods: ["credit_card", "bit"],
      card_installments: Array.from({ length: 12 }, (_, index) => index + 1),
      reason: "available",
    },
  };
}

for (const [locale, width, direction] of [
  ["en", 1440, "ltr"],
  ["he", 320, "rtl"],
] as const) {
  test(`${locale} payment review fits ${width}px and preserves native selection`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 840 });
    await page.route(statusRoute, (route) =>
      route.fulfill({ json: paymentStatus() }),
    );
    await page.goto(`/${locale}/pay/${id}`);
    const summary = page.locator("details").filter({ hasText: "SIM-CAM" });
    const installmentControl = page.getByRole("combobox", {
      name: /Installments|מספר תשלומים/,
    });
    await expect(installmentControl.locator("option")).toHaveCount(12);
    await expect(summary).toHaveJSProperty("open", width >= 960);
    if (width < 960) await summary.locator("summary").click();
    expect(
      await page
        .locator("main")
        .evaluate((entry) => getComputedStyle(entry).direction),
    ).toBe(direction);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await installmentControl.selectOption("12");
    const card = page.getByRole("radio", { name: /Credit card|כרטיס אשראי/ });
    await card.focus();
    await card.press("ArrowDown");
    await expect(
      page.getByRole("radio", { name: "bit", exact: true }),
    ).toBeChecked();
    await expect(installmentControl).toHaveCount(0);
    await page.setViewportSize({
      width: width >= 960 ? 390 : 1024,
      height: 840,
    });
    await expect(summary).toHaveJSProperty("open", true);
    await expect(
      page.getByRole("radio", { name: "bit", exact: true }),
    ).toBeFocused();
    await page
      .getByRole("radio", { name: "bit", exact: true })
      .press("ArrowUp");
    await expect(installmentControl).toHaveValue("1");
    await expect(
      page.getByRole("link", { name: /Back to store|חזרה לחנות/ }),
    ).toHaveAttribute("href", `/${locale}/store`);
    expect(
      (await new AxeBuilder({ page }).include("main").analyze()).violations,
    ).toEqual([]);
  });
}

for (const outcome of [
  "unavailable",
  "expired",
  "pending",
  "unknown",
  "exception",
  "paid",
] as const) {
  test(`${outcome} payment has one clear status and no provider action`, async ({
    page,
  }) => {
    const payload = paymentStatus();
    payload.collection.can_start = false;
    payload.collection.methods = [];
    payload.collection.card_installments = [];
    payload.collection.reason = "unavailable";
    const titles = {
      unavailable: "Online payment unavailable",
      expired: "Payment request expired",
      pending: "Checking your payment. Please do not pay again.",
      unknown: "We could not confirm the result. Please do not pay again.",
      exception: "We could not confirm the result. Please do not pay again.",
      paid: "Payment confirmed",
    };
    if (outcome === "expired" || outcome === "pending")
      payload.intent.read_only_expired = true;
    if (outcome === "pending" || outcome === "unknown")
      payload.attempts.push({
        id: other,
        state: outcome,
        method: "credit_card",
        amount_agorot: 38500,
        idempotency_key: "synthetic-only",
      });
    if (outcome === "exception") payload.intent.status = "exception";
    if (outcome === "paid")
      Object.assign(payload.intent, {
        status: "paid",
        order_id: other,
        order_number: "MIRO-TEST-01",
        remaining_agorot: 0,
      });
    await page.route(statusRoute, (route) => route.fulfill({ json: payload }));
    await page.goto(`/en/pay/${id}`);
    await expect(page.locator("main").getByRole("status")).toHaveText(
      titles[outcome],
    );
    await expect(page.getByRole("button", { name: /Continue to/ })).toHaveCount(
      0,
    );
    if (outcome === "paid")
      await expect(page.getByText("MIRO-TEST-01")).toBeVisible();
  });
}

test("review changes between initial display and Continue never start an attempt", async ({
  page,
}) => {
  let payload = paymentStatus();
  let attempts = 0;
  await page.route(statusRoute, (route) => route.fulfill({ json: payload }));
  await page.route("**/api/commerce/attempts", (route) => {
    attempts++;
    return route.fulfill({ status: 503 });
  });
  await page.goto(`/en/pay/${id}`);
  const continuePayment = page.getByRole("button", {
    name: /Continue to MIRO test/,
  });
  await expect(continuePayment).toBeEnabled();
  payload = paymentStatus();
  payload.intent.revision = 2;
  payload.collection.card_installments = [1, 2];
  await continuePayment.click();
  const review = page
    .getByRole("alert")
    .filter({ hasText: "Payment details changed" });
  await expect(review).toBeFocused();
  expect(attempts).toBe(0);
  await expect(
    page.getByRole("combobox", { name: "Installments" }).locator("option"),
  ).toHaveCount(2);
});

test("a definitive rejection of a new key returns to review without an uncertain lock", async ({
  page,
}) => {
  const payload = paymentStatus();
  let calls = 0;
  await page.route(statusRoute, (route) => route.fulfill({ json: payload }));
  await page.route("**/api/commerce/attempts", (route) => {
    calls++;
    payload.intent.revision = 2;
    return route.fulfill({
      status: 409,
      json: { code: "checkout_review_required" },
    });
  });
  await page.goto(`/en/pay/${id}`);
  const button = page.getByRole("button", { name: /Continue to MIRO test/ });
  await button.click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Payment details changed" }),
  ).toBeFocused();
  await expect(button).toBeEnabled();
  expect(
    await page.evaluate(
      (intent) =>
        sessionStorage.getItem(`miro.payment.keys.${intent}.uncertain`),
      id,
    ),
  ).toBeNull();
  expect(calls).toBe(1);
});
