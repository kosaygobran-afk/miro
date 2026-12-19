import { expect, test } from "@playwright/test";
import { signInAsFixtureAccount } from "./fixtures/recovery-session";

test("finder understands both languages, prioritizes matches and restores focus", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "ceo");
  await page.goto("/en/admin/users");
  await page
    .locator("#mgmt-overlay-portal-host")
    .waitFor({ state: "attached" });
  const trigger = page.getByRole("button", { name: "Find a workspace page" });
  await trigger.click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("searchbox");
  await expect(input).toBeFocused();
  await input.fill("אבטחת מנכ״ל");
  const match = dialog.getByRole("link").first();
  await expect(match).toHaveAttribute(
    "href",
    "/en/admin/settings#settings-ceo-security",
  );
  await input.press("ArrowDown");
  await expect(match).toBeFocused();
  await match.press("ArrowUp");
  await expect(input).toBeFocused();
  await input.fill("xyz-nothing");
  await expect(dialog.getByRole("status")).toContainText("No matches");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Control+k");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("");
  await input.fill("website page text");
  await input.press("Enter");
  await expect(page).toHaveURL(/\/admin\/settings\/page-copy$/);
  await expect(dialog).toBeHidden();
});

test("admin finder omits private options and opens shared settings in Hebrew", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAsFixtureAccount(page, baseURL!, "admin");
  await page.goto("/he/admin/users");
  await page
    .locator("#mgmt-overlay-portal-host")
    .waitFor({ state: "attached" });
  await page.getByRole("button", { name: "כלים ותצוגה" }).click();
  await page.getByRole("button", { name: "חיפוש עמוד בסביבת העבודה" }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("searchbox");
  await expect(input).toBeFocused();
  await expect(
    dialog.locator(
      'a[href*="settings-ceo-security"],a[href*="rail-resume-delay"]',
    ),
  ).toHaveCount(0);
  await input.fill("glass appearance");
  await expect(dialog.locator('a[href$="#settings-glass"]')).toHaveCount(1);
  await input.press("Enter");
  await expect(page).toHaveURL(/\/he\/admin\/settings#settings-glass$/);
  await expect(page.locator("#settings-glass")).toBeInViewport();
});

test("catalog searches every loaded SKU and keeps the first batch after a failed expansion", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "admin");
  let attempts = 0;
  await page.route("**/api/management/products?*", (route) => {
    const next =
      new URL(route.request().url()).searchParams.get("page") === "2";
    if (next && ++attempts === 1)
      return route.fulfill({ status: 503, json: {} });
    const products = Array.from({ length: next ? 1 : 100 }, (_, idx) => {
      const id = String(next ? 101 : idx + 1);
      return {
        id,
        name_en: "Camera " + id,
        name_he: "מצלמה " + id,
        slug: "camera-" + id,
        price: 12.75,
        category_id: null,
        status: "draft",
        updated_at: "2026-11-01T12:00:00Z",
        product_images: [],
        product_variants: [
          {
            id,
            sku: "A-" + id,
            is_active: true,
            is_default: true,
            stock_qty: 1,
          },
          {
            id: "b" + id,
            sku: "B-" + id,
            is_active: true,
            is_default: false,
            stock_qty: 1,
          },
        ],
      };
    });
    return route.fulfill({
      json: { products, categories: [], totalCount: 101 },
    });
  });
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/en/admin/products");
  const search = page.getByRole("searchbox", { name: "Search products" });
  await expect(search).toBeVisible();
  await page.getByRole("button", { name: "Last page" }).click();
  await expect(page.getByText("Showing 76–100 of 100")).toBeVisible();
  await page.getByRole("button", { name: "First page" }).click();
  const slider = page.locator(".mgmt-products-table input[type=range]");
  await page.getByRole("button", { name: /Next columns/ }).click();
  await expect
    .poll(async () => Number(await slider.inputValue()))
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: /Previous columns/ }).click();
  await expect(slider).toHaveValue("0");
  await search.fill("B-101");
  const more = page.getByRole("button", { name: "Load 1 more" });
  await more.click();
  await expect(page.getByText(/Couldn’t update the list/)).toBeVisible();
  await expect(search).toHaveValue("B-101");
  await more.click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody")).toContainText("Camera 101");
  await expect(page.locator("tbody")).toContainText("12.75");
  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(page.getByText("Showing 1–25 of 101")).toBeVisible();
});

