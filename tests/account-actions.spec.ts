import { expect, test } from "@playwright/test";
import { signInAsFixtureAccount } from "./fixtures/recovery-session";

for (const surface of ["header", "dashboard"] as const) {
  test(
    surface + " logout waits for confirmation and allows retry",
    async ({ page, baseURL }) => {
      await signInAsFixtureAccount(page, baseURL!, "customer");
      await page.goto("/en/account");
      const header = surface === "header";
      if (header)
        await page
          .locator(".premium-header-actions .premium-account-trigger")
          .click();
      const region = page.locator(
        header ? ".premium-account-dropdown" : ".account-profile-header",
      );
      const logout = region.getByRole(header ? "menuitem" : "button", {
        name: /log ?out|sign out/i,
      });
      await page.route(
        "**/api/auth/logout",
        (route) => route.fulfill(header ? { status: 503 } : { json: {} }),
        { times: 1 },
      );
      await logout.click();
      await expect(region.getByRole("alert")).toContainText(
        "could not confirm logout",
      );
      await expect(page).toHaveURL(/\/en\/account$/);
      await logout.click();
      await expect(page).toHaveURL(header ? /\/en$/ : /\/en\/login$/);
      expect(
        await (await page.request.get("/api/auth/session")).json(),
      ).toMatchObject({ authenticated: false });
    },
  );
}

test("a session switch blocks stale profile, enquiry and saved product actions", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "customer");
  await page.goto("/en/account");
  const profile = page.locator(".account-form").first();
  const request = page.locator(".account-form").last();
  await profile.locator('[name="full_name"]').fill("Unsaved profile");
  await request.locator("textarea").fill("My unsent service question");
  await signInAsFixtureAccount(page, baseURL!, "worker");
  for (const form of [profile, request]) {
    await form.getByRole("button").click();
    await expect(form.getByRole("status")).toContainText("account changed");
  }
  await expect(request.locator("textarea")).toHaveValue(
    "My unsent service question",
  );
  const removal = await page.request.delete(
    "/api/account/saved-products?productId=00000000-0000-4000-8000-000000000022",
    {
      headers: {
        origin: baseURL!,
        "X-Account-Owner": "00000000-0000-4000-8000-000000000010",
      },
    },
  );
  expect(removal.status()).toBe(409);
});

for (const locale of ["en", "he"]) {
  test(`${locale} account summary links focus the corresponding history section`, async ({
    page,
    baseURL,
  }) => {
    await signInAsFixtureAccount(page, baseURL!, "customer");
    await page.goto(`/${locale}/account`);
    const summary = page.locator(".account-summary");
    await expect(summary.getByRole("link")).toHaveCount(4);
    for (const section of ["orders", "requests", "invoices", "saved"]) {
      const target = "#account-" + section;
      await summary.locator(`a[href="${target}"]`).press("Enter");
      await expect(page.locator(target)).toBeFocused();
      await expect(
        page.locator(target).getByRole("heading").first(),
      ).toBeInViewport();
    }
    await expect(page.locator(".account-cart-link")).toHaveAttribute(
      "href",
      `/${locale}/cart`,
    );
  });
}
