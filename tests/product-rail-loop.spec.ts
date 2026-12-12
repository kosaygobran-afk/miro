import { expect, test, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";
import { DEFAULT_ANIMATION_SETTINGS } from "../src/lib/animation-settings";

async function ready(
  page: Page,
  locale: "he" | "en",
  appearanceVersion: "1" | "2",
) {
  await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
  await page.goto(`/${locale}`);
  await enableMotion(page, appearanceVersion);
  const rail = page.locator(".sf-moving-rail-section");
  await expect(rail.locator(".sf-moving-rail-viewport")).not.toHaveAttribute(
    "data-static",
    "true",
  );
  return rail;
}

async function enableMotion(page: Page, appearanceVersion: "1" | "2") {
  await expect(page.locator("html")).toHaveAttribute(
    "data-motion-ready",
    "true",
  );
  await page.evaluate(
    (detail) =>
      window.dispatchEvent(
        new CustomEvent("miro-animation-settings-change", { detail }),
      ),
    {
      ...DEFAULT_ANIMATION_SETTINGS,
      enabled: true,
      appearanceVersion,
    },
  );
}

async function inspectLoop(rail: Locator) {
  return rail.locator(".sf-moving-rail-track").evaluate((element) => {
    const animation = element
      .getAnimations()
      .find(
        (a) =>
          a instanceof CSSAnimation && a.animationName === "sf-rail-scroll",
      )!;
    animation.pause();
    const duration = Number(animation.effect!.getTiming().duration);
    const shift = parseFloat(
      getComputedStyle(element).getPropertyValue("--sf-rail-shift"),
    );
    const viewport = element.parentElement!;
    const bounds = viewport.getBoundingClientRect();
    const padding = getComputedStyle(viewport);
    const left = bounds.left + parseFloat(padding.paddingLeft);
    const right = bounds.right - parseFloat(padding.paddingRight);
    const samples = [0, 0.5, 0.9999, 1.0001, 2.5].map((phase) => {
      animation.currentTime = phase * duration;
      const segments = Array.from(element.children, (child) =>
        child.getBoundingClientRect(),
      );
      return {
        covered:
          Math.min(...segments.map((r) => r.left)) <= left + 1 &&
          Math.max(...segments.map((r) => r.right)) >= right - 1,
        cards: Array.from(
          element.querySelectorAll<HTMLElement>(".sf-moving-rail-item"),
          (card) => ({
            href: card.querySelector("a")!.getAttribute("href"),
            x: card.getBoundingClientRect().left,
            width: card.getBoundingClientRect().width,
          }),
        ).filter(
          (card) =>
            card.width > 0 && card.x >= left + 20 && card.x <= right - 20,
        ),
      };
    });
    const beforeWrap = samples[2].cards;
    const afterWrap = samples[3].cards;
    const tolerance = Math.abs(shift) * 0.0002 + 1;
    return {
      shift,
      speed: Math.abs(shift) / (duration / 1000),
      infinite: animation.effect!.getTiming().iterations === Infinity,
      covered: samples.every((sample) => sample.covered),
      seam:
        beforeWrap.length > 0 &&
        beforeWrap.every((a) =>
          afterWrap.some(
            (b) => a.href === b.href && Math.abs(a.x - b.x) < tolerance,
          ),
        ),
    };
  });
}

async function centerLoop(track: Locator) {
  await track.evaluate((element) => {
    const animation = element.getAnimations()[0];
    animation.currentTime = Number(animation.effect!.getTiming().duration) / 2;
  });
}

async function position(track: Locator) {
  return track.evaluate(
    (element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).m41,
  );
}

async function visibleProductLink(viewport: Locator) {
  return viewport.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    for (const link of element.querySelectorAll<HTMLAnchorElement>(
      "a.sf-moving-rail-media, a.sf-moving-rail-card[data-preview-source]",
    )) {
      const card = link.getBoundingClientRect();
      const left = Math.max(card.left, bounds.left, 0);
      const right = Math.min(card.right, bounds.right, innerWidth);
      const top = Math.max(card.top, bounds.top, 0);
      const bottom = Math.min(card.bottom, bounds.bottom, innerHeight);
      if (right - left < 28 || bottom - top < 28) continue;
      const x = Math.round((left + right) / 2);
      const y = Math.round((top + bottom) / 2);
      if (link.contains(document.elementFromPoint(x, y))) {
        return { x, y, href: link.href };
      }
    }
    return null;
  });
}

