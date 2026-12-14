import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { DEFAULT_ANIMATION_SETTINGS } from "../src/lib/animation-settings";

async function waitForSettledContent(page: import("@playwright/test").Page) {
  await expect(page.locator('[data-route-loading="true"]')).toHaveCount(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.playState !== "paused" &&
            Number.isFinite(animation.effect?.getComputedTiming().endTime),
        )
        .map((animation) => animation.finished.catch(() => undefined)),
    );
  });
}

test("enriches legacy cart rows with their exact selected variants", async ({
  page,
}) => {
  const productId = "10000000-0000-4000-8000-000000000011";
  const whiteId = "10000000-0000-4000-8000-000000000021";
  const graphiteId = "10000000-0000-4000-8000-000000000022";
  const item = {
    productId,
    slug: "turret-4mp",
    name: "Turret network camera",
    category: "cameras",
    imageUrl: null,
    unitPrice: 385,
    quantity: 1,
  };
  await page.addInitScript(
    (cart) => {
      localStorage.setItem("miro-cart-v1", JSON.stringify(cart));
    },
    [
      { ...item, variantId: whiteId },
      { ...item, variantId: graphiteId },
      { ...item, variantId: null },
    ],
  );

  const lookups: unknown[] = [];
  await page.route("**/api/catalog/cart-variants", (route) => {
    lookups.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        variants: [
          {
            productId,
            variantId: graphiteId,
            sku: "CAM-GRAPHITE",
            barcode: "0098765432111",
            colorHe: "גרפיט",
            colorEn: "Graphite",
            isDefault: false,
          },
          {
            productId,
            variantId: whiteId,
            sku: "CAM-WHITE",
            barcode: "0012345678911",
            colorHe: "לבן חם",
            colorEn: "Warm white",
            isDefault: true,
          },
        ],
      },
    });
  });
  await page.goto("/he/cart");
  await expect(page.locator("html")).toHaveAttribute(
    "data-motion-ready",
    "true",
  );
  await page.evaluate((detail) => {
    window.dispatchEvent(
      new CustomEvent("miro-animation-settings-change", { detail }),
    );
  }, DEFAULT_ANIMATION_SETTINGS);

  const lines = page.locator(".sf-cart-item");
  await expect(lines).toHaveCount(3);
  await expect(lines.nth(0).getByText("לבן חם")).toBeVisible();
  await expect(lines.nth(0).getByText("CAM-WHITE")).toBeVisible();
  await expect(lines.nth(1).getByText("גרפיט")).toBeVisible();
  const barcode = lines.nth(1).getByText("0098765432111");
  await expect(barcode).toBeVisible();
  await expect(barcode).toHaveAttribute("dir", "ltr");
  await expect(lines.nth(2).locator(".sf-cart-configuration")).toHaveCount(0);

  await lines.nth(1).getByRole("button", { name: "הגדלת כמות" }).click();
  await expect(lines.nth(1).locator("output")).toHaveText("2");
  await expect(barcode).toBeVisible();
  expect(lookups).toEqual([
    [
      [productId, whiteId],
      [productId, graphiteId],
    ],
  ]);
});

