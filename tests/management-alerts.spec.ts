import { expect, test } from "@playwright/test";
import { signInAsFixtureAccount } from "./fixtures/recovery-session";

const health = "/api/management/catalog-image-health";
const productId = "bd900000-0000-4000-8000-000000000002";
const issue = {
  product_id: productId,
  name_en: "Fixture camera",
  name_he: "מצלמת בדיקה",
  gallery_position: 1,
  source_key: "a".repeat(64),
  host: "images.example.test",
  outcome: "missing",
  http_status: 404,
};

function imageReport(issues: (typeof issue)[], checked = 0) {
  return {
    issue_count: issues.length,
    total_sources: 3,
    unchecked_sources: 0,
    last_checked_at: "2026-12-15T09:00:00Z",
    checked,
    issues,
  };
}

test("CEO entry and SPA return check images before the bell is opened", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsFixtureAccount(page, baseURL!, "ceo");
  const calls: string[] = [];
  let scans = 0;
  let issues: (typeof issue)[] = [];
  await page.route(`**${health}**`, async (route) => {
    const method = route.request().method();
    calls.push(method);
    if (method === "POST" && ++scans === 3) issues = [issue];
    await route.fulfill({ json: imageReport(issues) });
  });

  await page.goto("/en/admin");
  await expect.poll(() => calls).toEqual(["GET", "POST"]);
  await page.locator('.mgmt-sidebar a[href="/en/admin/users"]').click();
  await expect(page).toHaveURL(/\/en\/admin\/users$/);
  await expect.poll(() => calls).toEqual(["GET", "POST", "GET", "POST"]);
  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await expect(page).toHaveURL(/\/en\/admin$/);

  const bell = page.getByRole("button", {
    name: "Image alerts (1)",
    exact: true,
  });
  await expect(bell).toBeVisible();
  expect(calls.slice(4)).toEqual(["GET", "POST"]);
  await bell.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Image alerts" });
  await expect(
    dialog.getByRole("link", { name: "Fixture camera" }),
  ).toHaveAttribute("href", `/en/admin/products/${productId}?section=media`);
  await expect(dialog.getByText("HTTP 404")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(bell).toBeFocused();
});

test("CEO alerts recover on page restoration after an unavailable scan", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAsFixtureAccount(page, baseURL!, "ceo");
  let unavailable = true;
  let scans = 0;
  let issues: (typeof issue)[] = [];
  await page.route(`**${health}**`, async (route) => {
    if (route.request().method() === "POST") {
      scans++;
      if (unavailable)
        return route.fulfill({
          status: 503,
          json: { code: "image_health_unavailable" },
        });
      issues = [issue];
      return route.fulfill({ json: imageReport(issues, 1) });
    }
    return route.fulfill({ json: imageReport(issues) });
  });

  await page.goto("/he/admin/users");
  const failedBell = page.getByRole("button", { name: /העדכון נכשל/ });
  await expect(failedBell).toBeVisible();
  const savedRead = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === health &&
      response.request().method() === "GET",
  );
  await failedBell.click();
  await savedRead;
  const dialog = page.getByRole("dialog", { name: "התראות תמונות" });
  await expect(dialog.getByRole("alert")).toContainText(
    "מוצגות התוצאות האחרונות שנשמרו",
  );
  await page.keyboard.press("Escape");
  unavailable = false;
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    ),
  );
  const bell = page.getByRole("button", {
    name: "התראות תמונות (1)",
    exact: true,
  });
  await expect(bell).toBeVisible();
  expect(scans).toBe(2);
  await bell.click();
  await expect(dialog.getByRole("link", { name: "מצלמת בדיקה" })).toBeVisible();
  const checkNow = dialog.getByRole("button", { name: "בדיקה עכשיו" });
  const manual = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.pathname === health &&
      request.method() === "POST" &&
      url.searchParams.get("recheck") === "1"
    );
  });
  await checkNow.click();
  await manual;
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
});

test("admin sees no alert bell and the real report route denies access", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "admin");
  await page.goto("/en/admin/users");
  await expect(page.getByRole("table")).toContainText("Fixture worker");
  await expect(page.getByRole("button", { name: /Image alerts/ })).toHaveCount(
    0,
  );
  expect((await page.request.get(health)).status()).toBe(403);
});

const requests = "/api/management/requests";
const counts = requests + "?view=open-count";