test("new product takes the keyboard to the first missing field and preserves the edited slug", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "admin");
  await page.route("**/api/management/categories", (route) =>
    route.fulfill({ json: { categories: [] } }),
  );
  await page.goto("/en/admin/products/new");
  const form = page.locator("form[novalidate]");
  const first = form.locator('input[id$="-name-he"]');
  const english = form.locator('input[id$="-name-en"]');
  const slug = form.locator('input[id$="-slug"]');
  await form.locator('button[type="submit"]').click();
  await expect(first).toBeFocused();
  await first.fill("מצלמת בדיקה");
  await expect(first).not.toHaveAttribute("aria-invalid", "true");
  await english.fill("Test camera");
  await expect(slug).toHaveValue("test-camera");
  await slug.fill("camera-test");
  await english.fill("New test camera");
  await expect(slug).toHaveValue("camera-test");
  await expect(page.locator(".mgmt-page-header__breadcrumb a")).toHaveAttribute(
    "href",
    "/en/admin/products",
  );
});

test("commerce report keeps downloads in sync with the applied date range", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "admin");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route("**/api/management/commerce/report?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    return route.fulfill({
      json: {
        rows: [],
        summary: {
          period_from: params.get("from")?.slice(0, 10) ?? "2026-11-16",
          period_to: params.get("to")?.slice(0, 10) ?? "2026-12-16",
          orders_total_agorot: params.has("from") ? 23456 : 12345,
          expenses_gross_agorot: 700,
          provider_captured_agorot: 800,
          sandbox_captured_agorot: 321,
          exceptions_count: 2,
          collection_date_basis: "attempt_created_at",
        },
      },
    });
  });
  await page.goto("/en/admin/commerce-reports");
  await expect(
    page.getByRole("heading", { name: "Orders and expenses" }),
  ).toBeVisible();
  await expect(page.locator("dd").filter({ hasText: "123.45" })).toBeVisible();
  await expect(
    page.getByText("Payment attempt creation date", { exact: true }),
  ).toBeVisible();
  const refresh = page.getByRole("button", {
    name: "Refresh report",
    exact: true,
  });
  const csv = page.getByRole("button", { name: "Download CSV" });
  await page.getByLabel("From", { exact: true }).fill("2026-12-12");
  const end = page.getByLabel("To", { exact: true });
  await end.fill("2026-12-01");
  await expect(refresh).toBeDisabled();
  await expect(csv).toBeDisabled();
  await end.fill("2026-12-15");
  await expect(csv).toBeDisabled();
  await refresh.click();
  await expect(page.locator("dd").filter({ hasText: "234.56" })).toBeVisible();
  await expect(csv).toBeEnabled();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    csv.click(),
  ]);
  const { readFile } = await import("node:fs/promises");
  const body = await readFile(await download.path(), "utf8");
  expect(body).toContain('"2026-12-12","2026-12-15","234.56"');
  expect(body).not.toContain("123.45");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});

test("Hebrew customer search keeps additional matches on refresh", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "ceo");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("miro-theme", "medium"));
  let expansions = 0;
  await page.route("**/api/management/customers*", (route) => {
    const offset = Number(
      new URL(route.request().url()).searchParams.get("offset"),
    );
    if (offset === 100) expansions++;
    const customers = Array.from(
      { length: offset === 100 ? 1 : 100 },
      (_, index) => {
        const id = String(offset + index + 1);
        return {
          id,
          full_name: "לקוח " + id,
          phone: null,
          email: "client" + id + "@example.test",
          account_status: "active",
          role: "customer",
          created_at: "2026-12-01T10:00:00Z",
          last_seen_at: null,
        };
      },
    );
    return route.fulfill({ json: { customers, totalCount: 101 } });
  });
  await page.goto("/he/admin/customers");
  const search = page.getByRole("searchbox", { name: "חיפוש לקוחות" });
  await search.fill("client101@");
  await expect(page.getByText("אין לקוחות תואמים")).toBeVisible();
  await page.getByRole("button", { name: "טעינת עוד 1" }).click();
  const count = page.getByText("מוצגים 1 מתוך 101 לקוחות");
  await expect(count).toBeVisible();
  await page
    .locator(".customers-manager")
    .getByRole("button", { name: "רענון", exact: true })
    .click();
  await expect.poll(() => expansions).toBe(2);
  await expect(count).toBeVisible();
  await page.getByRole("button", { name: "ניקוי חיפוש" }).click();
  await expect(search).toBeFocused();
  await expect(page.getByText("מוצגים 101 מתוך 101 לקוחות")).toBeVisible();
});