test("brand artwork displays its colors at rest in every theme and appearance", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
  await page.goto("/en");
  await expect(page.locator("html")).toHaveAttribute(
    "data-motion-ready",
    "true",
  );
  const rail = page.locator(".sf-company-rail");
  const tile = rail.locator(".sf-company-mark").first();
  const image = tile.locator("img");
  await image.evaluate(async (element: HTMLImageElement) => {
    // Use a bundled mark regardless of the current Store Design configuration.
    element.src = "/images/brands/ibm.svg";
    await element.decode();
  });
  await tile.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);

  for (const appearance of ["1", "2"]) {
    for (const theme of ["light", "medium", "dark"]) {
      await page.evaluate(
        ({ appearance, theme }) => {
          document.documentElement.dataset.appearanceVersion = appearance;
          document.documentElement.dataset.theme = theme;
        },
        { appearance, theme },
      );
      await expect(image).toHaveCSS("filter", "none");
      await expect(image).toHaveCSS("opacity", "1");
      let normalBackground = "";
      for (const background of ["theme", "white"]) {
        await rail.evaluate((element, value) => {
          element.setAttribute("data-dark-logo-background", value);
        }, background);

        if (theme === "dark" && background === "theme") {
          await expect(tile).toHaveCSS(
            "background-image",
            /^radial-gradient\(/,
          );
        } else if (theme === "dark") {
          await expect(tile).toHaveCSS("background-image", "none");
          await expect(tile).toHaveCSS(
            "background-color",
            "rgb(255, 255, 255)",
          );
        } else if (background === "theme") {
          normalBackground = await tile.evaluate(
            (element) => getComputedStyle(element).background,
          );
        } else {
          await expect(tile).toHaveCSS("background", normalBackground);
        }
        const pixels = await sharp(await image.screenshot())
          .removeAlpha()
          .raw()
          .toBuffer();
        const blue = Buffer.from([5, 47, 173]);
        expect(
          pixels.some(
            (_, offset) =>
              offset % 3 === 0 &&
              pixels.subarray(offset, offset + 3).equals(blue),
          ),
          `${theme} version ${appearance} with ${background} paints the original blue`,
        ).toBe(true);
      }
    }
  }
});

