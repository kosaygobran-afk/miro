import {
  expect,
  test,
  type Browser,
  type CDPSession,
  type Locator,
  type Page,
} from "@playwright/test";
import {
  DEFAULT_ANIMATION_SETTINGS,
  type AnimationSettings,
} from "../src/lib/animation-settings";
import { PRODUCT_PREVIEW_HOVER_ENABLED } from "../src/features/catalog/product-preview-triggers";

type CardKind = "grid" | "rail";
type Point = { x: number; y: number };
const gesturePages = new WeakSet<Page>();

test.beforeEach(async ({ page }) => {
  await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
});

for (const locale of ["en", "he"] as const) {
  test(`${locale}: published detail prices and disclosures follow the page width`, async ({
    page,
  }) => {
    await ready(page, locale);
    const link = page
      .locator(
        ".sf-catalog-grid .sf-reference-card:has(.sf-money) .sf-product-title-link",
      )
      .first();
    const path = await link.getAttribute("href");
    expect(path).toBeTruthy();
    await page.goto(path!);
    const amount = page.locator(
      '.sf-product-price-block[data-price-published="true"] .sf-price-display__amount',
    );
    for (const [width, price, note] of [
      [402, 26, 12],
      [744, 28, 13],
    ]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(amount.locator("strong")).toHaveCSS(
        "font-size",
        `${price}px`,
      );
      await expect(amount.locator("small").first()).toHaveCSS(
        "font-size",
        `${note}px`,
      );
    }
  });

  test(`${locale}: compact grid keeps captions readable and all action cells usable`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 402, height: 714 });
    await ready(page, locale);
    await page.goto(`/${locale}/store/cameras`);
    const card = page.locator(".sf-catalog-grid .sf-reference-card").first();
    await expect(card).toBeVisible();
    const sizes = await card.evaluate(async (element) => {
      await document.fonts.ready;
      const rect = element.getBoundingClientRect();
      return {
        width: rect.width,
        name: parseFloat(
          getComputedStyle(element.querySelector("h3")!).fontSize,
        ),
        meta: [
          ...element.querySelectorAll(
            ".sf-card-sku-label, .sf-card-price-label, .sf-card-vat, .sf-product-illustration-caption",
          ),
        ].map((item) => {
          const box = item.getBoundingClientRect();
          return {
            fontSize: parseFloat(getComputedStyle(item).fontSize),
            fits:
              box.left >= rect.left && box.right <= rect.right && box.width > 0,
          };
        }),
        actions: [
          ...element.querySelectorAll(".sf-card-action-hint > :is(a, button)"),
        ].map((item) => item.getBoundingClientRect().width),
      };
    });
    expect(sizes.width).toBeGreaterThanOrEqual(178);
    expect(sizes.width).toBeLessThan(208);
    expect(sizes.name).toBeGreaterThanOrEqual(16);
    expect(sizes.meta.length).toBeGreaterThanOrEqual(2);
    for (const item of sizes.meta) {
      expect(item.fontSize).toBeGreaterThanOrEqual(12);
      expect(item.fits).toBe(true);
    }
    expect(sizes.actions).toHaveLength(4);
    for (const width of sizes.actions) expect(width).toBeGreaterThanOrEqual(44);

    await page.setViewportSize({ width: 375, height: 812 });
    const compact = await card.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const next = element.nextElementSibling?.getBoundingClientRect();
      return {
        width: rect.width,
        sameRow: next && Math.abs(next.top - rect.top) < 1,
        spill: document.documentElement.scrollWidth - innerWidth,
        actions: Array.from(
          element.querySelectorAll(".sf-card-action-hint > :is(a,button)"),
          (node) => node.getBoundingClientRect().width,
        ),
      };
    });
    expect(compact.width).toBeGreaterThanOrEqual(178);
    expect(compact.sameRow).toBe(true);
    expect(compact.spill).toBeLessThanOrEqual(1);
    expect(Math.min(...compact.actions)).toBeGreaterThanOrEqual(44);
  });
}

function productCard(page: Page, kind: CardKind) {
  return kind === "grid"
    ? page.locator(".sf-product-card").first()
    : page
        .locator(
          '.sf-moving-rail-segment:not([aria-hidden="true"]) .sf-moving-rail-card-shell',
        )
        .first();
}

function previewButton(card: Locator, kind: CardKind) {
  return kind === "grid"
    ? card.locator(".sf-product-quick-preview")
    : card.locator(".sf-moving-rail-preview-button");
}

