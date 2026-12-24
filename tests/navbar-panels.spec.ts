import { test, expect, type Locator } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { DEFAULT_ANIMATION_SETTINGS } from "../src/lib/animation-settings";

test.use({ reducedMotion: "reduce" });

async function expectInViewport(panel: Locator) {
  await expect(panel).toBeVisible();
  await expect
    .poll(() =>
      panel.evaluate((node) => {
        const box = node.getBoundingClientRect();
        return (
          box.left >= 15 &&
          box.right <= innerWidth - 15 &&
          box.top >= 0 &&
          box.bottom <= innerHeight - 15
        );
      }),
    )
    .toBe(true);
}

for (const locale of ["he", "en"] as const) {
  test(`${locale}: category panel handles long labels, short windows, motion and collapse`, async ({
    page,
  }) => {
    await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/${locale}`);
    await expect(page.locator("html")).toHaveAttribute(
      "data-motion-ready",
      "true",
    );
    const setSettings = async (version: "1" | "2", micro = true) => {
      await page.evaluate(
        (detail) =>
          window.dispatchEvent(
            new CustomEvent("miro-animation-settings-change", { detail }),
          ),
        {
          ...DEFAULT_ANIMATION_SETTINGS,
          appearanceVersion: version,
          features: {
            ...DEFAULT_ANIMATION_SETTINGS.features,
            microInteractions: micro,
          },
        },
      );
    };
    await setSettings("2");
    const trigger = page.locator(
      ".premium-desktop-nav .premium-disclosure-button",
    );
    const panel = page.locator("#store-navigation");
    for (const viewport of [
      { width: 1200, height: 900 },
      { width: 1440, height: 480 },
      { width: 1920, height: 280 },
      { width: 2560, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await trigger.click();
      await expectInViewport(panel);
      await expect(trigger).toHaveAttribute("aria-expanded", "true");
      const disclosure = await trigger.evaluate((node) => {
        const style = getComputedStyle(node);
        return {
          border: parseFloat(style.borderTopWidth),
          background: style.backgroundColor,
          underline: getComputedStyle(node, "::after").opacity,
          width: node.getBoundingClientRect().width,
          height: node.getBoundingClientRect().height,
        };
      });
      expect(disclosure.border).toBe(0);
      expect(disclosure.background).toBe("rgba(0, 0, 0, 0)");
      expect(disclosure.underline).toBe("1");
      expect(disclosure.width).toBeGreaterThanOrEqual(44);
      expect(disclosure.height).toBeGreaterThanOrEqual(44);
      const links = panel.locator(".premium-category-menu__link");
      expect(await links.count()).toBeGreaterThan(0);
      const list = panel.locator(".premium-category-menu__list");
      if (viewport.height > 480) {
        await expect(
          panel.locator(".premium-category-menu__footer"),
        ).toBeInViewport();
        expect(
          await list.evaluate((node) => getComputedStyle(node).overflowY),
        ).toBe("auto");
      } else {
        expect(
          await panel.evaluate((node) => getComputedStyle(node).overflowY),
        ).toBe("auto");
      }
      await links.last().focus();
      await expect(links.last()).toBeInViewport();
      await page.keyboard.press("Home");
      await expect(links.first()).toBeFocused();
      await page.keyboard.press("End");
      await expect(links.last()).toBeFocused();
      await expect
        .poll(() =>
          panel.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
        )
        .toBe(true);
      await page.keyboard.press("Escape");
      await expect(panel).toHaveCount(0);
      await expect(trigger).toBeFocused();
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await trigger.press("ArrowDown");
    const first = panel.locator(".premium-category-menu__link").first();
    await expect(first).toBeFocused();
    await first.locator(".premium-category-menu__label").evaluate((node) => {
      node.textContent = "Long owner category / קטגוריה ארוכה מאוד ".repeat(8);
    });
    await expect
      .poll(() =>
        panel.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
      )
      .toBe(true);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await first.hover();
    expect(
      await first.evaluate((node) => {
        const row = getComputedStyle(node);
        const label = getComputedStyle(
          node.querySelector(".premium-category-menu__label")!,
        );
        return {
          underlined: label.textDecorationLine === "underline",
          bold: Number(label.fontWeight) >= 750,
          border: parseFloat(row.borderTopWidth),
          background: row.backgroundColor,
        };
      }),
    ).toEqual({
      underlined: true,
      bold: true,
      border: 0,
      background: "rgba(0, 0, 0, 0)",
    });
    const arrow = first.locator("svg");
    await expect
      .poll(() => arrow.evaluate((node) => getComputedStyle(node).transform))
      .not.toBe("none");
    await expect
      .poll(async () => {
        const travel = await arrow.evaluate(
          (node) => new DOMMatrix(getComputedStyle(node).transform).m41,
        );
        return locale === "he" ? -travel : travel;
      })
      .toBeGreaterThan(0);
    await setSettings("2", false);
    await expect
      .poll(() => arrow.evaluate((node) => getComputedStyle(node).transform))
      .toBe("none");
    await setSettings("2");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect
      .poll(() => arrow.evaluate((node) => getComputedStyle(node).transform))
      .toBe("none");
    const axe = await new AxeBuilder({ page })
      .include("#store-navigation")
      .analyze();
    expect(axe.violations).toEqual([]);
    await setSettings("1");
    await expect(panel.locator(".premium-category-menu__heading")).toHaveCount(
      0,
    );
    await expect(panel.locator(".miro-centered-control").first()).toBeVisible();
    await setSettings("2");
    await panel.locator(".premium-category-menu__link").first().focus();
    await page.setViewportSize({ width: 390, height: 700 });
    await expect(panel).toHaveCount(0);
    await expect(page.locator(".premium-mobile-toggle")).toBeFocused();
  });

  test(`${locale}: mobile navigation has icon cues and recovers focus across breakpoints`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${locale}`);
    await expect(page.locator("html")).toHaveAttribute(
      "data-motion-ready",
      "true",
    );
    const toggle = page.locator(".premium-mobile-toggle");
    const panel = page.locator("#mobile-navigation");
    await toggle.click();
    await expect(panel.locator(".premium-nav-icon")).toHaveCount(5);
    await toggle.press("Tab");
    await expect(panel.getByRole("searchbox")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(toggle).toBeFocused();
    await toggle.press("Tab");
    await expect(panel.getByRole("searchbox")).toBeFocused();
    await expect(panel.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(
      panel.locator("nav .premium-nav-link").first(),
    ).toHaveAccessibleName(
      (
        await page
          .locator(".premium-desktop-nav .premium-nav-link")
          .first()
          .innerText()
      ).trim(),
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(panel).toHaveCount(0);
    await expect(
      page.locator(".premium-desktop-nav .premium-nav-link").first(),
    ).toBeFocused();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await page.locator("#main-content").click({ position: { x: 5, y: 650 } });
    await expect(panel).toHaveCount(0);
    await toggle.click();
    await page.keyboard.press("Escape");
    await expect(toggle).toBeFocused();
  });

  test(`${locale}: compact navigation reflows an open menu on rotation`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 650 });
    await page.goto(`/${locale}/login`);
    await expect(page.locator("html")).toHaveAttribute(
      "data-motion-ready",
      "true",
    );
    const header = page.locator(".premium-header");
    const toggle = header.locator(".premium-mobile-toggle");
    const panel = page.locator("#mobile-navigation");
    const search = panel.getByRole("searchbox");
    const links = panel.locator("nav a");
    await expect(header.locator(".premium-wishlist-link")).toBeHidden();
    await toggle.click();
    await expect(panel).toBeVisible();
    await expect(search).not.toBeFocused();
    const routes = ["", "/home", "/services", "/about", "/contact"];
    expect(
      await links.evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("href")),
      ),
    ).toEqual(routes.map((route) => `/${locale}${route}`));

    const start = await links.nth(0).boundingBox();
    const next = await links.nth(1).boundingBox();
    expect(start!.y).toBe(next!.y);
    expect(locale === "he" ? start!.x > next!.x : start!.x < next!.x).toBe(
      true,
    );

    for (const viewport of [
      { width: 320, height: 650 },
      { width: 402, height: 874 },
      { width: 667, height: 375 },
      { width: 844, height: 390 },
      { width: 820, height: 1180 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      const bounds = (await panel.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(7);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width - 7);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
      expect(
        await header
          .locator(".premium-header-actions :is(a, button):visible")
          .evaluateAll((controls) =>
            controls.every((control) => {
              const { left, right, width, height } =
                control.getBoundingClientRect();
              return (
                left >= 0 && right <= innerWidth && width >= 44 && height >= 44
              );
            }),
          ),
      ).toBe(true);

      const gaps = await header
        .locator(".premium-header-actions :is(a, button):visible")
        .evaluateAll((controls) => {
          const bounds = controls
            .map((control) => control.getBoundingClientRect())
            .sort((first, second) => first.left - second.left);
          return bounds
            .slice(1)
            .map((box, index) => box.left - bounds[index].right);
        });
      expect(gaps).toHaveLength(4);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(
        viewport.width === 320 ? 4 : 8,
      );
      if (viewport.width <= 767) {
        const offsets = await panel
          .locator("nav a, .premium-mobile-utilities a")
          .evaluateAll((tiles) => {
            const center = (box: DOMRect) => box.left + box.width / 2;
            return tiles.flatMap((tile) => {
              const label = tile.querySelector(
                "span:not(.premium-shopping-shortcut-icon)",
              )!;
              const icon = tile.querySelector("svg")!;
              const text = document.createRange();
              text.selectNodeContents(label);
              return [
                text.getBoundingClientRect(),
                icon.getBoundingClientRect(),
              ].map((content) =>
                Math.abs(
                  center(content) - center(tile.getBoundingClientRect()),
                ),
              );
            });
          });
        expect(Math.max(...offsets)).toBeLessThanOrEqual(1);
        if (viewport.width === 320 || viewport.width === 402) {
          const rows = await links.evaluateAll((items) =>
            items.map((item) => item.getBoundingClientRect().top),
          );
          expect(rows.map((top) => rows.indexOf(top))).toEqual(
            viewport.width === 320 ? [0, 0, 0, 3, 3] : [0, 0, 0, 0, 0],
          );
        }
      }
    }
    // On a tablet the search is already available before the toggle. Tab
    // should enter the first visible link, skipping the hidden phone form.
    await expect(header.getByRole("searchbox")).toBeVisible();
    await expect(search).toBeHidden();
    await toggle.press("Tab");
    await expect(links.first()).toBeFocused();
    const audit = await new AxeBuilder({ page })
      .include(".premium-header")
      .include("#mobile-navigation")
      .analyze();
    expect(audit.violations).toEqual([]);
    await links.first().press("Escape");
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveCSS("outline-offset", "3px");
    await page.setViewportSize({ width: 320, height: 650 });
    await expect(toggle).toHaveCSS("outline-offset", "-3px");
    await expect(panel).toBeHidden();
  });

  test(`${locale}: product search follows the visible header across rotation`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/${locale}/login`);
    await expect(page.locator("html")).toHaveAttribute(
      "data-motion-ready",
      "true",
    );
    const inline = page
      .locator(".premium-header-search")
      .getByRole("searchbox");
    const menu = page.locator("#mobile-navigation");
    const phone = menu.getByRole("searchbox");
    const draft = locale === "he" ? "מצלמה 7" : "Camera 7";
    await page.keyboard.press("Control+k");
    await expect(inline).toBeFocused();
    await inline.fill(draft);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(inline).toBeHidden();
    await page.keyboard.press("Meta+k");
    await expect(phone).toBeFocused();
    await expect(phone).toHaveValue(draft);
    await phone.fill(draft + "2");
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(phone).toBeHidden();
    await page.keyboard.press("Control+k");
    await expect(menu).toBeHidden();
    await expect(inline).toBeFocused();
    await expect(inline).toHaveValue(draft + "2");
    await expect(page.getByRole("searchbox")).toHaveCount(1);
  });

  test(`${locale}: phone categories support arrow keys and dismiss in order`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 720 });
    await page.goto(`/${locale}`);
    await expect(page.locator("html")).toHaveAttribute(
      "data-motion-ready",
      "true",
    );
    const toggle = page.locator(".premium-mobile-toggle");
    const menu = page.locator("#mobile-navigation");
    const browse = menu.locator(".premium-browse-trigger");
    const links = menu.locator("#mobile-categories a");
    await toggle.press("Enter");
    await expect(menu.getByRole("searchbox")).toBeFocused();
    await expect(browse).toHaveAttribute("aria-expanded", "false");
    await browse.press("ArrowDown");
    await expect(links.first()).toBeFocused();
    await expect(links.first()).toHaveAttribute(
      "href",
      new RegExp(`^/${locale}/store/.+`),
    );
    await page.keyboard.press("End");
    await expect(links.last()).toBeFocused();
    await page.keyboard.press("Home");
    await expect(links.first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(browse).toBeFocused();
    await expect(browse).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Escape");
    await expect(toggle).toBeFocused();
    await expect(menu).toBeHidden();
  });

  test(`${locale}: account panel contains long identity, supports keyboard and preserves logout`, async ({
    page,
  }) => {
    await page.route("**/api/auth/session", (route) =>
      route.fulfill({
        json: {
          authenticated: true,
          role: "ceo",
          name: "Synthetic premium account שם ארוך לבדיקת פריסה ".repeat(3),
        },
      }),
    );
    await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
    await page.goto(`/${locale}`);
    const trigger = page.locator(
      ".premium-header-actions .premium-account-trigger",
    );
    const panel = page.locator(".premium-account-dropdown");
    await page.setViewportSize({ width: 320, height: 700 });
    await expect(trigger).toBeVisible();
    const menuToggle = page.locator(".premium-mobile-toggle");
    await menuToggle.click();
    const shortcut = page.locator(
      ".premium-mobile-shortcuts .premium-account-trigger",
    );
    await expect(shortcut).toBeVisible();
    const alignment = await shortcut.evaluate((button) => {
      const frame = button.getBoundingClientRect();
      const icon = button.querySelector("svg")!.getBoundingClientRect();
      const chevron = button.querySelector(".premium-account-chevron")!;
      const arrow = chevron.getBoundingClientRect();
      return {
        offset: Math.abs(icon.x + icon.width / 2 - (frame.x + frame.width / 2)),
        gap:
          getComputedStyle(button).direction === "rtl"
            ? icon.left - arrow.right
            : arrow.left - icon.right,
      };
    });
    expect(alignment.offset).toBeLessThanOrEqual(1);
    expect(alignment.gap).toBeGreaterThan(0);
    await menuToggle.click();
    for (const viewport of [
      { width: 320, height: 700 },
      { width: 390, height: 280 },
      { width: 1200, height: 320 },
      { width: 1920, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      for (const theme of ["dark", "medium", "light"]) {
        await page.evaluate((value) => {
          document.documentElement.dataset.theme = value;
        }, theme);
        await trigger.click();
        await expectInViewport(panel);
        await expect
          .poll(() =>
            panel.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
          )
          .toBe(true);
        await page.keyboard.press("End");
        await expect(panel.locator(".premium-account-logout")).toBeFocused();
        await expect(panel.locator(".premium-account-logout")).toBeInViewport();
        await page.keyboard.press("Home");
        await expect(panel.getByRole("menuitem").first()).toBeFocused();
        if (viewport.width === 1920) {
          const axe = await new AxeBuilder({ page })
            .include(".premium-account-dropdown")
            .analyze();
          expect(axe.violations).toEqual([]);
        }
        await page.keyboard.press("Escape");
        await expect(panel).toHaveCount(0);
        await expect(trigger).toBeFocused();
      }
    }
    await trigger.click();
    await page.keyboard.press("Tab");
    await expect(panel).toHaveCount(0);
    let logoutPayload: unknown;
    await page.route("**/api/auth/logout", (route) => {
      expect(route.request().method()).toBe("POST");
      logoutPayload = route.request().postDataJSON();
      return route.fulfill({ json: { success: true } });
    });
    await trigger.click();
    await panel.locator(".premium-account-logout").click();
    await expect.poll(() => logoutPayload).toEqual({ locale });
    await expect(panel).toHaveCount(0);
  });
}

test("language round trip retains a query and one anchor fragment", async ({
  page,
}) => {
  await page.goto("/en/about?navigation=review#main-content");
  for (const locale of ["he", "en"]) {
    await page.locator(".premium-language").click();
    await page.waitForURL(
      (url) =>
        url.pathname === `/${locale}/about` &&
        url.search === "?navigation=review" &&
        url.hash === "#main-content",
    );
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
  }
});
