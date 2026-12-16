import { expect, test, type Locator, type Page } from "@playwright/test";
import { DEFAULT_ANIMATION_SETTINGS } from "../src/lib/animation-settings";

async function setAppearance(page: Page, appearanceVersion: "1" | "2") {
  await page.evaluate(
    (detail) =>
      window.dispatchEvent(
        new CustomEvent("miro-animation-settings-change", { detail }),
      ),
    { ...DEFAULT_ANIMATION_SETTINGS, appearanceVersion },
  );
}

async function checkScrolling(page: Page, viewport: Locator, rtl: boolean) {
  const shell = viewport.locator("..");
  const controls = shell.locator(".sf-headline-controls");
  const slider = controls.getByRole("slider");
  await expect(viewport).toHaveAttribute("data-rail-viewport", "");
  await viewport.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await expect(shell).toHaveCSS("border-top-width", "0px");
  await expect(controls).toHaveCSS("border-top-width", "0px");
  await expect(controls).toHaveCSS("opacity", "1");
  const offset = () =>
    viewport.evaluate((element) => Math.abs(element.scrollLeft));

  await slider.press("End");
  await expect(controls).toHaveCSS("opacity", "1");
  await expect.poll(offset).toBeGreaterThan(30);
  await slider.press("Home");
  await expect.poll(offset).toBe(0);
  await slider.blur();

  await expect(controls).toHaveCSS("pointer-events", "auto");
  const steps = controls.getByRole("button");
  await expect(steps).toHaveCount(2);
  await expect(steps.first()).toBeDisabled();
  await steps.last().click();
  await expect.poll(offset).toBeGreaterThan(30);
  await steps.first().click();
  await expect.poll(offset).toBeLessThanOrEqual(1);
  await expect(steps.first()).toBeDisabled();

  await slider.click();
  await expect.poll(offset).toBeGreaterThan(30);
  await slider.press("Home");
  await expect.poll(offset).toBe(0);

  const item = viewport.locator("button, a").first();
  const box = (await item.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const drag = rtl ? 50 : -50;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + drag, y, { steps: 4 });
  await expect(viewport).toHaveAttribute("data-rail-dragging", "true");
  await page.mouse.up();
  await expect.poll(offset).toBeGreaterThan(35);
  await expect
    .poll(async () => Number(await slider.inputValue()))
    .toBeGreaterThan(35);

  // A reverse drag from a visible headline returns to the reading start.
  await page.mouse.move(x - drag, y);
  await page.mouse.down();
  await page.mouse.move(x - drag * 2.25, y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(offset).toBeLessThanOrEqual(1);
}

for (const locale of ["en", "he"] as const) {
  test(`${locale}: collection and category headlines support dragging, scrolling and normal activation`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
    await page.goto(`/${locale}`);
    await expect(page.locator("html")).toHaveAttribute(
      "data-motion-ready",
      "true",
    );
    await setAppearance(page, "2");
    const startPage = page.url();

    const filters = page.locator(".sf-category-filters");
    const band = page.locator(".sf-catalog-category-band");
    const summary = band.getByRole("status");
    const first = filters.getByRole("button").first();
    const centerY = async (element: Locator) => {
      const box = (await element.boundingBox())!;
      return box.y + box.height / 2;
    };
    expect(
      Math.abs((await centerY(summary)) - (await centerY(first))),
    ).toBeLessThan(2);
    const toolbar = page.locator(".sf-catalog-toolbar");
    expect((await toolbar.boundingBox())!.width).toBeCloseTo(
      (await band.boundingBox())!.width,
      0,
    );
    const search = (await toolbar.getByRole("searchbox").boundingBox())!;
    const sort = (await toolbar.getByRole("combobox").boundingBox())!;
    const grid = (await toolbar.getByRole("button").first().boundingBox())!;
    const direction = locale === "he" ? -1 : 1;
    expect(direction * (sort.x - search.x)).toBeGreaterThan(0);
    expect(direction * (grid.x - sort.x)).toBeGreaterThan(0);

    // A short catalog should reclaim the entire scrollbar row.
    const shortCatalog = await page.addStyleTag({
      content:
        ".sf-category-filters button:nth-child(n+3) { display: none !important; }",
    });
    await expect(band.getByRole("slider")).toHaveCount(0);
    expect((await band.boundingBox())!.height).toBeLessThanOrEqual(64);
    await shortCatalog.evaluate((style) => {
      style.parentNode?.removeChild(style);
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await checkScrolling(page, filters, locale === "he");
    await expect(filters.getByRole("button").first()).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const categoryFilter = filters.getByRole("button").nth(1);
    await categoryFilter.click();
    await expect(categoryFilter).toHaveAttribute("aria-pressed", "true");

    const categories = page.locator(".sf-department-grid");
    await checkScrolling(page, categories, locale === "he");
    await expect(page).toHaveURL(startPage);
    const firstCategory = categories.getByRole("link").first();
    const href = (await firstCategory.getAttribute("href"))!;
    await firstCategory.click();
    await expect(page).toHaveURL(new URL(href, startPage).href);
    await expect(categories.locator('a[aria-current="page"]')).toBeVisible();
    await expect(categories.locator("..").getByRole("slider")).toBeVisible();

    const children = page.locator(".sf-subcategory-rail");
    await checkScrolling(page, children, locale === "he");
    const firstChild = children.getByRole("link").nth(1);
    const childHref = (await firstChild.getAttribute("href"))!;
    await firstChild.click();
    await expect(page).toHaveURL(new URL(childHref, startPage).href);
    await expect(children.locator('a[aria-current="page"]')).toHaveAttribute(
      "href",
      childHref,
    );

    await setAppearance(page, "1");
    await expect(categories.locator("..").getByRole("slider")).toHaveCount(0);
    await expect(
      page.locator(".sf-departments-controls button"),
    ).toHaveAttribute("aria-expanded", "false");
  });
}

test("a phone can swipe the collection headlines and the scrollbar follows", async ({
  browser,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Native touch delivery uses Chromium CDP",
  );
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
    await page.goto("/en");
    await expect(page.locator("html")).toHaveAttribute(
      "data-motion-ready",
      "true",
    );
    await setAppearance(page, "2");
    const viewport = page.locator(".sf-category-filters");
    await viewport.scrollIntoViewIfNeeded();
    const controls = viewport.locator("..").locator(".sf-headline-controls");
    const slider = controls.getByRole("slider");
    await expect(controls).toHaveCSS("opacity", "1");
    const box = (await viewport.boundingBox())!;
    const x = Math.round(box.x + box.width * 0.75);
    const y = Math.round(box.y + box.height / 2);
    const session = await context.newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (const delta of [30, 65, 100]) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x - delta, y }],
      });
    }
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(controls).toHaveCSS("opacity", "1");
    await expect
      .poll(async () => Number(await slider.inputValue()))
      .toBeGreaterThan(35);
    await expect(viewport.getByRole("button").first()).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  } finally {
    await context.close();
  }
});