async function ready(
  page: Page,
  locale: "en" | "he",
  style: AnimationSettings["productPreviewStyle"] = "3d-pop-up-smooth",
) {
  await page.goto(`/${locale}`);
  await expect(page.locator("html")).toHaveAttribute(
    "data-motion-ready",
    "true",
  );
  await page.evaluate(
    (detail) => {
      window.dispatchEvent(
        new CustomEvent("miro-animation-settings-change", { detail }),
      );
    },
    { ...DEFAULT_ANIMATION_SETTINGS, productPreviewStyle: style },
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-product-preview-style",
    style,
  );
}

async function pointOn(target: Locator): Promise<Point> {
  // Pausing JS time does not flush Chromium's native scroll event queue.
  // Listen before scrolling and require each moved ancestor's real event;
  // otherwise a delayed setup scroll can correctly cancel the next hold.
  const scrollState = gesturePages.has(target.page())
    ? await target.evaluateHandle((element) => {
        const positions: {
          element: Element;
          seenLeft: number;
          seenTop: number;
        }[] = [];
        for (
          let ancestor: Element | null = element;
          ancestor;
          ancestor = ancestor.parentElement
        ) {
          positions.push({
            element: ancestor,
            seenLeft: ancestor.scrollLeft,
            seenTop: ancestor.scrollTop,
          });
        }
        const listener = (event: Event) => {
          const scroller =
            event.target === document
              ? document.scrollingElement
              : event.target;
          const position = positions.find((item) => item.element === scroller);
          if (position) {
            position.seenLeft = position.element.scrollLeft;
            position.seenTop = position.element.scrollTop;
          }
        };
        window.addEventListener("scroll", listener, true);
        return { positions, listener };
      })
    : null;
  const settleScroll = async () => {
    if (!scrollState) return;
    await expect
      .poll(() =>
        scrollState.evaluate(({ positions }) =>
          positions.every(
            ({ element, seenLeft, seenTop }) =>
              element.scrollLeft === seenLeft && element.scrollTop === seenTop,
          ),
        ),
      )
      .toBe(true);
  };
  try {
    await target.scrollIntoViewIfNeeded();
    await settleScroll();
    // Scrolling a taller card schedules portal remeasurement on the next frame.
    // Require the actual target to become hit-tested after that scroll settles.
    await expect
      .poll(() =>
        target.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const hit = document.elementFromPoint(
            box.x + box.width / 2,
            box.y + box.height / 2,
          );
          return hit !== null && element.contains(hit);
        }),
      )
      .toBe(true);
    await settleScroll();
    const box = (await target.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  } finally {
    if (scrollState) {
      await scrollState.evaluate(({ listener }) =>
        window.removeEventListener("scroll", listener, true),
      );
      await scrollState.dispose();
    }
  }
}

async function touch(
  session: CDPSession,
  type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
  points: Point[],
) {
  await session.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: points.map((point, index) => ({ ...point, id: index + 1 })),
  });
}

async function touchPage(browser: Browser, locale: "en" | "he", width: number) {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    ignoreHTTPSErrors: test.info().project.use.ignoreHTTPSErrors,
    hasTouch: true,
    isMobile: true,
    viewport: { width, height: width < 500 ? 900 : 1180 },
  });
  const page = await context.newPage();
  await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
  await ready(page, locale);
  // A compositor-driven rail keeps moving even when the JS clock is paused.
  // Stop decorative motion through its real setting before targeting a hold.
  await page.evaluate(
    (detail) =>
      window.dispatchEvent(
        new CustomEvent("miro-animation-settings-change", { detail }),
      ),
    {
      ...DEFAULT_ANIMATION_SETTINGS,
      features: {
        ...DEFAULT_ANIMATION_SETTINGS.features,
        ambientMotion: false,
      },
    },
  );
  // Pause after hydration so the 499/500ms boundary is measured exactly.
  await page.clock.install({ time: new Date("2026-10-11T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-10-11T00:01:00Z"));
  gesturePages.add(page);
  const session = await context.newCDPSession(page);
  return { context, page, session };
}

