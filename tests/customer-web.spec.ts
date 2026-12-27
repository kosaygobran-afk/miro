import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_ANIMATION_SETTINGS } from "../src/lib/animation-settings";

test.use({ reducedMotion: "reduce" });

async function openPage(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.locator("html")).toHaveAttribute(
    "data-motion-ready",
    "true",
  );
  await page.evaluate(
    (settings) => {
      window.dispatchEvent(
        new CustomEvent("miro-animation-settings-change", { detail: settings }),
      );
    },
    { ...DEFAULT_ANIMATION_SETTINGS, appearanceVersion: "2" },
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-appearance-version",
    "2",
  );
}

for (const locale of ["en", "he"]) {
  test(`${locale} service guides keep published notes and answers accessible from the keyboard`, async ({
    page,
  }) => {
    await openPage(page, `/${locale}/services`);
    const nav = page.locator(".buyer-solution-nav");
    await expect(nav.locator('[aria-current="page"]')).toHaveAttribute(
      "href",
      `/${locale}/services`,
    );
    await expect(nav.getByRole("link")).toHaveCount(3);
    const service = page.locator("[data-service-entry]").first();
    if (await service.count()) {
      const name = (
        await service.getByRole("heading", { level: 3 }).innerText()
      ).trim();
      const summary = service.locator("summary");
      if (await summary.count()) {
        await summary.press("Enter");
        await expect(service.locator("details[open]")).toBeVisible();
        await summary.press("Space");
        await expect(service.locator("details[open]")).toHaveCount(0);
      }
      const link = service.locator("a[data-buyer-web]");
      await expect(link).toHaveAccessibleName(
        new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
      );
      await link.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
      const question = page.locator(".buyer-service-faq details").first();
      if (await question.count()) {
        await expect(question.locator("p")).toBeHidden();
        await question.locator("summary").press("Enter");
        await expect(question.locator("p")).toBeVisible();
        await expect(question.locator("p")).not.toBeEmpty();
      }
      await page.goBack();
    }
    await nav.locator(`a[href="/${locale}/services/home"]`).press("Enter");
    await expect(nav.locator('[aria-current="page"]')).toHaveAttribute(
      "href",
      `/${locale}/services/home`,
    );
    await nav.locator(`a[href="/${locale}/services/business"]`).click();
    await expect(nav.locator('[aria-current="page"]')).toHaveAttribute(
      "href",
      `/${locale}/services/business`,
    );
  });

  test(`${locale} draft topics and the footer support keyboard travel at small widths`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 850 });
    await openPage(page, `/${locale}/privacy`);
    await expect(page.getByRole("note")).toBeVisible();
    const index = page.locator(".buyer-index");
    await index.locator('a[href="#policy-review"]').press("Enter");
    await expect(page.locator("#policy-review")).toBeFocused();
    const footer = page.locator("footer");
    await expect(footer.locator(".premium-footer-legal a")).toHaveCount(8);
    const fits = await footer.locator("a").evaluateAll((links) => {
      const boxes = links
        .map((link) => link.getBoundingClientRect())
        .filter((r) => r.width > 0);
      return boxes.every(
        (rect, i) =>
          rect.left >= -1 &&
          rect.right <= innerWidth + 1 &&
          boxes
            .slice(i + 1)
            .every(
              (other) =>
                Math.min(other.right, rect.right) -
                  Math.max(other.left, rect.left) <
                  1 ||
                Math.min(other.bottom, rect.bottom) -
                  Math.max(other.top, rect.top) <
                  1,
            ),
      );
    });
    expect(fits).toBe(true);
    await footer.locator(".buyer-return").press("Enter");
    await expect(page.locator("main")).toBeFocused();
  });

  test(`${locale} contact validation retains the message and the length indicator`, async ({
    page,
  }) => {
    await openPage(page, `/${locale}/contact`);
    const form = page.locator(".miro-contact-form");
    const message = form.locator("textarea");
    const draft = locale === "he" ? "בקשה למידע" : "Request for information";
    await message.fill(draft);
    await expect(form.locator(".buyer-message-label bdi")).toHaveText(
      `${draft.length} / 2,000`,
    );
    await form.locator('button[type="submit"]').click();
    await expect(form.locator("#contact-error-summary")).toBeVisible();
    await expect(message).toHaveValue(draft);
    await expect(form.locator('input[name="name"]')).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });
}