test("brand rail follows mouse drags in both directions and observes the published idle delay", async ({
  page,
}) => {
  await page.clock.install();
  await ready(page, "en", "2");
  const viewport = page.locator(".sf-company-viewport");
  const track = viewport.locator(".sf-company-track");
  const idleMs = Number(await viewport.getAttribute("data-rail-idle-ms"));
  expect(idleMs).toBeGreaterThanOrEqual(1_000);
  expect(idleMs).toBeLessThanOrEqual(300_000);
  await viewport.hover();
  await expect(viewport).toHaveAttribute("data-paused", "true");
  await centerLoop(track);
  const initial = await position(track);
  const box = (await viewport.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.down();
  await page.mouse.move(x - 100, y, { steps: 4 });
  const pulledLeft = await position(track);
  expect(initial - pulledLeft).toBeGreaterThanOrEqual(99);
  expect(initial - pulledLeft).toBeLessThanOrEqual(156);
  await page.mouse.move(x + 50, y, { steps: 4 });
  const pulledRight = await position(track);
  expect(pulledRight - pulledLeft).toBeGreaterThanOrEqual(149);
  expect(pulledRight - pulledLeft).toBeLessThanOrEqual(234);
  await page.clock.fastForward(idleMs + 1_000);
  await expect(viewport).toHaveAttribute("data-paused", "true");
  await page.mouse.up();
  await page.clock.fastForward(idleMs + 1_000);
  await expect(viewport).toHaveAttribute("data-paused", "true");
  await page.mouse.move(0, 0);
  await page.clock.fastForward(idleMs / 2);
  await expect(viewport).toHaveAttribute("data-paused", "true");
  await viewport.hover();
  await page.mouse.move(0, 0);
  await page.clock.fastForward(idleMs / 2);
  await expect(viewport).toHaveAttribute("data-paused", "true");
  await page.clock.fastForward(idleMs / 2 + 500);
  await expect(viewport).not.toHaveAttribute("data-paused", "true");
  await expect.poll(() => position(track)).not.toBeCloseTo(pulledRight, 0);
  await viewport.focus();
  await centerLoop(track);
  const beforeKey = await position(track);
  await page.keyboard.press("ArrowRight");
  expect(await position(track)).toBeLessThan(beforeKey);
});

for (const pointerType of ["touch", "pen"] as const) {
  test(`brand rail supports horizontal ${pointerType} gestures`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    await ready(page, "he", "2");
    const viewport = page.locator(".sf-company-viewport");
    const track = viewport.locator(".sf-company-track");
    await viewport.scrollIntoViewIfNeeded();
    const box = (await viewport.boundingBox())!;
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + box.height / 2);
    const input = await page.context().newCDPSession(page);
    if (pointerType === "touch") {
      await input.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    }
    const gesture = async (action: "start" | "move" | "end", point: number) => {
      if (pointerType === "touch") {
        await input.send("Input.dispatchTouchEvent", {
          type: { start: "touchStart", move: "touchMove", end: "touchEnd" }[
            action
          ] as "touchStart" | "touchMove" | "touchEnd",
          touchPoints: action === "end" ? [] : [{ x: point, y }],
        });
      } else {
        await input.send("Input.dispatchMouseEvent", {
          type: {
            start: "mousePressed",
            move: "mouseMoved",
            end: "mouseReleased",
          }[action] as "mousePressed" | "mouseMoved" | "mouseReleased",
          pointerType,
          x: point,
          y,
          button: "left",
          buttons: action === "end" ? 0 : 1,
          clickCount: 1,
        });
      }
    };

    await gesture("start", x);
    await expect(viewport).toHaveAttribute("data-paused", "true");
    await centerLoop(track);
    const initial = await position(track);
    await gesture("move", x - 85);
    const pulledLeft = await position(track);
    expect(pulledLeft).toBeLessThan(initial - 84);
    await gesture("move", x + 55);
    expect(await position(track)).toBeGreaterThan(pulledLeft + 139);
    await gesture("end", x + 55);
    if (pointerType === "pen") {
      await input.send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        pointerType,
        x: 0,
        y: 0,
      });
    }
    await expect(viewport).toHaveAttribute("data-paused", "true");
    await page.clock.runFor(1_200);
    await page.clock.fastForward(11_000);
    await expect(viewport).not.toHaveAttribute("data-paused", "true");
  });
}

test("related products stay still after a drag and resume from that position", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install();
  await page.goto(
    process.env.PRODUCT_RAIL_DETAIL_PATH ??
      "/en/store/cameras/hikvision-bullet-ip-camera-4-mp-colorvu",
  );
  await enableMotion(page, "2");
  const related = page.locator("[data-related-products]");
  const viewport = related.getByRole("group", {
    name: "More from this collection",
  });
  if (
    !(await viewport.evaluate(
      (element) => element.scrollWidth > element.clientWidth,
    ))
  ) {
    // Keep the original three-product fixture usable. The dedicated overflow
    // scenario exercises the authored viewport width without this fallback.
    await page.addStyleTag({
      content:
        "[data-related-products] [data-rail-viewport][id] { inline-size: 160px; }",
    });
  }
  const offset = () => viewport.evaluate((element) => element.scrollLeft);
  await viewport.scrollIntoViewIfNeeded();
  await expect(
    related.getByRole("button", { name: "Pause related products" }),
  ).toBeVisible();
  const startingOffset = await offset();
  await expect.poll(offset).toBeGreaterThan(startingOffset);

  const box = (await viewport.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  const beforeDrag = await offset();
  await page.mouse.down();
  await page.mouse.move(x - 60, y, { steps: 4 });
  // Holding still before release parks the rail without a fling.
  await page.clock.runFor(150);
  await page.mouse.up();
  expect((await offset()) - beforeDrag).toBeGreaterThan(57);
  await page.mouse.move(0, 0);
  const parked = await offset();
  await page.clock.fastForward(9_000);
  expect(await offset()).toBe(parked);
  await page.clock.fastForward(2_000);
  await expect.poll(offset).not.toBe(parked);
});

