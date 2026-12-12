import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { DEFAULT_ANIMATION_SETTINGS } from "../src/lib/animation-settings";

// Geometry/contrast scans must observe settled themes, not an intermediate fade.
test.use({ reducedMotion: "reduce" });

for (const locale of ["en", "he"] as const) {
  test(`${locale}: navbar links keep their icons at every layout width`, async ({
    page,
  }) => {
    await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
    await page.goto(`/${locale}/cart`);
    await expect(page.locator("html")).toHaveAttribute(
      "data-motion-ready",
      "true",
    );
    await page.evaluate((detail) => {
      window.dispatchEvent(
        new CustomEvent("miro-animation-settings-change", { detail }),
      );
    }, DEFAULT_ANIMATION_SETTINGS);
    await expect(page.locator("html")).toHaveAttribute(
      "data-appearance-version",
      "2",
    );
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    const toggle = page.locator(".premium-mobile-toggle");
    for (const width of [
      320, 360, 390, 481, 768, 1024, 1199, 1200, 1319, 1320, 1366, 1440, 1600,
      1679, 1680, 1920, 2560,
    ]) {
      await page.setViewportSize({ width, height: 900 });
      const mobile = width < 1200;
      if (mobile) {
        await toggle.click();
        await expect(
          page.locator('#mobile-navigation a[href$="/wishlist"] svg'),
        ).toBeVisible();
      }
      const links = page
        .locator(mobile ? "#mobile-navigation nav" : ".premium-desktop-nav")
        .getByRole("link");
      await expect(links).toHaveCount(5);
      for (const theme of ["dark", "medium", "light"]) {
        await page.evaluate((theme) => {
          document.documentElement.dataset.theme = theme;
        }, theme);
        const linksWithMissingOrClippedIcons = await links.evaluateAll(
          (nodes, stacked) =>
            nodes
              .filter((link) => {
                const icon = link.querySelector(".premium-nav-icon");
                const label = link.querySelector(".navbar-text-label");
                if (icon?.getAttribute("aria-hidden") !== "true" || !label)
                  return true;
                const style = getComputedStyle(icon);
                const iconBox = icon.getBoundingClientRect();
                const labelBox = label.getBoundingClientRect();
                const linkBox = link.getBoundingClientRect();
                const rtl = getComputedStyle(link).direction === "rtl";
                return (
                  style.visibility !== "visible" ||
                  Number(style.opacity) === 0 ||
                  iconBox.width < 16 ||
                  iconBox.height < 16 ||
                  iconBox.left < Math.max(0, linkBox.left) ||
                  iconBox.right > Math.min(innerWidth, linkBox.right) ||
                  iconBox.top < linkBox.top ||
                  iconBox.bottom > linkBox.bottom ||
                  (stacked
                    ? iconBox.bottom >= labelBox.top
                    : rtl
                      ? iconBox.left <= labelBox.right
                      : iconBox.right >= labelBox.left)
                );
              })
              .map((link) => link.textContent),
          mobile && width <= 767,
        );
        expect(linksWithMissingOrClippedIcons, `${width}px / ${theme}`).toEqual(
          [],
        );
        const headerFits = await page
          .locator(".premium-header-inner")
          .evaluate((header) => {
            const bounds = header.getBoundingClientRect();
            const sections = Array.from(header.children)
              .filter((node) => node.getClientRects().length > 0)
              .map((node) => node.getBoundingClientRect())
              .sort((a, b) => a.left - b.left);
            return sections.every(
              (section, index) =>
                section.left >= bounds.left - 1 &&
                section.right <= bounds.right + 1 &&
                (index === 0 || section.left >= sections[index - 1].right - 1),
            );
          });
        expect(headerFits, `${width}px / ${theme}`).toBe(true);
      }
      if (mobile) await toggle.press("Escape");
    }
  });

  test(`${locale}: About and Contact move from the signed-in navbar to the footer`, async ({
    page,
  }) => {
    let authenticated = false;
    await page.route("**/api/auth/session", (route) =>
      route.fulfill({
        json: {
          authenticated,
          role: authenticated ? "customer" : null,
          name: authenticated ? "Synthetic customer" : null,
        },
      }),
    );
    await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
    await page.setViewportSize({ width: 1440, height: 900 });
    const initialSession = page.waitForResponse("**/api/auth/session");
    await page.goto(`/${locale}/cart`, { waitUntil: "domcontentloaded" });
    await initialSession;
    const desktopNav = page.locator(".premium-desktop-nav");
    const about = `a[href="/${locale}/about"]`;
    const contact = `a[href="/${locale}/contact"]`;
    const footer = page.locator("footer .premium-footer-column nav").first();
    const refresh = () =>
      page.evaluate(() =>
        window.dispatchEvent(new Event("miro:account-session-refresh")),
      );

    await expect(desktopNav.locator(about)).toBeVisible();
    await expect(desktopNav.locator(contact)).toBeVisible();
    authenticated = true;
    await refresh();
    await expect(page.locator(".premium-header").locator(about)).toHaveCount(0);
    await expect(page.locator(".premium-header").locator(contact)).toHaveCount(
      0,
    );
    await expect(footer.locator(about)).toHaveText(
      locale === "he" ? "אודותינו" : "About us",
    );
    await expect(footer.locator(contact)).toHaveText(
      locale === "he" ? "צרו קשר" : "Contact us",
    );

    await page.setViewportSize({ width: 320, height: 760 });
    await page.locator(".premium-mobile-toggle").click();
    const mobileNav = page.locator(".premium-mobile-navigation");
    await expect(mobileNav).toBeVisible();
    await expect(mobileNav.locator(".premium-account-trigger")).toBeVisible();
    await expect(mobileNav.locator(about)).toHaveCount(0);
    await expect(mobileNav.locator(contact)).toHaveCount(0);
    authenticated = false;
    await refresh();
    await expect(mobileNav.locator(`nav ${about}`)).toBeVisible();
    await expect(mobileNav.locator(`nav ${contact}`)).toBeVisible();
    await page.keyboard.press("Escape");
    await footer.locator(contact).click();
    await expect(page).toHaveURL(`/${locale}/contact`);
    await footer.locator(about).click();
    await expect(page).toHaveURL(`/${locale}/about`);
  });

  test(`${locale}: switching appearance restores original category arrows and account chevron`, async ({
    page,
  }) => {
    await page.route("**/api/auth/session", (route) =>
      route.fulfill({
        json: {
          authenticated: true,
          role: "customer",
          name: "Synthetic session",
        },
      }),
    );
    await page.goto(`/${locale}`);
    await expect(page.locator("html")).toHaveAttribute(
      "data-motion-ready",
      "true",
    );
    for (const version of ["2", "1", "2"] as const) {
      await page.evaluate(
        (detail) =>
          window.dispatchEvent(
            new CustomEvent("miro-animation-settings-change", { detail }),
          ),
        { ...DEFAULT_ANIMATION_SETTINGS, appearanceVersion: version },
      );
      await expect(page.locator("html")).toHaveAttribute(
        "data-appearance-version",
        version,
      );
      const arrow = page.locator(".sf-department-arrow").first();
      await expect(arrow).toHaveClass(
        new RegExp(
          `lucide-${
            version === "2"
              ? `corner-down-${locale === "he" ? "right" : "left"}`
              : `arrow-${locale === "he" ? "left" : "right"}`
          }`,
        ),
      );
      if (version === "1") await expect(arrow).toBeVisible();
      else await expect(arrow).toBeHidden();
      const chevron = page.locator(
        ".premium-header-actions .premium-account-chevron",
      );
      if (version === "1") await expect(chevron).toBeVisible();
      else await expect(chevron).toBeHidden();
    }
  });
  for (const width of [
    320, 360, 390, 481, 655, 768, 1024, 1199, 1200, 1440, 1599, 1600, 1920,
    2560,
  ]) {
    test(`${locale}: navbar/category controls stay contained at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.route("**/api/track", (route) =>
        route.fulfill({ status: 204 }),
      );
      await page.goto(`/${locale}`);
      await expect(page.locator("html")).toHaveAttribute(
        "data-motion-ready",
        "true",
        { timeout: 15000 },
      );
      await expect(
        page.locator('.premium-header-actions a[href$="/login"]'),
      ).toBeVisible();
      for (const theme of ["dark", "medium", "light"]) {
        await page.evaluate((theme) => {
          document.documentElement.dataset.theme = theme;
        }, theme);
        const result = await page.evaluate(() => {
          const header = document
            .querySelector(".premium-header-inner")!
            .getBoundingClientRect();
          const visible = (node: Element) => node.getClientRects().length > 0;
          const controls = Array.from(
            document.querySelectorAll(
              ".premium-header-actions a, .premium-header-actions button",
            ),
          ).filter(visible);
          return {
            bounded: controls.every((node) => {
              const box = node.getBoundingClientRect();
              return (
                box.left >= -1 &&
                box.right <= innerWidth + 1 &&
                box.top >= header.top - 1 &&
                box.bottom <= header.bottom + 1
              );
            }),
            overflow: document.documentElement.scrollWidth > innerWidth + 1,
            categories: Array.from(
              document.querySelectorAll(".sf-department"),
            ).every((card) => {
              const bounds = card.getBoundingClientRect();
              return Array.from(
                card.querySelectorAll(
                  ".sf-department-arrow, .sf-department-icon, .sf-department-image, .miro-control-label",
                ),
              )
                .filter(visible)
                .every((node) => {
                  const box = node.getBoundingClientRect();
                  return (
                    box.left >= bounds.left - 1 &&
                    box.right <= bounds.right + 1 &&
                    box.top >= bounds.top - 1 &&
                    box.bottom <= bounds.bottom + 1
                  );
                });
            }),
          };
        });
        expect(result).toEqual({
          bounded: true,
          overflow: false,
          categories: true,
        });
        const separation = await page.evaluate(() => {
          const visible = (node: Element) => node.getClientRects().length > 0;
          const pieces = Array.from(
            document.querySelectorAll(
              ".premium-header-inner > .premium-logo-link, .premium-header-inner > .premium-desktop-nav, .premium-header-inner > .premium-header-search, .premium-header-inner > .premium-header-actions",
            ),
          )
            .filter(visible)
            .map((node) => node.getBoundingClientRect());
          const noOverlap = pieces.every((box, i) =>
            pieces
              .slice(i + 1)
              .every(
                (other) =>
                  Math.min(box.right, other.right) -
                    Math.max(box.left, other.left) <
                  1,
              ),
          );
          const actions = document.querySelector(".premium-header-actions")!;
          const shoppingGroup = actions.querySelector(
            ".premium-header-action-group--shopping",
          )!;
          const personalGroup = actions.querySelector(
            ".premium-header-action-group--personal",
          )!;
          const shopping = shoppingGroup.getBoundingClientRect();
          const personal = personalGroup.getBoundingClientRect();
          const search = document.querySelector(".premium-header-search")!;
          return {
            noOverlap,
            sectionGap:
              innerWidth >= 1200
                ? Math.max(
                    shopping.left - personal.right,
                    personal.left - shopping.right,
                  )
                : null,
            actionGap: parseFloat(getComputedStyle(actions).columnGap),
            shoppingGap:
              innerWidth >= 1200
                ? parseFloat(getComputedStyle(shoppingGroup).columnGap)
                : null,
            personalGap:
              innerWidth >= 1200
                ? parseFloat(getComputedStyle(personalGroup).columnGap)
                : null,
            personalStartPadding:
              innerWidth >= 1200
                ? parseFloat(getComputedStyle(personalGroup).paddingInlineStart)
                : null,
            controlHeights: [
              ...shoppingGroup.children,
              ...personalGroup.children,
            ]
              .filter(visible)
              .map((node) => node.getBoundingClientRect().height),
            searchHeight: visible(search)
              ? search.getBoundingClientRect().height
              : null,
          };
        });
        expect(separation.noOverlap).toBe(true);
        if (width >= 1200) {
          const compactShoppingGroup = width < 1320;
          expect(separation.sectionGap).toBeGreaterThanOrEqual(
            compactShoppingGroup ? 12 : 24,
          );
          expect(separation.shoppingGap).toBe(compactShoppingGroup ? 6 : 12);
          expect(separation.personalGap).toBe(12);
          expect(separation.personalStartPadding).toBe(
            compactShoppingGroup ? 12 : 24,
          );
          for (const height of separation.controlHeights)
            expect(Math.abs(height - 44)).toBeLessThan(0.5);
          if (width >= 1600)
            expect(Math.abs(separation.searchHeight! - 44)).toBeLessThan(0.5);
          const navigationCenter = await page.evaluate(() => {
            const brand = document
              .querySelector(".premium-logo-link")!
              .getBoundingClientRect();
            const search = document.querySelector(".premium-header-search")!;
            const neighbor = (
              search.getClientRects().length
                ? search
                : document.querySelector(".premium-header-actions")!
            ).getBoundingClientRect();
            const boxes = Array.from(
              document.querySelectorAll(".premium-desktop-nav > div"),
            ).map((node) => node.getBoundingClientRect());
            const center =
              (Math.min(...boxes.map((box) => box.left)) +
                Math.max(...boxes.map((box) => box.right))) /
              2;
            const slotCenter =
              brand.left > neighbor.left
                ? (neighbor.right + brand.left) / 2
                : (brand.right + neighbor.left) / 2;
            return Math.abs(center - slotCenter);
          });
          expect(navigationCenter).toBeLessThan(1);
          const labelPadding = await page
            .locator(".premium-desktop-nav .premium-nav-link")
            .evaluateAll((nodes) =>
              nodes.map((node) => {
                const style = getComputedStyle(node);
                return [
                  style.paddingTop,
                  style.paddingRight,
                  style.paddingBottom,
                  style.paddingLeft,
                ].map(parseFloat);
              }),
            );
          if (width >= 1600) {
            const searchGaps = await page.evaluate(() => {
              const search = document
                .querySelector(".premium-header-search")!
                .getBoundingClientRect();
              const nav = document
                .querySelector(".premium-desktop-nav")!
                .getBoundingClientRect();
              const wishlist = document
                .querySelector(".premium-wishlist-link")!
                .getBoundingClientRect();
              const gap = (a: DOMRect, b: DOMRect) =>
                Math.max(a.left - b.right, b.left - a.right);
              return [gap(search, nav), gap(search, wishlist)];
            });
            expect(Math.abs(searchGaps[0] - searchGaps[1])).toBeLessThan(1);
            expect(
              await page
                .locator(".premium-header-search")
                .evaluate((node) => node.getBoundingClientRect().width),
            ).toBeGreaterThanOrEqual(280);
          }
          for (const [
            index,
            [top, right, bottom, left],
          ] of labelPadding.entries()) {
            expect(top).toBeGreaterThanOrEqual(14);
            expect(bottom).toBe(top);
            const [start, end] =
              locale === "en" ? [left, right] : [right, left];
            expect(start).toBeGreaterThanOrEqual(width < 1680 ? 6 : 16);
            if (index === 0) expect(end).toBeLessThan(start);
            else expect(end).toBe(start);
          }
        } else {
          expect(separation.actionGap).toBeGreaterThanOrEqual(
            width < 360 ? 2 : 6,
          );
        }
        const themeButton = page.locator(".premium-header [data-theme-cycle]");
        await expect(themeButton).toHaveCount(1);
        expect((await themeButton.boundingBox())?.width).toBe(44);
        expect((await themeButton.boundingBox())?.height).toBe(44);
        if (width === 1920) {
          const axe = await new AxeBuilder({ page })
            .include(".premium-header")
            .analyze();
          expect(axe.violations).toEqual([]);
        }
        if (width === 655)
          await page
            .locator(".sf-department > span")
            .first()
            .evaluate((node) => {
              node.textContent =
                "Owner supplied long category name / שם קטגוריה ארוך במיוחד";
            });
        const card = page.locator(".sf-department").first();
        await card.hover();
        const arrow = card.locator(".sf-department-arrow");
        expect(
          await arrow.evaluate(
            (node) =>
              node.getBoundingClientRect().right <=
              node.parentElement!.getBoundingClientRect().right + 1,
          ),
        ).toBe(true);
        expect(
          await card
            .locator(".sf-department-arrow")
            .evaluate((node) => getComputedStyle(node).transform),
        ).toBe("none");
      }
    });
  }
  for (const role of ["customer", "worker", "admin", "ceo"] as const) {
    test(`${locale}: ${role} menu identifies storefront separately from destinations`, async ({
      page,
    }) => {
      await page.route("**/api/auth/session", (route) =>
        route.fulfill({
          json: { authenticated: true, role, name: "Synthetic session" },
        }),
      );
      await page.goto(`/${locale}`);
      const trigger = page.locator(
        ".premium-header-actions .premium-account-trigger",
      );
      await trigger.click();
      const menu = page.getByRole("menu");
      await expect(menu.locator(".premium-account-current-area")).toContainText(
        locale === "he" ? "החנות" : "Storefront",
      );
      await expect(
        menu.locator(".premium-account-secondary-action"),
      ).toHaveCount(0);
      const destination =
        role === "worker" || role === "customer" ? "account" : "admin";
      await expect(
        menu.locator(`a[href="/${locale}/${destination}"]`),
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(trigger).toBeFocused();
    });
  }
}
