import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { fixtureCookie } from "./commerce-fixture-cookie.mjs";

const base = process.env.COMMERCE_NEXT_URL;
assert.equal(new URL(base).hostname, "127.0.0.1");
const actors = JSON.parse(process.env.COMMERCE_TEST_ACTORS);
const browser = await chromium.launch();
try {
  for (const role of [
    "visitor",
    "inactive",
    "customer",
    "worker",
    "admin",
    "ceo",
  ]) {
    const context = await browser.newContext({ baseURL: base });
    if (role !== "visitor")
      await context.addCookies([fixtureCookie(actors[role], base)]);
    const page = await context.newPage();
    if (role === "visitor" || role === "inactive") {
      await page.goto("/en/admin/accounts");
      await expect(page).toHaveURL(base + "/en/login");
    } else if (role === "admin" || role === "ceo") {
      await page.goto("/en/admin/accounts");
      await expect(page.locator(".mgmt-shell-root")).toBeVisible();
    } else {
      for (const [path, locale] of [
        ["/admin", "he"],
        ["/en/admin/accounts", "en"],
        ["/he/admin/pos", "he"],
        ["/en/admin/users", "en"],
      ]) {
        const response = await page.goto(path);
        const document = await response.text();
        for (const other of [actors.admin, actors.ceo, actors.inactive]) {
          assert.ok(
            !document.includes(other.email) && !document.includes(other.id),
          );
        }
        const heading = locale === "en" ? "Access restricted" : "הגישה מוגבלת";
        await expect(
          page.getByRole("heading", { level: 1, name: heading }),
        ).toBeVisible();
        await expect(page.locator(".mgmt-shell-root")).toHaveCount(0);
        await expect(
          page.locator("#main-content a", {
            hasText: locale === "en" ? "Back to my account" : "חזרה לחשבון שלי",
          }),
        ).toHaveAttribute("href", "/" + locale + "/account");
      }
      await page.getByRole("link", { name: "Back to my account" }).click();
      await expect(page.locator(".account-profile-header h1")).toHaveText(
        actors[role].name,
      );
    }
    if (role !== "admin" && role !== "ceo") {
      for (const response of [
        await context.request.get("/api/management/users"),
        await context.request.post("/api/management/product-prices", {
          headers: { origin: base },
          data: {},
        }),
        await context.request.post("/api/ceo", {
          headers: { origin: base },
          data: {},
        }),
      ]) {
        assert.equal(response.status(), 403);
        assert.deepEqual(await response.json(), { error: "Forbidden" });
        assert.match(response.headers()["cache-control"], /private/);
        assert.match(response.headers()["cache-control"], /no-store/);
      }
    } else {
      const data = await context.request.get(
        "/api/management/commerce/expenses",
      );
      assert.equal(data.status(), 200);
      assert.match(data.headers()["cache-control"], /no-store/);
      const unavailable = await context.request.get(
        "/api/management/product-prices",
      );
      assert.equal(unavailable.status(), 500);
      assert.deepEqual(await unavailable.json(), {
        error: "Unable to load product prices",
      });
    }
    console.log("Passed management access checks for " + role);
    await context.close();
  }
} finally {
  await browser.close();
}