for (const locale of ["en", "he"] as const) {
  test(`${locale}: grid and rail separate purchase details, identifiers and actions`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1100 });
    await ready(page, locale);
    for (const kind of ["grid", "rail"] as const) {
      const card = productCard(page, kind);
      const sections = card.locator("[data-product-section]");
      await expect(sections).toHaveCount(5);
      expect(
        await sections.evaluateAll((elements) =>
          elements.map((element) =>
            element.getAttribute("data-product-section"),
          ),
        ),
      ).toEqual(["image", "identifiers", "details", "pricing", "actions"]);
      const source = card.locator('[data-preview-source="true"]');
      await expect(source).toHaveCount(1);
      await expect(
        source.locator('[data-product-section="actions"]'),
      ).toHaveCount(0);
      expect(
        await sections.evaluateAll((elements) => {
          // The compact price panel follows the summary and owns its top divider.
          const regions = elements.map((element) =>
            element.getAttribute("data-product-section") === "pricing"
              ? element.closest(".sf-card-media-tools")!
              : element,
          );
          return regions.slice(1).every((element, index) => {
            const previous = regions[index];
            return (
              parseFloat(getComputedStyle(element).borderTopWidth) > 0 ||
              parseFloat(getComputedStyle(previous).borderBottomWidth) > 0
            );
          });
        }),
      ).toBe(true);
    }
  });
}

for (const kind of ["grid", "rail"] as const) {
  test(`${kind}: hover obeys the preview toggle; the eye button always opens it`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Desktop hover requires a fine pointer");
    await page.setViewportSize({ width: 1440, height: 1100 });
    await ready(page, "en");
    if (kind === "rail") {
      // Pause through the real control so pointer targets remain stable.
      await page.locator(".sf-moving-rail-toggle").first().click();
      await expect(
        page.locator(".sf-moving-rail-viewport").first(),
      ).toHaveAttribute("data-paused", "true");
    }
    const card = productCard(page, kind);
    for (const section of ["image", "details"] as const) {
      await card.locator(`[data-product-section="${section}"]`).hover();
      await page.waitForTimeout(400);
      if (PRODUCT_PREVIEW_HOVER_ENABLED) {
        await expect(
          page.locator('.sf-hover-preview[data-state="open"]'),
        ).toBeVisible();
        await page.mouse.move(0, 0);
        await expect(page.locator(".sf-hover-preview")).toHaveCount(0);
      } else {
        await expect(card).not.toHaveAttribute("data-preview-intent", "true");
        await expect(page.locator(".sf-hover-preview")).toHaveCount(0);
      }
    }
    for (const target of [
      card.locator('[data-product-section="pricing"]'),
      card.locator(".sf-card-meta-band"),
    ]) {
      await target.hover();
      await page.waitForTimeout(400);
      await expect(card).not.toHaveAttribute("data-preview-intent", "true");
      await expect(page.locator(".sf-hover-preview")).toHaveCount(0);
    }
    await card.locator('[data-product-section="actions"]').hover();
    await page.waitForTimeout(400);
    await expect(card).not.toHaveAttribute("data-preview-intent", "true");
    await expect(page.locator(".sf-hover-preview")).toHaveCount(0);
    await previewButton(card, kind).click();
    await expect(
      page.locator('.sf-hover-preview[data-state="open"]'),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".sf-hover-preview")).toHaveCount(0);
  });

  test(`${kind}: bottom actions stay hit-tested and clickable when the popup is open`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Desktop verifies physical hover-to-footer travel");
    test.skip(
      !PRODUCT_PREVIEW_HOVER_ENABLED,
      "Source-action clearance requires the temporarily disabled hover trigger",
    );
    await page.setViewportSize({ width: 1440, height: 1100 });
    for (const style of [
      "soft-reveal",
      "3d-pop-up",
      "3d-pop-up-smooth",
    ] as const) {
      await ready(page, "en", style);
      const card = productCard(page, kind);
      const image = card.locator('[data-product-section="image"]');
      await image.scrollIntoViewIfNeeded();
      await image.hover();
      const preview = page.locator('.sf-hover-preview[data-state="open"]');
      await expect(preview).toBeVisible();
      const actions = card.locator('[data-product-section="actions"]');
      const footerTop = (await actions.boundingBox())!.y;
      const animationBounds = await preview.evaluate((element) => {
        const animation = element.getAnimations()[0];
        const duration = Number(animation.effect!.getTiming().duration);
        animation.pause();
        return [0, duration / 2, duration].map((time) => {
          animation.currentTime = time;
          return { time, bottom: element.getBoundingClientRect().bottom };
        });
      });
      for (const frame of animationBounds) {
        expect(
          frame.bottom,
          `${kind} ${style} at ${frame.time}ms covers the original actions`,
        ).toBeLessThanOrEqual(footerTop + 0.5);
      }
      const link = actions.locator("a").first();
      const destination = new URL(
        (await link.getAttribute("href"))!,
        page.url(),
      ).href;
      await pointOn(link);
      // Actual activation also verifies that the portal cannot steal the click.
      await link.click();
      await expect(page).toHaveURL(destination);
      // A streamed route can commit its URL before the detail page mounts.
      await expect(
        page.locator(".sf-product-detail #product-title"),
      ).toBeVisible();
      await expect(page.locator('[data-route-loading="true"]')).toHaveCount(0);
    }
  });
}

