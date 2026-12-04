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

test("the directory combines literal search, filters and pagination", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "admin");
  const search = await page.request.get(usersApi, {
    params: { q: "AGEMENT-", role: "admin", status: "active", limit: 1 },
  });
  expect(search.status()).toBe(200);
  expect(await search.json()).toMatchObject({
    users: [{ email: "management-admin@example.test", role: "admin" }],
    totalCount: 1,
    limit: 1,
    offset: 0,
  });
  const next = await page.request.get(usersApi, {
    params: { q: "AGEMENT-", role: "admin", status: "active", offset: 1 },
  });
  expect(await next.json()).toMatchObject({ users: [], totalCount: 1 });
});

test("the browser can search beyond its initial directory page", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "admin");
  await page.goto("/en/admin/users");
  const table = page.getByRole("table");
  await expect(table).toContainText("Fixture worker");
  await expect(table).not.toContainText("management-directory-1@example.test");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(table).toContainText("management-directory-1@example.test");
  await page
    .getByRole("searchbox", { name: "Search accounts" })
    .fill("management-directory-25@");
  await expect(table).toContainText("management-directory-25@example.test");
  await expect(table).not.toContainText("management-directory-1@example.test");
  await expect(
    page.getByRole("status").filter({ hasText: "Showing" }),
  ).toContainText("of 1");
});

test("the user directory stays available before the database rollout", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "admin", "missing");
  await page.goto("/en/admin/users");
  await expect(page.getByRole("table")).toContainText("Fixture worker");

  const response = await page.request.get(usersApi, {
    params: { q: "management-worker@", role: "worker", limit: 1 },
  });
  expect(response.ok()).toBe(true);
  expect(response.headers()["cache-control"]).toBe("private, no-store");
  expect(await response.json()).toMatchObject({
    users: [{ email: "management-worker@example.test", role: "worker" }],
    totalCount: 1,
  });
});

test("an explicit directory RPC denial never uses the legacy reader", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "admin", "denied");
  const response = await page.request.get(usersApi);
  expect(response.status()).toBe(403);
  expect(await response.json()).not.toHaveProperty("users");
});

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

test("a requeue reason applies to one job and its confirmation survives refresh", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "ceo");
  const ids = [
    "832a0000-0000-4000-8000-000000000001",
    "832b0000-0000-4000-8000-000000000002",
  ];
  let failures = ids.map((id) => ({ id }));
  await page.route("**/api/management/commerce/settings?*", (route) =>
    route.fulfill({ json: { rows: [] } }),
  );
  await page.route("**/api/management/commerce/integrations?*", (route) =>
    route.fulfill({ json: { rows: [], runtime: { failures } } }),
  );
  const submitted: unknown[] = [];
  await page.route("**/api/management/commerce/outbox", (route) => {
    const body = route.request().postDataJSON();
    submitted.push(body);
    failures = failures.filter(({ id }) => id !== body.outbox_id);
    return route.fulfill({ json: { requeued: true } });
  });
  await page.goto("/en/admin/integrations");
  const buttons = page.getByRole("button", { name: "Requeue", exact: true });
  await expect(buttons).toHaveCount(2);
  await page.getByLabel("Requeue reason").first().fill("Reviewed first job");
  await expect(buttons.first()).toBeEnabled();
  await expect(buttons.last()).toBeDisabled();
  await buttons.first().click();
  await expect(buttons).toHaveCount(1);
  await expect(page.getByText("Job returned to the queue.")).toBeVisible();
  await page.getByLabel("Requeue reason").fill("Reviewed last job");
  await buttons.first().click();
  await expect(buttons).toHaveCount(0);
  await expect(page.getByText("Job returned to the queue.")).toBeVisible();
  expect(submitted).toEqual([
    { outbox_id: ids[0], reason: "Reviewed first job" },
    { outbox_id: ids[1], reason: "Reviewed last job" },
  ]);
});