test("badge editor previews every saved shape and mirrors each language without saving", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "ceo");
  const badgeTypes = [
    [
      "significant_sale",
      "tag",
      "sale",
      "percent",
      "Significant Sale",
      "מבצע משמעותי",
    ],
    ["best_seller", "burst", "best", "award", "Best Seller", "הנמכר ביותר"],
    ["new", "ticket", "new", "sparkles", "New", "חדש"],
    ["hot", "ribbon", "hot", "flame", "Hot", "לוהט"],
    ["limited", "hex", "limited", "clock", "Limited Stock", "מלאי מוגבל"],
  ].map(([key, shape, tone, icon_name, label_en, label_he], index) => ({
    id: String(index + 1),
    key,
    shape,
    tone,
    icon_name,
    label_en,
    label_he,
    is_active: true,
    sort_order: index,
  }));
  const writes: string[] = [];
  await page.route("**/api/management/storefront/*", (route) => {
    if (route.request().method() !== "GET")
      writes.push(route.request().method());
    return route.fulfill({ json: { badgeTypes, railItems: [] } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/he/admin/storefront-merchandising");
  const library = page.locator("#merchandising-badges");
  await expect(library.locator(".sf-promo-badge")).toHaveCount(5);
  for (const badge of badgeTypes) {
    await library
      .getByRole("button", { name: "עריכה: " + badge.label_he, exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    for (const [dir, label] of [
      ["ltr", badge.label_en],
      ["rtl", badge.label_he],
    ]) {
      const sample = dialog
        .locator(
          '.sf-promo-badge[dir="' +
            dir +
            '"][data-promo-shape="' +
            badge.shape +
            '"]',
        )
        .filter({ hasText: label })
        .first();
      await expect(sample).toBeVisible();
      await expect(sample.locator("bdi")).toHaveText(label);
      expect(
        await sample.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const label = element.querySelector("bdi")!.getBoundingClientRect();
          return (
            Math.abs(label.left + label.right - box.left - box.right) <= 2 &&
            Math.abs(label.top + label.bottom - box.top - box.bottom) <= 2 &&
            label.left >= box.left &&
            label.right <= box.right &&
            box.left >= 0 &&
            box.right <= window.innerWidth
          );
        }),
      ).toBe(true);
    }
    const choices = dialog.locator("fieldset .sf-promo-badge");
    await expect(choices).toHaveCount(5);
    const fills = await choices.evaluateAll((nodes) =>
      nodes.map((node) =>
        getComputedStyle(node).getPropertyValue("--promo-fill"),
      ),
    );
    expect(new Set(fills).size).toBe(5);
    if (badge.shape === "tag") {
      for (const [name, text] of [
        ["תווית בעברית", "20% הנחה על MIRO"],
        ["תווית באנגלית", "MIRO −20% today"],
      ]) {
        await dialog
          .getByRole("textbox", { name: new RegExp(name) })
          .fill(text);
        const label = dialog
          .locator(".sf-promo-badge bdi")
          .filter({ hasText: text });
        await expect(label).toHaveCount(1);
        await expect(label.locator('span[dir="ltr"]')).toHaveCSS(
          "direction",
          "ltr",
        );
        await expect(label.locator('span[dir="ltr"]')).toHaveCSS(
          "white-space",
          "nowrap",
        );
      }
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
  expect(writes).toEqual([]);
});

test("rail workspace aligns controls, keeps filtered positions and edits the intended entry", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "ceo");
  const railItems = Array.from({ length: 6 }, (_, i) => ({
    id: "r" + i,
    product_id: String(i),
    sort_order: i,
    is_active: i !== 1,
    scheduled_from: i === 1 ? "2026-11-01T10:00:00Z" : null,
    scheduled_until: null,
    products: {
      slug: "camera-" + i,
      name_en: "Camera " + i,
      name_he: "מצלמה " + i,
      status: "active",
      price: 100 + i,
      image_url: null,
    },
  }));
  const writes: unknown[] = [];
  await page.route("**/api/management/storefront/**", (route) => {
    const request = route.request();
    if (request.method() !== "GET") {
      const body = request.postDataJSON();
      writes.push(body);
      if (body.order) return route.fulfill({ json: { ok: true } });
      const row = railItems.find((item) => item.id === body.id)!;
      Object.assign(row, body);
    }
    return route.fulfill({
      json: { railItems, badgeTypes: [], productBadges: [], promotions: [] },
    });
  });
  for (const locale of ["en", "he"]) {
    await page.setViewportSize({ width: 1600, height: 960 });
    await page.goto("/" + locale + "/admin/storefront-merchandising");
    const rail = page.locator("#merchandising-rail");
    const rows = rail.locator("ol > li");
    await expect(rows).toHaveCount(6);
    await expect(
      page.locator("#merchandising-preview [class*='previewCard']"),
    ).toHaveCount(6);
    expect(
      await rows.evaluateAll((rows) => {
        const header = rows[0].parentElement!.previousElementSibling!;
        return (
          header.clientWidth > 0 &&
          rows.every((row) =>
            Array.from(row.children).every((cell, i) => {
              const heading = header.children[i].getBoundingClientRect();
              const box = cell.getBoundingClientRect();
              return (
                Math.abs(box.left - heading.left) < 1 &&
                Math.abs(box.width - heading.width) < 1
              );
            }),
          )
        );
      }),
    ).toBe(true);
    const search = rail.getByRole("searchbox");
    await search.fill("camera-1");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute("value", "2");
    await expect(rows.first().getByRole("button").first()).toBeDisabled();
    await search.fill("");
    for (const width of [1100, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      expect(
        await rail.evaluate(
          (e) =>
            e.scrollWidth <= e.clientWidth + 1 &&
            document.documentElement.scrollWidth <= window.innerWidth + 1,
        ),
      ).toBe(true);
    }
    await rows
      .first()
      .getByRole("button", { name: /^(Edit ·|עריכה ·)/ })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("input[type=datetime-local]")).toHaveCount(2);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
  expect(writes).toEqual([]);
  const switches = page.locator("#merchandising-rail").getByRole("switch");
  await expect(switches.nth(1)).not.toBeChecked();
  await switches.nth(1).click();
  await expect(switches.nth(1)).toBeChecked();
  expect(writes).toEqual([{ id: "r1", is_active: true }]);
  await page
    .locator("#merchandising-rail ol li")
    .nth(1)
    .getByRole("button", { name: /^הזז למעלה/ })
    .click();
  await expect(switches.first()).toHaveAccessibleName(/מצלמה 1/);
  expect(writes.slice(1)).toEqual([
    { order: ["r0", "r1", "r2", "r3", "r4", "r5"], first: 0 },
  ]);
});

test("blocking a user confirms the saved status and reloads the directory", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "ceo");
  await page.goto("/en/admin/users");
  const row = page.getByRole("row").filter({ hasText: "Fixture worker" });
  const status = row.getByRole("combobox", { name: "Change account status" });
  for (const [value, message] of [
    ["blocked", "Account blocked"],
    ["active", "Account activated"],
  ]) {
    await status.selectOption(value);
    await row.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(page.getByText(message, { exact: true })).toBeVisible();
    await expect(status).toHaveValue(value);
  }
});

test("request product filter retries a failed lookup and accepts SKU matches", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "admin");
  await page.goto("/en/admin/requests");
  await page.getByRole("button", { name: "Advanced filters" }).click();
  const filter = page.getByRole("combobox", { name: "Product", exact: true });
  await page.route(
    "**/api/management/products?*q=FIXTURE-CAM&*",
    (route) => route.fulfill({ status: 503, json: {} }),
    { times: 1 },
  );
  await filter.fill("FIXTURE-CAM");
  await expect(
    page.getByText("Failed to load products", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  const filtered = page.waitForRequest(
    (request) =>
      request.url().includes("/api/management/requests?") &&
      request.url().includes("productId=00000000-0000-4000-8000-000000000022"),
  );
  await page.getByRole("button", { name: "Fixture camera" }).click();
  await filtered;
  await expect(
    page.getByRole("button", { name: "Clear product filter" }),
  ).toBeVisible();
});

test("request status tabs clear incompatible stale filtering and recover a lost last page", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "admin");
  let removed = false;
  await page.clock.install();
  await page.route("**/api/management/requests?*", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("status") !== "closed") return route.continue();
    const last = params.get("offset") === "25";
    const data = await (await route.fetch()).json();
    await route.fulfill({
      json: {
        rows: last && removed ? [] : data.rows,
        totalCount: removed ? 25 : 26,
      },
    });
  });
  await page.goto("/en/admin/requests?status=new&stale=true");
  await expect(
    page.getByRole("button", { name: "Refresh queue" }),
  ).toBeEnabled();
  const closed = page.waitForRequest((request) =>
    request.url().includes("/api/management/requests?status=closed"),
  );
  await page.getByRole("button", { name: "Closed", exact: true }).click();
  expect(new URL((await closed).url()).searchParams.has("stale")).toBe(false);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("26 requests · 2 of 2")).toBeVisible();
  const refresh = page.getByRole("button", { name: "Refresh queue" });
  await expect(refresh).toBeEnabled();
  // An unchanged query must not send the operator back to the first page.
  await page.getByRole("searchbox", { name: "Search requests" }).fill(" ");
  await page.clock.fastForward(500);
  await expect(refresh).toBeEnabled();
  await expect(page.getByText("26 requests · 2 of 2")).toBeVisible();
  removed = true;
  await refresh.click();
  await expect(page.getByText("25 requests · 1 of 1")).toBeVisible();
  await expect(page.getByRole("table")).toContainText("Sender 3");
  await page.unrouteAll({ behavior: "wait" });
});