test("a stock-only search can be cleared without changing the list layout", async ({
  page,
}) => {
  await openPage(page, "/en");
  const catalog = page.locator(".sf-catalog");
  const stock = catalog.getByRole("checkbox", { name: "In stock only" });
  await stock.press("Space");
  await expect(stock).toBeChecked();
  await catalog.getByRole("button", { name: "List view" }).click();
  const search = catalog.getByRole("searchbox");
  await search.fill("nonmatching-product-customer-web-928123");
  await catalog.locator(".sf-empty button").click();
  await expect(stock).not.toBeChecked();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(catalog).toHaveAttribute("data-catalog-view", "list");
});

test("the manual product link excludes query and tracking information", async ({
  page,
}) => {
  await openPage(page, "/en");
  const href = await page
    .locator(".sf-catalog-grid .sf-product-title-link")
    .first()
    .getAttribute("href");
  expect(href).toMatch(/^\/en\/store\/[^/]+\/[^/]+$/);
  await openPage(page, href + "?q=private&utm_source=campaign#details");
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
    }),
  );
  const share = page.locator(".sf-product-link");
  await share.getByRole("button").click();
  const field = share.getByRole("textbox");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(new URL(href!, page.url()).href);
  expect(
    await field.evaluate(
      (node: HTMLInputElement) =>
        node.selectionEnd === node.value.length && node.selectionStart === 0,
    ),
  ).toBe(true);
});

test("saved products can be filtered and restored locally", async ({
  page,
}) => {
  await openPage(page, "/en");
  const saves = page.locator(".sf-catalog-grid .sf-save-button");
  test.skip((await saves.count()) < 2, "Needs two visible product cards");
  for (const index of [0, 1]) {
    await saves.nth(index).press("Enter");
    await expect(saves.nth(index)).toHaveAttribute("aria-pressed", "true");
  }
  await openPage(page, "/en/wishlist");
  const saved = page.locator(".sf-wishlist-cards");
  const search = saved.getByRole("searchbox");
  await expect(saved.locator(".sf-product-card")).toHaveCount(2);
  await search.fill("nonmatching-wishlist-item-987");
  await expect(saved.locator(".sf-product-card")).toHaveCount(0);
  await saved.getByRole("button", { name: "Show all saved products" }).click();
  await expect(search).toBeFocused();
  await expect(saved.locator(".sf-product-card")).toHaveCount(2);
});

test("saving a cart item, fixing required fields and copying the returned request reference", async ({
  page,
}) => {
  await page.route("**/api/commerce/eligibility", (route) =>
    route.fulfill({ json: { eligible: false } }),
  );
  let writes = 0;
  await page.route("**/api/enquiries", (route) => {
    writes++;
    return route.fulfill({
      json: { ok: true, requestId: "request-fixture-42" },
    });
  });
  await openPage(page, "/en");
  await page
    .locator(".sf-catalog-grid .sf-add-cart-button:enabled")
    .first()
    .click();
  await expect(page.locator(".premium-cart-count")).toHaveText("1");
  await openPage(page, "/en/cart");
  const save = page.locator(".sf-cart-item .sf-save-button");
  await save.press("Enter");
  await expect(save).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".sf-cart-stepper output")).toHaveText("1");
  await openPage(page, "/en/checkout");
  const submit = page.getByRole("button", { name: "Send checkout request" });
  await expect(page.locator(".sf-checkout-summary a")).toHaveAttribute(
    "href",
    "/en/cart",
  );
  await submit.click();
  await expect(
    page.locator(".sf-checkout-form input[aria-invalid=true]"),
  ).toHaveCount(5);
  await expect(page.locator(".sf-checkout-error")).toBeFocused();
  expect(writes).toBe(0);
  await page.getByLabel("Full name").fill("Test Buyer");
  await page.getByLabel("Email").fill("buyer@example.test");
  await page.getByLabel("Phone").fill("0500000000");
  await page.locator(".sf-checkout-method select").selectOption("pickup");
  await expect(
    page.locator(".sf-checkout-form input[aria-invalid=true]"),
  ).toHaveCount(0);
  await submit.click();
  const reference = page.locator(".sf-request-reference");
  await expect(reference.locator("bdi")).toHaveText("request-fixture-42");
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          document.body.dataset.copied = text;
        },
      },
    }),
  );
  await reference.getByRole("button").click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-copied",
    "request-fixture-42",
  );
  await expect(reference.getByRole("status")).toHaveText("Copied");
  expect(writes).toBe(1);
});