test("a 320×240 fine-pointer viewport keeps compact details, close and original actions usable", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "This compact layout exercises fine-pointer hover");
  test.skip(
    !PRODUCT_PREVIEW_HOVER_ENABLED,
    "Compact source previews require the temporarily disabled hover trigger",
  );
  await page.setViewportSize({ width: 320, height: 240 });
  await ready(page, "en");
  const card = productCard(page, "grid");
  // Place the real card's footer near the top to reproduce the tightest room
  // without depending on the catalog's changing height or surrounding content.
  await card.evaluate((element) => {
    const cardElement = element as HTMLElement;
    Object.assign(cardElement.style, {
      position: "fixed",
      left: "16px",
      top: "0px",
      width: "288px",
      zIndex: "999",
      transform: "none",
    });
    const actions = cardElement.querySelector(
      '[data-product-section="actions"]',
    )!;
    // The optional identifier block now follows the preview-eligible details.
    // Keep those details visible above the actions in this short-window fixture.
    cardElement.style.top = `${200 - actions.getBoundingClientRect().top}px`;
  });
  const actions = card.locator('[data-product-section="actions"]');
  await expect
    .poll(async () => (await actions.boundingBox())!.y)
    .toBeCloseTo(200, 0);
  const sourceDetails = card.locator('[data-product-section="details"]');
  const box = (await sourceDetails.boundingBox())!;
  const hoverPoint = {
    x: box.x + box.width / 2,
    y: Math.max(24, Math.min(76, box.y + box.height - 16)),
  };
  expect(
    await sourceDetails.evaluate((element, point) => {
      const hit = document.elementFromPoint(point.x, point.y);
      return hit !== null && element.contains(hit);
    }, hoverPoint),
  ).toBe(true);
  await page.mouse.move(hoverPoint.x, hoverPoint.y);
  const preview = page.locator('.sf-hover-preview[data-state="open"]');
  await expect(preview).toHaveAttribute("data-compact-source-preview", "true");
  await expect(preview).toHaveAttribute("data-minimal-source-preview", "true");
  await page.waitForTimeout(400);
  const details = preview.getByRole("region", { name: "Product details" });
  await expect(details).toBeVisible();
  expect((await details.boundingBox())!.height).toBeGreaterThan(20);
  await details.focus();
  await details.press("End");
  await expect
    .poll(() => details.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  await pointOn(actions.locator("a").first());
  const close = preview.locator(".sf-hover-preview-close");
  await pointOn(close);
  await close.click();
  await expect(page.locator(".sf-hover-preview")).toHaveCount(0);
});

for (const { name, width, locale, kind } of [
  { name: "phone grid", width: 390, locale: "en", kind: "grid" },
  { name: "tablet grid", width: 820, locale: "he", kind: "grid" },
  { name: "phone rail", width: 390, locale: "en", kind: "rail" },
] as const) {
  test(`${name}: a 500ms hold previews and release does not navigate`, async ({
    browser,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "Native held touch uses Chromium CDP",
    );
    const { context, page, session } = await touchPage(browser, locale, width);
    try {
      const card = productCard(page, kind);
      const source = card.locator('[data-preview-source="true"]');
      const point = await pointOn(
        card.locator('[data-product-section="image"]'),
      );
      const originalUrl = page.url();
      await touch(session, "touchStart", [point]);
      await expect(card).toHaveAttribute("data-preview-pressing", "true");
      if (kind === "rail") {
        await expect(source).toHaveCSS("transform", "none");
        await expect(source).toHaveCSS("box-shadow", "none");
      } else {
        await expect
          .poll(() =>
            source.evaluate((element) => getComputedStyle(element).transform),
          )
          .not.toBe("none");
      }
      await page.clock.fastForward(499);
      await expect(page.locator(".sf-hover-preview")).toHaveCount(0);
      await page.clock.fastForward(1);
      await page.clock.runFor(20);
      await expect(
        page.locator('.sf-hover-preview[data-state="open"]'),
      ).toBeVisible();
      await touch(session, "touchEnd", []);
      await page.clock.runFor(400);
      await expect(page).toHaveURL(originalUrl);
      await expect(
        page.locator('.sf-hover-preview[data-state="open"]'),
      ).toBeVisible();
      await expect(card).not.toHaveAttribute("data-preview-pressing", "true");
    } finally {
      await context.close();
    }
  });
}