test("the CEO inbox tracks unresolved requests through the drawer and queue", async ({
  page,
  baseURL,
}) => {
  await page.clock.install();
  await signInAsFixtureAccount(page, baseURL!, "ceo");
  const countRead = page.waitForResponse((response) =>
    response.url().endsWith(counts),
  );
  await page.goto("/en/admin/users");
  expect(await (await countRead).json()).toEqual({ totalCount: 3 });
  const messages = page.locator('button[aria-label^="Customer messages"]');
  await expect(messages).toHaveAccessibleName("Customer messages (3)");
  const bell = page.locator('button[aria-label^="Image alerts"]');
  await expect(bell).toHaveAccessibleName("Image alerts (1)");
  await bell.click();
  const imagePanel = page.getByRole("dialog", { name: "Image alerts" });
  await expect(imagePanel.getByText("Fixture camera")).toBeVisible();
  await expect(imagePanel.getByText(/image could not be found/i)).toBeVisible();
  await expect(
    imagePanel.getByText("Checked 1 of 1 image sources"),
  ).toBeVisible();
  // Move to the inbox before the closing drawer's next animation frame.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.keyboard.press("Escape");
  await expect(imagePanel).toBeHidden();
  await messages.focus();
  await page.clock.runFor(50);
  await expect(messages).toBeFocused();
  await page.clock.resume();
  await page.keyboard.press("Enter");
  const inbox = page.getByRole("dialog", { name: "Customer messages" });
  await expect(inbox.getByRole("listitem")).toHaveCount(3);
  await expect(inbox.getByRole("listitem").first()).toContainText(
    "Question 0 about delivery",
  );
  await inbox.getByRole("button", { name: /Sender 0/ }).click();
  const details = page.locator("[data-request-workspace]");
  const change = async (status: string) => {
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        response.url().endsWith(requests),
    );
    await details.getByRole("button", { name: status, exact: true }).click();
    expect((await saved).ok()).toBe(true);
    await expect(details.getByText("Update saved")).toBeVisible();
  };
  await change("In progress");
  await expect(messages).toHaveAttribute("aria-label", "Customer messages (3)");
  await page.route(
    "**/api/management/requests",
    (route) => route.fulfill({ status: 503, json: { error: "Save failed" } }),
    { times: 1 },
  );
  await details.getByRole("button", { name: "Closed", exact: true }).click();
  await expect(details.getByText("Save failed")).toBeVisible();
  await expect(messages).toHaveAttribute("aria-label", "Customer messages (3)");
  await change("Closed");
  await expect(messages).toHaveAttribute("aria-label", "Customer messages (2)");
  await page.keyboard.press("Escape");
  await expect(inbox.getByRole("listitem")).toHaveCount(2);
  await inbox.getByRole("link", { name: "All open requests" }).click();
  await expect(page).toHaveURL(/requests\?status=open$/);
  await expect(page.getByRole("table")).not.toContainText("Sender 0");
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page
    .getByRole("row")
    .filter({ hasText: "Sender 0" })
    .getByRole("button", { name: "Open request details" })
    .click();
  await change("New");
  await expect(messages).toHaveAttribute("aria-label", "Customer messages (3)");
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(messages).toHaveAccessibleName("Customer messages (3)");
});

test("the Hebrew mobile inbox fits alongside the bell and refreshes new arrivals", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "ceo");
  await page.setViewportSize({ width: 320, height: 750 });
  await page.clock.install();
  let count = 0;
  await page.route("**" + counts, (route) =>
    route.fulfill({ json: { totalCount: count } }),
  );
  await page.goto("/he/admin/users");
  const messages = page.locator('button[aria-label^="הודעות מלקוחות"]');
  await expect(messages).toHaveAccessibleName("הודעות מלקוחות");
  count = 3;
  await page.clock.fastForward(46000);
  await expect(messages).toHaveAccessibleName("הודעות מלקוחות (3)");
  const bell = page.locator('button[aria-label^="התראות תמונות"]');
  await expect(bell).toBeInViewport({ ratio: 1 });
  await expect(messages).toBeInViewport({ ratio: 1 });
  await messages.click();
  const inbox = page.getByRole("dialog", { name: "הודעות מלקוחות" });
  await expect(inbox.getByText("Question 0 about delivery")).toBeVisible();
  await expect(inbox.getByText("חדש", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(messages).toBeFocused();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("customer and worker accounts cannot read the inbox or its count", async ({
  page,
  baseURL,
}) => {
  for (const role of ["worker", "customer", "blocked"]) {
    await signInAsFixtureAccount(page, baseURL!, role);
    for (const path of [counts, requests + "?status=open"]) {
      expect((await page.request.get(path)).status()).toBe(403);
    }
  }
});

test("automatic image checks finish a full batch and clear a repaired finding", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "ceo");
  let scans = 0;
  await page.route(`**${health}**`, async (route) => {
    const scan = route.request().method() === "POST";
    if (scan) scans++;
    await route.fulfill({
      json: {
        ...imageReport(
          scans < 2 ? [issue] : [],
          scan ? (scans === 1 ? 12 : 1) : 0,
        ),
        total_sources: 13,
        unchecked_sources: scans < 2 ? 1 : 0,
      },
    });
  });
  await page.goto("/en/admin/users");
  const bell = page.locator('button[aria-label^="Image alerts"]');
  await expect(bell).toHaveAccessibleName("Image alerts (1)");
  await bell.click();
  const panel = page.getByRole("dialog", { name: "Image alerts" });
  await expect(panel.getByText("Checked 13 of 13 image sources")).toBeVisible({
    timeout: 10000,
  });
  expect(scans).toBe(2);
  await expect(panel.getByText(/no reported issues/)).toBeVisible();
  await expect(bell).toHaveAttribute("aria-label", "Image alerts");
});