test("product rail touch flick settles without stealing vertical scroll or taps", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const rail = await ready(page, "en", "2");
  const viewport = rail.locator(".sf-moving-rail-viewport");
  const track = viewport.locator(".sf-moving-rail-track");
  await viewport.scrollIntoViewIfNeeded();
  const box = (await viewport.boundingBox())!;
  const x = Math.round(box.x + Math.min(box.width - 30, 330));
  const y = Math.round(box.y + box.height / 2);
  const input = await page.context().newCDPSession(page);
  await input.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  // Leave enough room to measure the fast glide without crossing the seam.
  await track.evaluate((element) => {
    const animation = element.getAnimations()[0];
    animation.currentTime =
      Number(animation.effect!.getTiming().duration) * 0.1;
  });
  const time = Date.now() / 1000;
  await input.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
    timestamp: time,
  });
  await expect(viewport).toHaveAttribute("data-rail-pressing", "true");
  await expect(track).toHaveCSS("animation-play-state", "paused");
  await expect(viewport).toHaveAttribute("data-paused", "true");
  const start = await position(track);
  const scrollBeforeFlick = await page.evaluate(() => window.scrollY);
  await input.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: x - 36, y: y - 40 }],
    timestamp: time + 0.025,
  });
  await input.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: x - 76, y: y - 72 }],
    timestamp: time + 0.05,
  });
  const released = await position(track);
  expect(start - released).toBeGreaterThan(88);
  expect(start - released).toBeLessThan(119);
  await input.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
    timestamp: time + 0.055,
  });
  await expect(viewport).toHaveAttribute("data-rail-pressing", "true");
  await expect(viewport).toHaveAttribute("data-paused", "true");
  await expect.poll(() => position(track)).toBeLessThan(released - 20);
  await expect(page).toHaveURL(/\/en$/);
  await expect(viewport).not.toHaveAttribute("data-rail-dragging", "true");
  await expect(viewport).not.toHaveAttribute("data-rail-pressing", "true");
  await page.waitForTimeout(850);
  const settled = await position(track);
  expect(released - settled).toBeGreaterThan(245);
  expect(released - settled).toBeLessThanOrEqual(275);
  await page.waitForTimeout(250);
  expect(await position(track)).toBeCloseTo(settled, 0);
  await expect(viewport).toHaveAttribute("data-paused", "true");

  const verticalStart = await page.evaluate(() => window.scrollY);
  expect(verticalStart).toBe(scrollBeforeFlick);
  const viewportBox = (await viewport.boundingBox())!;
  const touchX = Math.round(viewportBox.x + viewportBox.width / 2);
  const touchY = Math.round(viewportBox.y + viewportBox.height / 2);
  await input.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: touchX, y: touchY }],
  });
  await page.waitForTimeout(50);
  await input.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: touchX, y: touchY - 90 }],
  });
  await page.waitForTimeout(50);
  await input.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(verticalStart + 30);

  const tapPoint = await visibleProductLink(viewport);
  expect(tapPoint).not.toBeNull();
  await input.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: tapPoint!.x, y: tapPoint!.y }],
  });
  await input.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(page).toHaveURL(tapPoint!.href);
});

