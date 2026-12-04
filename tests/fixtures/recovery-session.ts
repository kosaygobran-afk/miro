import { expect, type Page } from "@playwright/test";

export async function signInAsFixtureAccount(
  page: Page,
  baseURL: string,
  account: string,
  directoryRpc?: "missing" | "denied",
) {
  const result = await page.request.post(
    "http://127.0.0.1:54331/test/session",
    {
      data: { email: `management-${account}@example.test`, directoryRpc },
    },
  );
  expect(result.ok()).toBe(true);
  const session = await result.json();
  await page.context().addCookies([
    {
      name: "sb-127-auth-token",
      value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`,
      url: baseURL,
    },
  ]);
}
