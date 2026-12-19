import {
  expect,
  test,
  type Page,
  type APIRequestContext,
} from "@playwright/test";

const authServer = "http://127.0.0.1:54331";
type Message = { code: string; redirect: string };

async function requestReset(
  page: Page,
  request: APIRequestContext,
  locale: string,
  resend = false,
) {
  const email = `recovery-${crypto.randomUUID()}@example.test`;
  await page.goto(`/${locale}/forgot-password`);
  await page.locator('input[name="email"]').fill(email);
  await page.locator('main button[type="submit"]').click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/check-email$`));
  if (resend) {
    const response = page.waitForResponse((r) =>
      r.url().includes("/api/auth/resend-reset"),
    );
    await page
      .getByRole("button", {
        name: locale === "he" ? "שלח שוב" : /resend/i,
      })
      .click();
    const resent = await response;
    expect(resent.ok()).toBeTruthy();
    expect(new URL(resent.url()).search).toBe("");
    expect(resent.request().postDataJSON()).toMatchObject({ email, locale });
    await expect(page.locator("main").getByRole("status")).toHaveText(
      locale === "he"
        ? "נשלח שוב בהצלחה. בדוק את תיבת הדואר שלך."
        : "Sent again successfully. Check your inbox.",
    );
  }
  const messages: Message[] = await (
    await request.get(`${authServer}/test/messages?email=${email}`)
  ).json();
  expect(messages).toHaveLength(resend ? 2 : 1);
  const message = messages.at(-1)!;
  const link = new URL(message.redirect);
  expect(link.origin).toBe(new URL(page.url()).origin);
  expect(link.pathname).toBe("/auth/callback");
  expect(link.searchParams.get("next")).toBe(`/${locale}/reset-password`);
  link.searchParams.set("code", message.code);
  return { email, link };
}

test("resend returns the shared rate-limit status without putting the email in the URL", async ({
  baseURL,
  request,
}) => {
  const response = await request.post("/api/auth/resend-reset", {
    headers: { origin: baseURL! },
    data: { email: "fixture-rate-limit@example.test", locale: "en" },
  });
  expect(response.status()).toBe(429);
  expect(response.headers()["retry-after"]).toBe("60");
  expect(await response.json()).toMatchObject({ code: "rate_limited" });
});

for (const locale of ["en", "he"]) {
  for (const resend of [false, true]) {
    test(`${locale}: ${resend ? "resent" : "initial"} recovery link allows a password change`, async ({
      page,
      request,
    }) => {
      const { email, link } = await requestReset(page, request, locale, resend);
      await page.goto(link.toString());
      await expect(page).toHaveURL(new RegExp(`/${locale}/reset-password$`));
      expect(new URL(page.url()).origin).toBe(link.origin);
      const password = page.locator('input[name="password"]');
      const confirm = page.locator('input[name="confirmPassword"]');
      await expect(password).toHaveAttribute("minlength", "8");
      await expect(confirm).toHaveAttribute("required", "");
      await password.fill("New-Password-123!");
      await confirm.fill("Does-Not-Match-123!");
      await page.locator('main button[type="submit"]').click();
      await expect(page.locator("main form").getByRole("status")).toContainText(
        locale === "he" ? "הסיסמאות אינן תואמות" : "Passwords do not match",
      );
      await confirm.fill("New-Password-123!");
      await page.locator('main button[type="submit"]').click();
      await expect(page).toHaveURL(new RegExp(`/${locale}/login$`));
      await expect(
        page.locator("main").getByText(email, { exact: true }),
      ).toBeVisible();
      await page
        .getByRole("button", {
          name: locale === "he" ? "הזן כתובת אחרת" : "Enter a different email",
        })
        .click();
      await expect(page.locator('input[name="email"]')).toBeFocused();
      const login = await request.post(
        `${authServer}/auth/v1/token?grant_type=password`,
        { data: { email, password: "New-Password-123!" } },
      );
      expect(login.ok()).toBeTruthy();
      // Consumed codes cannot be reused, even after an earlier valid session.
      await page.goto(link.toString());
      await expect(page.locator("main").getByRole("alert")).toBeVisible();
      await expect(page.locator('input[name="password"]')).toHaveCount(0);
    });
  }

  test(`${locale}: PKCE recovery falling back to homepage reaches reset`, async ({
    page,
    request,
  }) => {
    const { link } = await requestReset(page, request, locale);
    link.pathname = locale === "en" ? "/en" : "/";
    link.searchParams.delete("next");
    await page.goto(link.toString());
    await expect(page).toHaveURL(new RegExp(`/${locale}/reset-password$`));
    await expect(page.locator('input[name="password"]')).toBeVisible();
  });

  test(`${locale}: implicit recovery on homepage reaches reset and clears tokens`, async ({
    page,
    request,
  }) => {
    const session = await (
      await request.post(`${authServer}/test/session`, {
        data: { email: "implicit@example.test" },
      })
    ).json();
    const hash = new URLSearchParams({ ...session, type: "recovery" });
    hash.delete("user");
    await page.goto(`/${locale}#${hash}`);
    await expect(page).toHaveURL(new RegExp(`/${locale}/reset-password$`));
    await expect(page.locator('input[name="password"]')).toBeVisible();
  });
}

test("token-hash email template opens the password form", async ({ page }) => {
  await page.goto(
    "/auth/verify?token_hash=valid-test-hash&type=recovery&locale=en",
  );
  await expect(page).toHaveURL(/\/en\/reset-password$/);
  await expect(page.locator('input[name="password"]')).toBeVisible();
});

test("expired hash link on homepage gives a usable error without exposing tokens", async ({
  page,
}) => {
  await page.goto(
    "/en#error=access_denied&error_code=otp_expired&error_description=expired",
  );
  // Both the homepage and the reset page hydrate before the fragment is gone.
  await expect(page).toHaveURL(/\/en\/reset-password$/, { timeout: 15_000 });
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "invalid or has expired",
  );
  await expect(
    page.getByRole("link", { name: "Request a new reset link" }),
  ).toBeVisible();
});

test("recovery without the originating browser verifier shows an error", async ({
  page,
}) => {
  await page.goto(
    "/auth/callback?code=missing-verifier&next=/en/reset-password",
  );
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "same browser",
  );
  await expect(page.locator('input[name="password"]')).toHaveCount(0);
});

test("retry after a failed reset logout never changes the password twice", async ({
  page,
  request,
}) => {
  const { link } = await requestReset(page, request, "en");
  await page.goto(link.toString());
  let changes = 0;
  page.on("request", (r) => {
    if (r.method() === "PUT" && r.url().includes("/auth/v1/user")) changes++;
  });
  await page.route("**/auth/v1/logout*", (route) =>
    route.fulfill({
      status: 400,
      headers: { "access-control-allow-origin": "*" },
      json: { msg: "Logout unavailable" },
    }),
  );
  await page.locator('input[name="password"]').fill("New-Password-123!");
  await page.locator('input[name="confirmPassword"]').fill("New-Password-123!");
  await page.locator('main button[type="submit"]').click();
  await expect(page.locator("main form").getByRole("status")).toContainText(
    "Password updated.",
  );
  await expect(page.locator('input[name="password"]')).toHaveCount(0);
  await page.unroute("**/auth/v1/logout*");
  await page.getByRole("button", { name: "Retry logout" }).click();
  await expect(page).toHaveURL(/\/en\/login$/);
  expect(changes).toBe(1);
});