for (const locale of ["en", "he"] as const) {
  test(`${locale}: a slow pull, reversal and lift stay at the signed sub-card position`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 402, height: 844 });
    const rail = await ready(page, locale, "2");
    const viewport = rail.locator(".sf-moving-rail-viewport");
    const track = viewport.locator(".sf-moving-rail-track");
    await viewport.scrollIntoViewIfNeeded();
    const box = (await viewport.boundingBox())!;
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + box.height / 2);
    const input = await page.context().newCDPSession(page);
    await input.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    const time = Date.now() / 1000;
    await input.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
      timestamp: time,
    });
    await expect(track).toHaveCSS("animation-play-state", "paused");
    await centerLoop(track);
    const start = await position(track);
    for (const [dx, elapsed] of [
      [-20, 60],
      [-40, 120],
      [-60, 180],
      [0, 340],
      [12, 380],
      [24, 420],
    ]) {
      await input.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x + dx, y }],
        timestamp: time + elapsed / 1000,
      });
      expect((await position(track)) - start).toBeCloseTo(dx, 0);
    }
    await input.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
      timestamp: time + 0.43,
    });
    await expect(viewport).not.toHaveAttribute("data-rail-dragging", "true");
    await expect(viewport).not.toHaveAttribute("data-rail-coasting", "");
    await page.waitForTimeout(450);
    expect((await position(track)) - start).toBeCloseTo(24, 0);
    await expect(page.locator(".sf-hover-preview")).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/${locale}$`));
  });
}

test("a sideways swipe over a catalog card keeps the page still", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/store/cameras");
  await enableMotion(page, "2");
  const card = page.locator(".sf-catalog-grid > .sf-product-card").first();
  await card.scrollIntoViewIfNeeded();
  const box = (await card.boundingBox())!;
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + Math.min(box.height / 2, 240));
  const input = await page.context().newCDPSession(page);
  await input.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const scrollY = () => page.evaluate(() => window.scrollY);
  const start = await scrollY();
  const swipe = async (points: { x: number; y: number }[]) => {
    await input.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (const point of points) {
      await input.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [point],
      });
    }
    await input.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  };
  await swipe([
    { x: x - 38, y: y - 12 },
    { x: x - 65, y: y - 85 },
  ]);
  expect(await scrollY()).toBe(start);
  await expect(page).toHaveURL(/\/en\/store\/cameras$/);
  await swipe([
    { x: x - 5, y: y - 45 },
    { x: x - 9, y: y - 100 },
  ]);
  await expect.poll(scrollY).toBeGreaterThan(start + 20);
});

test("fast mouse pulls accelerate and coast, then a new press stops the rail", async ({
  page,
}) => {
  await page.setViewportSize({ width: 402, height: 844 });
  const rail = await ready(page, "en", "2");
  const viewport = rail.locator(".sf-moving-rail-viewport");
  const track = viewport.locator(".sf-moving-rail-track");
  await viewport.hover();
  const box = (await viewport.boundingBox())!;
  const input = await page.context().newCDPSession(page);
  const time = Date.now() / 1000;
  const pointer = (
    type: "mousePressed" | "mouseMoved" | "mouseReleased",
    dx: number,
    ms: number,
  ) =>
    input.send("Input.dispatchMouseEvent", {
      type,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      pointerType: "mouse",
      clickCount: 1,
      x: Math.round(box.x + box.width * 0.75) + dx,
      y: Math.round(box.y + box.height / 2),
      timestamp: time + ms / 1000,
    });
  await pointer("mousePressed", 0, 0);
  await centerLoop(track);
  const start = await position(track);
  for (const step of [1, 2, 3, 4])
    await pointer("mouseMoved", -20 * step, 10 * step);
  const pulled = await position(track);
  expect(start - pulled).toBeGreaterThan(110);
  expect(start - pulled).toBeLessThan(125);
  await pointer("mouseReleased", -80, 45);
  await expect(viewport).toHaveAttribute("data-rail-coasting", "");
  await pointer("mousePressed", -80, 80);
  await expect(viewport).not.toHaveAttribute("data-rail-coasting", "");
  const stopped = await position(track);
  await pointer("mouseReleased", -80, 100);
  await page.waitForTimeout(300);
  expect(await position(track)).toBeCloseTo(stopped, 0);
  await expect(page).toHaveURL(/\/en$/);
});

test("product rail held touch does not fling after the finger stops", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const rail = await ready(page, "en", "2");
  const viewport = rail.locator(".sf-moving-rail-viewport");
  const track = viewport.locator(".sf-moving-rail-track");
  await viewport.scrollIntoViewIfNeeded();
  const box = (await viewport.boundingBox())!;
  const x = Math.round(box.x + Math.min(box.width - 30, 330));
  const y = Math.round(box.y + box.height / 2);
  const input = await page.context().newCDPSession(page);
  await input.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await centerLoop(track);
  await input.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
  });
  await page.waitForTimeout(40);
  await input.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: x - 40, y }],
  });
  await page.waitForTimeout(40);
  await input.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: x - 84, y }],
  });
  await expect(viewport).toHaveAttribute("data-rail-dragging", "true");
  // Keep the finger stationary beyond the release window before lifting.
  await page.waitForTimeout(220);
  // A small vertical adjustment cannot refresh an old horizontal release speed.
  await input.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: x - 84, y: y + 12 }],
  });
  await expect(viewport).toHaveAttribute("data-rail-dragging", "true");
  const held = await position(track);
  await input.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(viewport).not.toHaveAttribute("data-rail-dragging", "true");
  await page.waitForTimeout(450);
  expect(await position(track)).toBeCloseTo(held, 0);
});

async function flickFeaturedRail(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  const rail = await ready(page, "en", "2");
  const viewport = rail.locator(".sf-moving-rail-viewport");
  const track = viewport.locator(".sf-moving-rail-track");
  await viewport.scrollIntoViewIfNeeded();
  const box = (await viewport.boundingBox())!;
  const x = Math.round(box.x + Math.min(box.width - 30, 330));
  const y = Math.round(box.y + box.height / 2);
  const input = await page.context().newCDPSession(page);
  await input.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await centerLoop(track);
  const time = Date.now() / 1000;
  await input.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
    timestamp: time,
  });
  await expect(track).toHaveCSS("animation-play-state", "paused");
  for (const step of [1, 2, 3, 4]) {
    await input.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x - step * 25, y }],
      timestamp: time + step * 0.015,
    });
  }
  await expect(viewport).toHaveAttribute("data-rail-dragging", "true");
  await input.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
    timestamp: time + 0.065,
  });
  await expect(viewport).toHaveAttribute("data-rail-coasting", "");
  return { input, viewport, track, rail };
}

test("Pause stops a product glide immediately", async ({ page }) => {
  const { rail, track, viewport } = await flickFeaturedRail(page);
  await rail
    .locator(".sf-moving-rail-toggle")
    .evaluate((button: HTMLButtonElement) => button.click());
  await expect(viewport).not.toHaveAttribute("data-rail-coasting", "");
  const stopped = await position(track);
  await page.waitForTimeout(400);
  expect(await position(track)).toBeCloseTo(stopped, 0);
  await expect(rail.locator(".sf-moving-rail-toggle")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a braking press stops product glide and the next tap opens the touched card", async ({
  page,
}) => {
  const { input, viewport, track } = await flickFeaturedRail(page);
  const brake = await visibleProductLink(viewport);
  expect(brake).not.toBeNull();
  await input.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: brake!.x, y: brake!.y }],
  });
  await expect(viewport).toHaveAttribute("data-rail-braking", "");
  await input.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  const stopped = await position(track);
  await page.waitForTimeout(400);
  expect(await position(track)).toBeCloseTo(stopped, 0);
  await expect(page).toHaveURL(/\/en$/);
  const tap = await visibleProductLink(viewport);
  expect(tap).not.toBeNull();
  await input.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: tap!.x, y: tap!.y }],
  });
  await input.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(page).toHaveURL(tap!.href);
});

for (const version of ["1", "2"] as const) {
  test(`v${version}: a tap on a moving product opens the touched link`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const rail = await ready(page, "en", version);
    const viewport = rail.locator(".sf-moving-rail-viewport");
    await viewport.scrollIntoViewIfNeeded();
    const track = viewport.locator(".sf-moving-rail-track");
    const initial = await position(track);
    await expect.poll(() => position(track)).not.toBe(initial);
    const input = await page.context().newCDPSession(page);
    await input.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    const tap = await visibleProductLink(viewport);
    expect(tap).not.toBeNull();
    await input.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: tap!.x, y: tap!.y }],
    });
    await expect(track).toHaveCSS("animation-play-state", "paused");
    await input.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(page).toHaveURL(tap!.href);
  });
}

for (const locale of ["he", "en"] as const) {
  for (const appearanceVersion of ["1", "2"] as const) {
    for (const width of [390, 1672]) {
      test(`${locale} v${appearanceVersion}: product rail stays filled across repeated loops at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 1000 });
        const rail = await ready(page, locale, appearanceVersion);
        const track = rail.locator(".sf-moving-rail-track");
        let speed: number | undefined;
        for (const count of [null, 1, 2]) {
          // Browser-only short-group geometry; never edits the owner's catalog.
          const style = count
            ? await page.addStyleTag({
                content: `.sf-moving-rail-segment > .sf-moving-rail-item:nth-child(n + ${count + 1}) { display: none; }`,
              })
            : null;
          await expect
            .poll(async () =>
              track.evaluate((element) => {
                const segment =
                  element.firstElementChild!.getBoundingClientRect();
                const gap = parseFloat(getComputedStyle(element).columnGap);
                const stride = segment.width + gap;
                const shift = Math.abs(
                  parseFloat(
                    getComputedStyle(element).getPropertyValue(
                      "--sf-rail-shift",
                    ),
                  ),
                );
                return (
                  Math.abs(stride - shift) < 1 &&
                  element.children.length >=
                    Math.ceil(element.parentElement!.clientWidth / stride) + 1
                );
              }),
            )
            .toBe(true);
          const result = await inspectLoop(rail);
          expect(Math.sign(result.shift)).toBe(locale === "he" ? 1 : -1);
          expect(result.infinite).toBe(true);
          expect(result.covered).toBe(true);
          expect(result.seam).toBe(true);
          if (speed === undefined) speed = result.speed;
          else expect(result.speed).toBeCloseTo(speed, 1);
          await expect(
            rail.locator(
              '.sf-moving-rail-segment[aria-hidden="true"] [tabindex="0"]',
            ),
          ).toHaveCount(0);
          await style?.evaluate((node) => {
            node.parentNode?.removeChild(node);
          });
        }
      });
    }
  }
  test(`${locale}: featured cards follow a drag without opening a product`, async ({
    page,
  }) => {
    const rail = await ready(page, locale, "2");
    const viewport = rail.locator(".sf-moving-rail-viewport");
    const track = viewport.locator(".sf-moving-rail-track");
    await viewport.hover();
    await expect(viewport).toHaveAttribute("data-paused", "true");
    await centerLoop(track);
    const point = await viewport.evaluate((element) => {
      const box = element.getBoundingClientRect();
      for (const link of element.querySelectorAll("a.sf-moving-rail-media")) {
        const card = link.getBoundingClientRect();
        const left = Math.max(card.left, box.left + 30, 0);
        const right = Math.min(card.right, box.right - 110, innerWidth);
        const top = Math.max(card.top, box.top, 90);
        const bottom = Math.min(card.bottom, box.bottom, innerHeight);
        if (right - left > 20 && bottom - top > 20) {
          const x = (left + right) / 2;
          const y = (top + bottom) / 2;
          if (link.contains(document.elementFromPoint(x, y))) return { x, y };
        }
      }
      return null;
    });
    expect(point).not.toBeNull();
    await page.mouse.move(point!.x, point!.y);
    const initial = await position(track);
    await page.mouse.down();
    await page.mouse.move(point!.x + 95, point!.y, { steps: 5 });
    await page.mouse.up();
    expect(await position(track)).toBeGreaterThan(initial + 94);
    await expect(page).toHaveURL(new RegExp(`/${locale}$`));
  });
  test(`${locale}: loop retains pause, popup and static-motion alternatives`, async ({
    page,
  }) => {
    await page.clock.install();
    const rail = await ready(page, locale, "2");
    const viewport = rail.locator(".sf-moving-rail-viewport");
    const track = rail.locator(".sf-moving-rail-track");
    const initialTransform = await track.evaluate(
      (e) => getComputedStyle(e).transform,
    );
    await expect
      .poll(() => track.evaluate((e) => getComputedStyle(e).transform))
      .not.toBe(initialTransform);
    await rail.locator(".sf-moving-rail-toggle").click();
    await expect(viewport).toHaveAttribute("data-paused", "true");
    expect(
      await track.evaluate((e) => getComputedStyle(e).animationPlayState),
    ).toBe("paused");
    await rail.locator(".sf-moving-rail-toggle").click();
    await viewport.hover({ position: { x: 100, y: 40 } });
    await expect(viewport).toHaveAttribute("data-paused", "true");
    const preview = rail
      .locator(
        '.sf-moving-rail-segment:not([aria-hidden="true"]) .sf-moving-rail-preview-button',
      )
      .first();
    await preview.click();
    await expect(
      page.locator('.sf-hover-preview[data-state="open"]'),
    ).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(viewport).toHaveAttribute("data-paused", "true");
    await page.keyboard.press("Escape");
    await expect(preview).toBeFocused();
    await rail.locator(".sf-moving-rail-toggle").focus();
    await page.mouse.move(0, 0);
    await expect(viewport).toHaveAttribute("data-paused", "true");
    await page.clock.fastForward(11_000);
    await expect(viewport).not.toHaveAttribute("data-paused", "true");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(viewport).toHaveAttribute("data-static", "true");
    await expect(rail.locator(".sf-moving-rail-segment")).toHaveCount(1);
    expect(await track.evaluate((e) => getComputedStyle(e).animationName)).toBe(
      "none",
    );
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(viewport).not.toHaveAttribute("data-static", "true");
    await page.evaluate(
      (detail) =>
        window.dispatchEvent(
          new CustomEvent("miro-animation-settings-change", { detail }),
        ),
      { ...DEFAULT_ANIMATION_SETTINGS, enabled: false },
    );
    await expect(viewport).toHaveAttribute("data-static", "true");
    await expect(rail.locator(".sf-moving-rail-segment")).toHaveCount(1);
  });
}