test("a native short tap keeps normal product navigation", async ({
  browser,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Native touch sequence uses Chromium CDP",
  );
  const { context, page, session } = await touchPage(browser, "en", 390);
  try {
    const media = productCard(page, "grid").locator(".sf-product-media");
    const destination = new URL((await media.getAttribute("href"))!, page.url())
      .href;
    const point = await pointOn(media);
    await touch(session, "touchStart", [point]);
    await page.clock.fastForward(100);
    await touch(session, "touchEnd", []);
    await expect(page).toHaveURL(destination);
    await expect(page.locator(".sf-hover-preview")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

for (const cancellation of [
  "movement",
  "scroll",
  "pointer cancellation",
  "multitouch",
] as const) {
  test(`${cancellation} cancels native touch hold without opening a popup`, async ({
    browser,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "Native cancellation and contacts use Chromium CDP",
    );
    const { context, page, session } = await touchPage(browser, "en", 390);
    try {
      const card = productCard(page, "grid");
      const point = await pointOn(
        card.locator('[data-product-section="image"]'),
      );
      const originalUrl = page.url();
      await touch(session, "touchStart", [point]);
      await expect(card).toHaveAttribute("data-preview-pressing", "true");
      await page.clock.fastForward(200);
      if (cancellation === "movement") {
        await touch(session, "touchMove", [{ x: point.x + 30, y: point.y }]);
      } else if (cancellation === "scroll") {
        await page.evaluate(() => window.scrollBy(0, 80));
      } else if (cancellation === "pointer cancellation") {
        await touch(session, "touchCancel", []);
      } else {
        await touch(session, "touchStart", [
          point,
          { x: point.x + 25, y: point.y + 25 },
        ]);
      }
      await page.clock.runFor(700);
      await expect(card).not.toHaveAttribute("data-preview-pressing", "true");
      await expect(page.locator(".sf-hover-preview")).toHaveCount(0);
      if (cancellation !== "pointer cancellation") {
        await touch(session, "touchCancel", []);
      }
      await expect(page).toHaveURL(originalUrl);
    } finally {
      await context.close();
    }
  });
}

test("holding bottom actions never starts preview and release still activates their link", async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Native held touch uses Chromium CDP");
  const { context, page, session } = await touchPage(browser, "en", 390);
  try {
    const card = productCard(page, "grid");
    const link = card.locator('[data-product-section="actions"] a').first();
    const destination = new URL((await link.getAttribute("href"))!, page.url())
      .href;
    const point = await pointOn(link);
    await touch(session, "touchStart", [point]);
    await page.clock.runFor(700);
    await expect(card).not.toHaveAttribute("data-preview-pressing", "true");
    await expect(page.locator(".sf-hover-preview")).toHaveCount(0);
    await touch(session, "touchEnd", []);
    await expect(page).toHaveURL(destination);
  } finally {
    await context.close();
  }
});

test("pen pointer hold uses the same 500ms preview feedback", async ({
  browser,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "The tablet fixture runs alongside native touch coverage",
  );
  const { context, page, session } = await touchPage(browser, "he", 820);
  try {
    const card = productCard(page, "grid");
    const source = card.locator('[data-preview-source="true"]');
    const point = await pointOn(card.locator('[data-product-section="image"]'));
    // Chromium's protocol provides a genuine pen pointer even though the
    // higher-level Playwright mouse/touch APIs cannot specify pointerType.
    await session.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      pointerType: "pen",
      button: "left",
      buttons: 1,
      clickCount: 1,
      ...point,
    });
    await expect(card).toHaveAttribute("data-preview-pressing", "true");
    await expect
      .poll(() =>
        source.evaluate((element) => getComputedStyle(element).transform),
      )
      .not.toBe("none");
    await page.clock.fastForward(499);
    await expect(page.locator(".sf-hover-preview")).toHaveCount(0);
    await page.clock.fastForward(1);
    await page.clock.runFor(20);
    await expect(
      page.locator('.sf-hover-preview[data-state="open"]'),
    ).toBeVisible();
    await session.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      pointerType: "pen",
      button: "left",
      buttons: 0,
      clickCount: 1,
      ...point,
    });
    await expect(card).not.toHaveAttribute("data-preview-pressing", "true");
  } finally {
    await context.close();
  }
});
