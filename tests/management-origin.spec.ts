import { expect, test } from "@playwright/test";
import { signInAsFixtureAccount } from "./fixtures/recovery-session";

const usersApi = "/api/management/users";

for (const { account, locale, refresh } of [
  { account: "admin", locale: "en", refresh: "Refresh" },
  { account: "ceo", locale: "he", refresh: "רענון" },
]) {
  test(`${account} refreshes the ${locale} user directory with a browser GET`, async ({
    page,
    baseURL,
  }) => {
    await signInAsFixtureAccount(page, baseURL!, account);
    await page.goto(`/${locale}/admin/users`);
    await expect(page.getByRole("table")).toContainText("Fixture worker");

    const pending = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === usersApi &&
        response.request().method() === "GET",
    );
    await page.getByRole("button", { name: refresh, exact: true }).click();
    const response = await pending;
    const requestHeaders = await response.request().allHeaders();
    expect(requestHeaders.origin).toBeUndefined();
    expect(requestHeaders["sec-fetch-site"]).toBe("same-origin");
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    await expect(page.getByRole("table")).toContainText("Fixture worker");
    await page.reload();
    await expect(page.getByRole("table")).toContainText("Fixture worker");
  });
}

for (const account of ["guest", "customer", "worker", "suspended", "blocked"]) {
  test(`${account} cannot read the management user directory`, async ({
    page,
    baseURL,
  }) => {
    if (account !== "guest")
      await signInAsFixtureAccount(page, baseURL!, account);
    if (account === "customer" || account === "worker") {
      const session = await page.request.get("/api/auth/session");
      expect(await session.json()).toMatchObject({
        authenticated: true,
        role: account,
      });
    }
    const response = await page.request.get(usersApi, {
      headers: { "sec-fetch-site": "same-origin" },
    });
    expect(response.status()).toBe(403);
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    expect(await response.json()).not.toHaveProperty("users");
  });
}

test("management HEAD and commerce reads apply the same origin policy", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "admin");
  const head = await page.request.head(usersApi);
  expect(head.status()).toBe(200);
  expect(await head.text()).toBe("");
  expect(head.headers()["cache-control"]).toBe("private, no-store");

  const product = "/api/management/commerce/product-channel";
  // The read reached route validation, which requires a product ID.
  expect((await page.request.get(product)).status()).toBe(400);
  const rejectedHeaders: Record<string, string>[] = [
    { "sec-fetch-site": "same-site" },
    { "sec-fetch-site": "cross-site" },
    { origin: "https://outside.example" },
  ];
  for (const path of [usersApi, product]) {
    for (const headers of rejectedHeaders) {
      const denied = await page.request.get(path, { headers });
      expect(denied.status()).toBe(403);
      expect(denied.headers()["access-control-allow-origin"]).toBeUndefined();
    }
  }
});

test("management mutations require a matching origin and retain capability restrictions", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "ceo");
  const rejectedHeaders: Record<string, string>[] = [
    {},
    { origin: "https://outside.example" },
    { origin: baseURL!, "sec-fetch-site": "same-site" },
  ];
  for (const [method, url] of [
    ["POST", "/api/management/categories"],
    ["PUT", "/api/management/settings/glass"],
    ["PATCH", usersApi],
    ["DELETE", usersApi],
  ]) {
    for (const headers of rejectedHeaders) {
      const denied = await page.request.fetch(url, {
        method,
        headers,
        data: {},
      });
      expect(denied.status()).toBe(403);
    }
    const validation = await page.request.fetch(url, {
      method,
      headers: { origin: baseURL! },
      data: {},
    });
    expect(validation.status()).toBe(400);
  }

  const data = {
    userId: "00000000-0000-4000-8000-000000000010",
    status: "active",
  };
  const headers = { origin: baseURL!, "sec-fetch-site": "same-origin" };
  expect((await page.request.patch(usersApi, { headers, data })).ok()).toBe(
    true,
  );
  await signInAsFixtureAccount(page, baseURL!, "admin");
  expect((await page.request.patch(usersApi, { headers, data })).status()).toBe(
    403,
  );
});
