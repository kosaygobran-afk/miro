import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Storefront merchandising interactions", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
  });

  test("priced cards place accessible stock and SKU beneath the photo", async ({
    page,
  }) => {
    await page.goto("/en/store");
    const card = page
      .locator(".sf-catalog-grid .sf-product-card")
      .filter({ has: page.locator(".sf-card-vat") })
      .filter({ has: page.locator(".sf-stock-indicator") })
      .first();
    await expect(card).toBeVisible();
    await expect(card.locator(".sf-card-vat")).toHaveCount(1);
    await expect(card.locator(".sf-card-vat")).toContainText("incl. VAT");
    await expect(card.locator(".sf-card-specifications")).toHaveCount(0);
    const identifiers = card.locator(".sf-card-meta-band");
    await expect(identifiers).toBeVisible();
    await expect(identifiers.locator(".sf-card-sku")).toBeVisible();
    const purchaseBand = card.locator(
      ".sf-card-media-tools > .sf-card-purchase-band",
    );
    await expect(purchaseBand.locator(".sf-card-price-main")).toHaveCount(1);
    await expect(purchaseBand.locator(".sf-card-vat")).toHaveCount(1);
    await expect(card.locator(".sf-product-price")).toHaveCount(0);
    const indicator = identifiers.locator(".sf-stock-indicator");
    const count = Number(
      await indicator.locator(".sf-stock-indicator__number").textContent(),
    );
    const expectedTier =
      count >= 15
        ? "abundant"
        : count >= 6
          ? "available"
          : count >= 4
            ? "limited"
            : "critical";
    await expect(indicator).toHaveClass(
      new RegExp(`sf-stock-indicator--${expectedTier}`),
    );
    await expect(indicator).toHaveAttribute(
      "aria-label",
      new RegExp(`${count} units in stock`),
    );
    await indicator.focus();
    await expect(indicator).toBeFocused();
    await expect(page.locator(".sf-hover-preview")).toHaveCount(0);
  });
  test("eye button opens a viewport-bounded preview and closes", async ({
    page,
  }) => {
    await page.goto("/en/store");
    const card = page.locator(".sf-product-card").first();
    const media = page.locator(".sf-product-media").first();
    await expect(media).toBeVisible();

    await card.locator(".sf-product-quick-preview").click();
    await expect(page.locator(".sf-hover-preview")).toBeVisible({
      timeout: 800,
    });
    await page.locator(".sf-hover-preview").evaluate(async (element) => {
      await Promise.all(
        element
          .getAnimations()
          .map((animation) => animation.finished.catch(() => {})),
      );
    });
    const bounds = await page.locator(".sf-hover-preview").boundingBox();
    const viewport = page.viewportSize();
    expect(bounds).not.toBeNull();
    expect(viewport).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport!.width);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport!.height);

    const thumbnails = page.locator(".sf-hover-preview-thumbnail");
    const thumbnailCount = await thumbnails.count();
    if (thumbnailCount > 1) {
      await page.locator(".sf-hover-preview-arrow-next").click();
      await expect(thumbnails.nth(1)).toHaveAttribute("aria-current", "true");
    }

    await page.keyboard.press("Escape");
    await expect(page.locator(".sf-hover-preview")).toHaveCount(0);
  });

  test("configured moving rail uses a stable seamless track and inaccessible clone", async ({
    page,
  }) => {
    await page.goto("/en/store");
    const rail = page.locator(".sf-moving-rail-section");
    if ((await rail.count()) === 0) {
      await expect(page.locator(".sf-product-card").first()).toBeVisible();
      return;
    }
    await expect(rail).toBeVisible();
    const segmentCount = await rail.locator(".sf-moving-rail-segment").count();
    expect(segmentCount).toBeGreaterThanOrEqual(1);
    if (segmentCount === 1) return;
    await expect(
      rail.locator('.sf-moving-rail-segment[aria-hidden="true"]'),
    ).toHaveCount(1);
    await expect(
      rail.locator(
        '.sf-moving-rail-segment[aria-hidden="true"] a[tabindex="-1"]',
      ),
    ).not.toHaveCount(0);
    await expect(
      rail.locator(
        '.sf-moving-rail-segment[aria-hidden="true"] [tabindex="0"]',
      ),
    ).toHaveCount(0);

    const track = rail.locator(".sf-moving-rail-track");
    const before = await track.evaluate(
      (element) => getComputedStyle(element).animationDuration,
    );
    await rail.locator(".sf-moving-rail-toggle").click();
    await expect(rail.locator(".sf-moving-rail-viewport")).toHaveAttribute(
      "data-paused",
      "true",
    );
    const after = await track.evaluate(
      (element) => getComputedStyle(element).animationDuration,
    );
    expect(after).toBe(before);

    const firstRailCard = rail
      .locator('.sf-moving-rail-segment:not([aria-hidden="true"])')
      .locator(".sf-moving-rail-card")
      .first();
    const railShell = firstRailCard.locator("..");
    await railShell.locator(".sf-moving-rail-preview-button").click();
    await expect(railShell).toHaveAttribute("data-preview-intent", "true");
    await expect(page.locator(".sf-hover-preview")).toBeVisible({
      timeout: 1_500,
    });
  });

  test("touch-sized layout exposes quick preview without horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/he/store");
    const quickPreview = page
      .locator(".sf-catalog-grid .sf-product-quick-preview")
      .first();
    await expect(quickPreview).toBeVisible();
    await quickPreview.click();
    await expect(page.locator(".sf-hover-preview")).toBeVisible();

    const widths = await page.evaluate(() => ({
      document: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(widths.document).toBeLessThanOrEqual(widths.viewport + 1);
  });

  test("product page gallery exposes side thumbnails and circular arrow navigation", async ({
    page,
  }) => {
    await page.goto("/en/store");
    const link = page
      .locator(".sf-product-card .sf-product-title-link")
      .first();
    await expect(link).toBeVisible();
    const href = await link.getAttribute("href");
    expect(href).toBeTruthy();
    const response = await page.goto(href!);
    expect(response?.status()).toBe(200);
    await expect(page.locator(".sf-main-image")).toBeVisible();
    const thumbnails = page.locator(".sf-thumbnail");
    const thumbnailCount = await thumbnails.count();
    if (thumbnailCount < 2) {
      await expect(page.locator(".sf-gallery-arrow-next")).toHaveCount(0);
      return;
    }
    await expect(thumbnails.first()).toHaveAttribute("aria-current", "true");
    await page.locator(".sf-gallery-arrow-next").click();
    await expect(thumbnails.nth(1)).toHaveAttribute("aria-current", "true");
    await page.locator(".sf-gallery-arrow-previous").click();
    await expect(thumbnails.first()).toHaveAttribute("aria-current", "true");
  });

  test("reduced motion renders a static scroll rail", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/en/store");
    if ((await page.locator(".sf-moving-rail-section").count()) === 0) {
      await expect(page.locator(".sf-product-card").first()).toBeVisible();
      return;
    }
    const viewport = page.locator(".sf-moving-rail-viewport");
    await expect(viewport).toHaveAttribute("data-static", "true");
    await expect(page.locator(".sf-moving-rail-segment")).toHaveCount(1);
  });

  test("enhanced storefront has no WCAG A/AA violations", async ({ page }) => {
    await page.goto("/en/store");
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations).toEqual([]);
  });
});