test.describe("customer cart and checkout", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/en/store");
    await page.evaluate(() => localStorage.removeItem("miro-cart-v1"));
    await page.reload();
  });

  test("adds a product from a card and updates it in the cart", async ({
    page,
  }) => {
    const addButton = page
      .locator(".sf-product-card .sf-add-cart-button")
      .first();
    await expect(addButton).toBeVisible();
    await addButton.click();

    const headerCart = page.locator(".premium-cart-link");
    await expect(headerCart.locator(".premium-cart-count")).toHaveText("1");
    await headerCart.click();

    await expect(page).toHaveURL(/\/en\/cart$/);
    await expect(page.locator(".sf-cart-item")).toHaveCount(1);
    await page.locator(".sf-cart-stepper button").last().click();
    await expect(page.locator(".sf-cart-stepper output")).toHaveText("2");

    await page.reload();
    await expect(page.locator(".sf-cart-stepper output")).toHaveText("2");
    await expect(page.locator(".premium-cart-count")).toHaveText("2");
  });

  test("continues from cart to the checkout request page", async ({ page }) => {
    await page.locator(".sf-product-card .sf-add-cart-button").first().click();
    await page.locator(".premium-cart-link").click();
    await expect(page).toHaveTitle(/Cart.*MIRO/);
    await page.getByRole("link", { name: "Continue to checkout" }).click();
    await expect(page).toHaveTitle(/Checkout.*MIRO/);

    await expect(page).toHaveURL(/\/en\/checkout$/);
    await expect(
      page.getByRole("heading", { name: "Checkout request" }),
    ).toBeVisible();
    await expect(page.locator(".sf-checkout-summary li")).toHaveCount(1);
    await expect(
      page.getByText(
        "No online payment is collected and no stock is reserved on this page.",
      ),
    ).toBeVisible();
  });

  test("submits a validated checkout request and clears the cart", async ({
    page,
  }) => {
    await page.locator(".sf-product-card .sf-add-cart-button").first().click();
    await page.locator(".premium-cart-link").click();
    await page.getByRole("link", { name: "Continue to checkout" }).click();

    let submittedBody: Record<string, unknown> | null = null;
    await page.route("**/api/enquiries", async (route) => {
      submittedBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, requestId: "test-request" }),
      });
    });

    await page.getByLabel("Full name").fill("Test Customer");
    await page.getByLabel("Email").fill("customer@example.com");
    await page.getByLabel("Phone").fill("0500000000");
    await page.getByLabel("Street address").fill("1 Test Street");
    await page.getByLabel("City").fill("Tel Aviv");
    await page.getByRole("button", { name: "Send checkout request" }).click();

    await expect(
      page.getByRole("heading", { name: "Your request was received" }),
    ).toBeVisible();
    expect(submittedBody).toMatchObject({
      source: "checkout_page",
      locale: "en",
      shipping: { address: "1 Test Street", city: "Tel Aviv" },
    });
    await expect(page.locator(".premium-cart-count")).toHaveCount(0);
  });

  for (const reason of ["paused", "revised"] as const) {
    test(`requires a new checkout submit after payment policy is ${reason}`, async ({
      page,
    }) => {
      let policyRevision = 1;
      const starts: {
        expected_policy_revision: number;
        idempotency_key: string;
      }[] = [];
      let enquiries = 0;
      await page.route("**/api/commerce/eligibility", (route) => {
        return route.fulfill({
          json: {
            eligible: true,
            policy_revision: policyRevision,
            items: [
              {
                variant_id: "10000000-0000-4000-8000-000000000021",
                quantity: 1,
              },
            ],
          },
        });
      });
      await page.route("**/api/commerce/checkout", (route) => {
        starts.push(route.request().postDataJSON());
        if (starts.length > 1) return route.fulfill({ status: 502, json: {} });
        policyRevision = 2;
        return route.fulfill(
          reason === "paused"
            ? { status: 503, json: { code: "online_checkout_unavailable" } }
            : { status: 409, json: { code: "checkout_review_required" } },
        );
      });
      await page.route("**/api/enquiries", (route) => {
        enquiries++;
        return route.fulfill({
          json: { ok: true, requestId: "pause-fixture-request" },
        });
      });
      await page
        .locator(".sf-product-card .sf-add-cart-button")
        .first()
        .click();
      await page.locator(".premium-cart-link").click();
      await page.getByRole("link", { name: "Continue to checkout" }).click();
      await page.getByLabel("Full name").fill("Test Customer");
      await page.getByLabel("Email").fill("customer@example.invalid");
      await page.getByLabel("Phone").fill("0500000000");
      await page.getByLabel("Street address").fill("1 Test Street");
      await page.getByLabel("City").fill("Tel Aviv");
      const payment = page.getByRole("button", {
        name: "Review secure payment",
      });
      const checkoutAlert = page
        .locator(".sf-checkout-form")
        .getByRole("alert");
      await payment.click();

      if (reason === "paused") {
        await expect(checkoutAlert).toContainText(
          "Online payment is currently unavailable",
        );
        expect(enquiries).toBe(0);
        expect(starts).toHaveLength(1);
        await page
          .getByRole("button", { name: "Send checkout request" })
          .click();
        await expect(
          page.getByRole("heading", { name: "Your request was received" }),
        ).toBeVisible();
        expect(enquiries).toBe(1);
      } else {
        await expect(checkoutAlert).toContainText("Payment options changed");
        expect(starts).toHaveLength(1);
        expect(enquiries).toBe(0);
        await payment.click();
        await expect(checkoutAlert).toContainText(
          "Payment could not be prepared",
        );
        expect(
          starts.map(
            ({ expected_policy_revision }) => expected_policy_revision,
          ),
        ).toEqual([1, 2]);
        expect(starts[1].idempotency_key).toBe(starts[0].idempotency_key);
        expect(enquiries).toBe(0);
      }
    });
  }

  test("switching product thumbnails replaces the visible main image", async ({
    page,
  }) => {
    const productHref = await page
      .locator(".sf-product-card .sf-product-media")
      .first()
      .getAttribute("href");
    expect(productHref).toBeTruthy();
    await page.goto(productHref!);
    const mainImage = page.locator(
      '#main-content [data-gallery-frame]:not([aria-hidden="true"]) .sf-product-main-image',
    );
    await expect(mainImage).toBeVisible();
    await expect
      .poll(() =>
        mainImage.evaluate((image: HTMLImageElement) => image.naturalWidth),
      )
      .toBeGreaterThan(0);

    const firstSrc = await mainImage.getAttribute("src");
    const thumbnails = page.locator(".sf-thumbnail");
    if ((await thumbnails.count()) > 1) {
      await thumbnails.nth(1).click();
      await expect(thumbnails.nth(1)).toHaveAttribute("aria-current", "true");
      await expect.poll(() => mainImage.getAttribute("src")).not.toBe(firstSrc);
      await expect
        .poll(() =>
          mainImage.evaluate((image: HTMLImageElement) => image.naturalWidth),
        )
        .toBeGreaterThan(0);
    }
  });

  test("cart and checkout do not overflow a small phone viewport", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.locator(".sf-product-card .sf-add-cart-button").first().click();
    await page.locator(".premium-cart-link").click();

    let widths = await page.evaluate(() => ({
      document: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(widths.document).toBeLessThanOrEqual(widths.viewport + 1);

    await page.getByRole("link", { name: "Continue to checkout" }).click();
    const summary = page.locator(".sf-checkout-summary");
    const submit = page.locator(".sf-checkout-submit");
    const method = page.locator(".sf-checkout-fulfillment select");
    const address = page.locator('input[autocomplete="street-address"]');
    await expect(summary).toBeVisible();
    await expect(submit).toBeVisible();
    expect((await method.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(
      await submit.evaluate((button: HTMLButtonElement) => {
        return button.form === document.querySelector(".sf-checkout-form");
      }),
    ).toBe(true);
    for (const fulfillment of ["delivery", "pickup"]) {
      await method.selectOption(fulfillment);
      if (fulfillment === "delivery") await expect(address).toBeVisible();
      else await expect(address).toHaveCount(0);
      const review = (await summary.boundingBox())!;
      const action = (await submit.boundingBox())!;
      expect(review.y + review.height).toBeLessThanOrEqual(action.y);
    }
    widths = await page.evaluate(() => ({
      document: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(widths.document).toBeLessThanOrEqual(widths.viewport + 1);
  });

  test("store, cart, checkout and product navigation return no server errors", async ({
    page,
  }) => {
    const serverErrors: string[] = [];
    page.on("response", (response) => {
      if (response.status() >= 500) {
        serverErrors.push(`${response.status()} ${response.url()}`);
      }
    });

    await page.goto("/en/store");
    const productHref = await page
      .locator(".sf-product-card .sf-product-media")
      .first()
      .getAttribute("href");
    expect(productHref).toBeTruthy();
    await page.goto(productHref!);
    await page.goto("/en/cart");
    await page.goto("/en/checkout");

    expect(serverErrors).toEqual([]);
  });

  test("cart and checkout pass automated accessibility checks", async ({
    page,
  }) => {
    await page.locator(".sf-product-card .sf-add-cart-button").first().click();
    await page.locator(".premium-cart-link").click();
    await expect(page).toHaveTitle(/Cart/);
    await waitForSettledContent(page);
    let results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations).toEqual([]);

    await page.getByRole("link", { name: "Continue to checkout" }).click();
    await expect(page).toHaveTitle(/Checkout/);
    await waitForSettledContent(page);
    results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations).toEqual([]);
  });
});
