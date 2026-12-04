import { expect, test } from "@playwright/test";

for (const locale of ["he", "en"]) {
  test(`${locale}: signup shows localized retry feedback and a sign-in action`, async ({
    page,
  }) => {
    const cors = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "POST, OPTIONS",
    };
    await page.route("**/auth/v1/signup*", async (route) => {
      if (route.request().method() === "OPTIONS")
        return route.fulfill({ status: 204, headers: cors });
      return route.fulfill({
        status: 429,
        headers: cors,
        json: {
          code: "over_email_send_rate_limit",
          msg: "For security purposes, you can only request this after 17 seconds.",
        },
      });
    });
    await page.goto(`/${locale}/signup`);
    const panel = page.locator(".miro-auth-panel");
    const link = panel.getByRole("link", {
      name: locale === "he" ? "כניסה לחשבון" : "Sign In",
    });
    await expect(link).toHaveAttribute("href", `/${locale}/login`);
    await expect(link).toHaveClass(/miro-button-secondary/);
    await panel.locator('input[name="name"]').fill("Fixture User");
    await panel.locator('input[name="email"]').fill("fixture@example.test");
    await panel.locator('input[name="password"]').fill("Fixture-Password-42!");
    await panel.locator('button[type="submit"]').click();
    const status = panel.getByRole("status");
    await expect(status).toHaveText(
      locale === "he"
        ? "לצורכי אבטחה, אפשר לנסות שוב בעוד 17 שניות."
        : "For security, try again in 17 seconds.",
    );
    await expect(status).toHaveCSS(
      "direction",
      locale === "he" ? "rtl" : "ltr",
    );
  });

  for (const area of ["account", "worker", "admin"]) {
    test(`visitor cannot open ${locale}/${area}`, async ({ page }) => {
      await page.goto(`/${locale}/${area}`);
      await expect(page).toHaveURL(new RegExp(`/${locale}/login$`));
    });
  }
}
test("callback rejects external redirect and missing code", async ({
  request,
}) => {
  for (const next of [
    "https://example.com",
    "//example.com",
    "/\\example.com",
    "/en/account",
  ]) {
    const response = await request.get(
      `/auth/callback?next=${encodeURIComponent(next)}`,
      { maxRedirects: 0 },
    );
    expect(response.status()).toBe(307);
    const location = new URL(response.headers().location);
    expect(location.pathname).toMatch(/^\/(he|en)\/login$/);
  }
});
test("anonymous management and account writes are rejected", async ({
  request,
  baseURL,
}) => {
  expect((await request.get("/api/management/users")).status()).toBe(403);
  expect(
    (
      await request.post("/api/account", {
        headers: { origin: baseURL! },
        data: { action: "profile", full_name: "Attacker", phone: "" },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.post("/api/account", {
        headers: { origin: "https://example.com" },
        data: {},
      })
    ).status(),
  ).toBe(403);
});
test("reset password without a session offers a fresh link", async ({
  page,
}) => {
  await page.goto("/en/reset-password");
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "invalid or has expired",
  );
  await expect(
    page.getByRole("link", { name: "Request a new reset link" }),
  ).toHaveAttribute("href", "/en/forgot-password");
  await expect(page.locator('input[name="password"]')).toHaveCount(0);
});
test("auth panel stays centered between header and footer on tall viewports", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1080, height: 1600 });
  await page.goto("/en/login");
  const gaps = await page.evaluate(() => {
    const section = document.querySelector("main > .miro-auth-page");
    const panel = document.querySelector(".miro-auth-panel");
    if (!section || !panel) {
      throw new Error("Auth page shell is missing");
    }
    const shell = section.getBoundingClientRect();
    const card = panel.getBoundingClientRect();
    return { above: card.top - shell.top, below: shell.bottom - card.bottom };
  });
  expect(gaps.above).toBeGreaterThan(40);
  expect(Math.abs(gaps.above - gaps.below)).toBeLessThanOrEqual(2);
});
