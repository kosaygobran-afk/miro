import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_ANIMATION_SETTINGS } from "../src/lib/animation-settings";

async function ready(page: Page, locale: "he" | "en", animate = false) {
  await page.route("**/*", (route) => {
    if (route.request().resourceType() !== "image") return route.fallback();
    return route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="#777"/></svg>',
    });
  });
  await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
  await page.goto(`/${locale}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("html")).toHaveAttribute(
    "data-motion-ready",
    "true",
  );
  await page.evaluate(
    (detail) =>
      window.dispatchEvent(
        new CustomEvent("miro-animation-settings-change", { detail }),
      ),
    { ...DEFAULT_ANIMATION_SETTINGS, enabled: animate },
  );
  const catalog = page.locator('.sf-catalog[data-catalog-scope="all"]');
  const cards = catalog.locator(".sf-catalog-grid > .sf-product-card:visible");
  const pending = catalog.locator('[data-catalog-batch="pending"]');
  const revealed = catalog.locator('[data-catalog-batch="revealed"]');
  const button = catalog.locator(".sf-load-more button");
  await expect(cards).toHaveCount(12);
  await expect(button).toBeVisible();
  const remaining = Number(
    (await button.locator("span").innerText()).replace(/\D/g, ""),
  );
  return { cards, pending, revealed, button, total: 12 + remaining };
}

async function holdBatchDecoding(page: Page, holdOneImage = false) {
  await page.addInitScript((holdOne) => {
    const decode = HTMLImageElement.prototype.decode;
    const heldImages = new Set<HTMLImageElement>();
    const blocked = new Promise<void>((resolve) => {
      window.addEventListener("test-release-batch-images", () => resolve(), {
        once: true,
      });
    });
    HTMLImageElement.prototype.decode = function () {
      if (!this.closest('[data-catalog-batch="pending"]'))
        return decode.call(this);
      if (heldImages.size === 0) heldImages.add(this);
      if (holdOne && !heldImages.has(this)) {
        return decode.call(this).then(() => {
          document.documentElement.dataset.testOtherBatchImageDecoded = "true";
        });
      }
      document.documentElement.dataset.testWaitingForBatch = "true";
      return blocked.then(() => decode.call(this));
    };
  }, holdOneImage);
}

async function releaseBatchDecoding(page: Page) {
  await page.evaluate(() =>
    window.dispatchEvent(new Event("test-release-batch-images")),
  );
}

for (const locale of ["he", "en"] as const) {
  test(`${locale}: mouse hover loads one batch and works again after re-entry`, async ({
    page,
  }) => {
    const { cards, button, total } = await ready(page, locale);
    await button.hover();
    await expect(cards).toHaveCount(Math.min(total, 24));
    await page.waitForTimeout(450);
    await expect(cards).toHaveCount(Math.min(total, 24));
    if (total > 24) {
      await button.hover();
      await expect(cards).toHaveCount(Math.min(total, 36));
    }
    if (total > 36) {
      // Clicking during the next hover intent must not add a second batch later.
      await button.click();
      await expect(cards).toHaveCount(Math.min(total, 48));
      await page.waitForTimeout(350);
      await expect(cards).toHaveCount(Math.min(total, 48));
    }
  });

  test(`${locale}: a passing pointer cancels hover and keyboard activation remains explicit`, async ({
    page,
  }) => {
    const { cards, button, revealed, total } = await ready(page, locale);
    // Dispatch the whole pass in one task so the pointer leaves before the
    // 200 ms hover intent can fire. A real mouse move can exceed that window
    // under load and request the batch, which is not a passing pointer.
    const afterPass = await page.evaluate(() => {
      const button = document.querySelector<HTMLElement>(
        '.sf-catalog[data-catalog-scope="all"] .sf-load-more button',
      );
      if (!button) return null;
      button.dispatchEvent(
        new PointerEvent("pointerover", {
          bubbles: true,
          pointerType: "mouse",
        }),
      );
      button.dispatchEvent(
        new PointerEvent("pointerout", {
          bubbles: true,
          pointerType: "mouse",
          relatedTarget: document.body,
        }),
      );
      return {
        pending: document.querySelectorAll(
          '.sf-catalog[data-catalog-scope="all"] [data-catalog-batch="pending"]',
        ).length,
        cards: document.querySelectorAll(
          '.sf-catalog[data-catalog-scope="all"] .sf-catalog-grid > .sf-product-card',
        ).length,
      };
    });
    expect(afterPass).toEqual({ pending: 0, cards: 12 });
    await page.waitForTimeout(450);
    await expect(cards).toHaveCount(12);
    await button.focus();
    await page.waitForTimeout(250);
    await expect(cards).toHaveCount(12);
    await page.keyboard.press("Enter");
    await expect(cards).toHaveCount(Math.min(total, 24));
    await expect(revealed.first()).toBeFocused();
    if (total > 24) {
      await button.focus();
      await page.keyboard.press("Space");
      await expect(cards).toHaveCount(Math.min(total, 36));
    }
  });
}

test("touch tap loads one batch without synthetic hover activation", async ({
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 390, height: 900 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await context.newPage();
    const { cards, button, total } = await ready(page, "en");
    await button.tap();
    await expect(cards).toHaveCount(Math.min(total, 24));
    await page.waitForTimeout(350);
    await expect(cards).toHaveCount(Math.min(total, 24));
  } finally {
    await context.close();
  }
});

test("hover loads only the next batch and reveals it together after decode", async ({
  page,
}) => {
  await holdBatchDecoding(page, true);
  const { cards, pending, revealed, button, total } = await ready(
    page,
    "en",
    true,
  );
  const batchSize = Math.min(12, total - 12);
  const firstCard = await cards.first().elementHandle();
  await button.hover();
  await expect(pending).toHaveCount(batchSize);
  await expect(pending.first()).toBeHidden();
  await expect(pending.locator("img").first()).toHaveAttribute(
    "loading",
    "eager",
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-test-waiting-for-batch",
    "true",
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-test-other-batch-image-decoded",
    "true",
  );
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await expect(cards).toHaveCount(12);

  await button.dispatchEvent("pointerdown", { pointerType: "mouse" });
  await releaseBatchDecoding(page);

  await expect(revealed).toHaveCount(batchSize);
  await expect(cards).toHaveCount(12 + batchSize);
  if (total > 12 + batchSize) {
    await button.dispatchEvent("click", { detail: 1 });
    await expect(pending).toHaveCount(0);
    await expect(cards).toHaveCount(12 + batchSize);
  }
  await expect(revealed.locator('img[data-image-ready="false"]')).toHaveCount(
    0,
  );
  await expect(revealed.first()).toHaveCSS(
    "animation-name",
    "catalog-batch-in",
  );
  expect(await firstCard?.evaluate((card) => card.isConnected)).toBe(true);
});

test("sorting cancels a loading batch", async ({ page }) => {
  await holdBatchDecoding(page);
  const { cards, pending, button } = await ready(page, "en");
  await button.hover();
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await page
    .getByRole("combobox", { name: "Sort products" })
    .selectOption("name");
  await expect(pending).toHaveCount(0);
  await releaseBatchDecoding(page);
  await expect(cards).toHaveCount(12);
  await expect(button).toBeEnabled();
});

test("a stalled image falls back and the batch reveals with reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await holdBatchDecoding(page);
  const { cards, revealed, button, total } = await ready(page, "he", true);
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute(
    "data-test-waiting-for-batch",
    "true",
  );
  await expect(cards).toHaveCount(12);

  await page.clock.fastForward(8_100);
  await expect(cards).toHaveCount(Math.min(total, 24));
  await expect(revealed.locator("svg.sf-product-visual").first()).toBeVisible();
  await expect(revealed.first()).toBeFocused();
  await expect(revealed.first()).toHaveCSS("animation-name", "none");
  await releaseBatchDecoding(page);
});
