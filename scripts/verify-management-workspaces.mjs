import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import { fixtureCookie } from "./commerce-fixture-cookie.mjs";

const base = process.env.COMMERCE_NEXT_URL;
const gateway = process.env.COMMERCE_FIXTURE_URL;
const actors = JSON.parse(process.env.COMMERCE_TEST_ACTORS || "{}");
for (const origin of [base, gateway]) {
  const url = new URL(origin);
  assert.equal(url.protocol, "http:");
  assert.equal(url.hostname, "127.0.0.1");
  assert.ok(url.port);
}
assert.ok(actors.ceo && actors.admin && actors.customer && actors.worker);
assert.ok(process.env.COMMERCE_PSQL && process.env.COMMERCE_PG_PORT);

const output =
  process.env.COMMERCE_OUTPUT_DIR ||
  path.join(os.tmpdir(), `miro-management-review-${process.pid}`);
await mkdir(output, { recursive: true });
const report = {
  routes: [],
  operations: [],
  failures: [],
  navigationRetries: [],
};
const reportFile = path.join(output, "management-workspaces.json");
const fixtureProduct = "00000000-0000-4000-8000-000000009920";
const fixtureVariant = "00000000-0000-4000-8000-000000009930";
const sourceRoutes = new URL(
  "../src/app/[locale]/(protected)/admin/",
  import.meta.url,
);
const routeSegments = (await readdir(sourceRoutes, { recursive: true }))
  .filter((file) => path.basename(file) === "page.tsx")
  .map((file) => (file === "page.tsx" ? "" : "/" + path.dirname(file)))
  .sort();
const workspaceReads = {
  "/accounts": "/accounts",
  "/analytics": "/analytics",
  "/audit": "/audit",
  "/cash": "/commerce/cash",
  "/categories": "/categories",
  "/commerce-reports": "/commerce/report",
  "/customers": "/customers",
  "/documents": "/commerce/documents",
  "/expenses": "/commerce/expenses",
  "/finance": "/finance",
  "/integrations": "/commerce/integrations",
  "/inventory": "/inventory",
  "/products": "/products",
  "/products/new": "/categories",
  "/recurring": "/commerce/recurring",
  "/requests": "/requests",
  "/sales": "/sales",
  "/services": "/services",
  "/settings": "/settings",
  "/settings/page-copy": "/settings/page-copy",
  "/settings/website-images": "/settings/website-images",
  "/store-design": "/storefront/design",
  "/storefront-merchandising": "/storefront/rail",
  "/suppliers": "/suppliers",
};

function sql(query) {
  const result = spawnSync(
    process.env.COMMERCE_PSQL,
    [
      "-h",
      "127.0.0.1",
      "-p",
      process.env.COMMERCE_PG_PORT,
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-qAt",
    ],
    { input: query, encoding: "utf8", timeout: 15_000 },
  );
  assert.equal(result.status, 0, result.stderr || "Fixture query failed");
  return JSON.parse(result.stdout.trim());
}

async function api(
  context,
  endpoint,
  { method = "GET", data, status = 200 } = {},
) {
  const response = await context.request.fetch(
    `${base}/api/management${endpoint}`,
    {
      method,
      data,
      headers: { origin: base },
    },
  );
  const text = await response.text();
  assert.equal(response.status(), status, `${method} ${endpoint}: ${text}`);
  return text ? JSON.parse(text) : null;
}

async function check(name, operation, { matrix = false } = {}) {
  try {
    const details = await operation();
    (matrix ? report.routes : report.operations).push({ name, ...details });
  } catch (error) {
    report.failures.push({ name, message: error.message });
    console.error(`FAIL ${name}: ${error.message}`);
  }
  await writeFile(reportFile, JSON.stringify(report, null, 2) + "\n");
}

async function inspectWorkspace(context, route, locale, expectedRead) {
  const page = await context.newPage();
  const reads = [];
  const errors = [];
  page.on("response", (response) => {
    const { origin, pathname } = new URL(response.url());
    if (origin === base && pathname.startsWith("/api/management/"))
      reads.push({ path: pathname, status: response.status() });
  });
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    const response = await page.goto(route, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });
    assert.equal(response.status(), 200);
    assert.equal(new URL(page.url()).pathname, route);
    const shell = page.locator(".mgmt-shell-root");
    await expect(shell).toBeVisible();
    const heading = page
      .locator(".mgmt-shell__main")
      .getByRole("heading")
      .first();
    await expect(heading).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-route-loading="true"]')).toHaveCount(0, {
      timeout: 20_000,
    });
    const root = page.locator("html");
    await expect(root).toHaveAttribute("data-motion-ready", "true");
    await expect(root).toHaveAttribute("lang", locale);
    await expect(shell).toHaveAttribute("dir", locale === "he" ? "rtl" : "ltr");
    if (expectedRead) {
      await expect
        .poll(
          () =>
            reads.some(
              (read) =>
                read.path === `/api/management${expectedRead}` &&
                read.status === 200,
            ),
          {
            timeout: 25_000,
            message: `Settled workspace read ${expectedRead}`,
          },
        )
        .toBe(true);
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(
      reads.filter(({ status }) => status >= 400),
      [],
    );
    return { heading: await heading.innerText(), reads };
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch();
try {
  const ceo = await browser.newContext({
    baseURL: base,
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 1000 },
  });
  await ceo.addCookies([fixtureCookie(actors.ceo, base)]);
  const admin = await browser.newContext({ baseURL: base });
  await admin.addCookies([fixtureCookie(actors.admin, base)]);
  const page = await ceo.newPage();
  page.setDefaultNavigationTimeout(90_000);

  let productId = fixtureProduct;
  await check(
    "Category and product create, validate, filter and reopen",
    async () => {
      const category = {
        slug: "workspace-fixture-category",
        name_en: "Workspace fixture category",
        name_he: "קטגוריית בדיקה",
        sort_order: 77,
      };
      const created = (
        await api(admin, "/categories", { method: "POST", data: category })
      ).category;
      await api(admin, "/categories", {
        method: "POST",
        data: category,
        status: 409,
      });
      const renamed = (
        await api(admin, "/categories", {
          method: "PATCH",
          data: { id: created.id, name_en: "Updated fixture category" },
        })
      ).category;
      assert.equal(renamed.sort_order, 77);
      assert.equal(renamed.name_en, "Updated fixture category");

      const draft = {
        slug: "workspace-fixture-product",
        name_en: "Fixture draft",
        name_he: "טיוטת בדיקה",
      };
      assert.equal(
        (
          await api(admin, "/products", {
            method: "POST",
            data: draft,
            status: 400,
          })
        ).code,
        "category_required",
      );
      const data = { ...draft, category_id: created.id };
      const product = (await api(admin, "/products", { method: "POST", data }))
        .product;
      assert.equal(product.status, "draft");
      productId = product.id;
      await api(admin, "/products", { method: "POST", data, status: 409 });
      await api(admin, "/products", {
        method: "PATCH",
        data: { id: product.id, short_description_en: "Saved workspace draft" },
      });
      const reopened = (await api(admin, `/products/${product.id}`)).product;
      assert.equal(reopened.short_description_en, "Saved workspace draft");
      assert.equal(reopened.category_id, created.id);
      const categories = (await api(admin, "/categories")).categories;
      assert.equal(
        categories.find((row) => row.id === created.id)?.product_count,
        1,
      );
      const productPage = await api(
        admin,
        "/products?view=summary&status=active&limit=2&page=2",
      );
      assert.equal(productPage.products.length, 2);
      assert.ok(productPage.products.every((row) => row.status === "active"));
      assert.equal(
        sql(
          "select count(*) from public.products where slug='workspace-fixture-product';",
        ),
        1,
      );
      assert.equal(
        sql(
          `select count(*) from public.audit_events where entity_id='${product.id}' and action='product_created';`,
        ),
        1,
      );
    },
  );

  await check(
    "Supplier empty, failed save, retry, reopen and edit",
    async () => {
      const name = "Synthetic workspace supplier";
      await page.goto("/en/admin/suppliers", { waitUntil: "domcontentloaded" });
      await expect(
        page.getByText("No suppliers in the system", { exact: true }),
      ).toBeVisible({ timeout: 30_000 });
      await page
        .getByRole("button", { name: "Add Supplier", exact: true })
        .first()
        .click();
      const dialog = page.getByRole("dialog", { name: "Add Supplier" });
      const company = dialog.getByLabel("Company name");
      await company.fill(name);
      let requests = 0;
      const failFirstSave = async (route) => {
        if (route.request().method() === "POST" && ++requests === 1) {
          await route.fulfill({
            status: 503,
            json: { error: "Fixture supplier save unavailable" },
          });
          return;
        }
        await route.continue();
      };
      await page.route("**/api/management/suppliers", failFirstSave);
      try {
        await dialog.getByRole("button", { name: "Save", exact: true }).click();
        await expect(
          dialog.getByText("Fixture supplier save unavailable"),
        ).toBeVisible();
        await expect(company).toHaveValue(name);
        assert.equal(sql("select count(*) from public.suppliers;"), 0);
        await dialog.getByRole("button", { name: "Save", exact: true }).click();
        await expect(dialog).toBeHidden();
        assert.equal(requests, 2);
      } finally {
        await page.unroute("**/api/management/suppliers", failFirstSave);
      }
      await page.reload({ waitUntil: "domcontentloaded" });
      await page
        .getByRole("button", { name: "Edit supplier", exact: true })
        .click();
      const editor = page.getByRole("dialog", { name: "Edit Supplier" });
      await expect(editor.getByLabel("Company name")).toHaveValue(name);
      await editor.getByLabel("Notes").fill("Reopened and edited");
      await editor.getByRole("button", { name: "Save", exact: true }).click();
      await expect(editor).toBeHidden();
      const { suppliers } = await api(admin, "/suppliers");
      assert.equal(suppliers.length, 1);
      assert.equal(suppliers[0].notes, "Reopened and edited");
    },
  );

  await check(
    "Supplier partial edit preserves disabled status and currency",
    async () => {
      const supplier = (
        await api(admin, "/suppliers", {
          method: "POST",
          data: {
            company_name: "Inactive fixture supplier",
            currency: "USD",
            is_active: false,
          },
        })
      ).supplier;
      const changed = (
        await api(admin, "/suppliers", {
          method: "PATCH",
          data: { id: supplier.id, notes: "Changed only the notes" },
        })
      ).supplier;
      assert.equal(changed.is_active, false);
      assert.equal(changed.currency, "USD");
      assert.equal(changed.notes, "Changed only the notes");
    },
  );

  await check(
    "Inventory filter, pagination, insufficient stock and stale correction",
    async () => {
      const initial = await api(
        admin,
        "/inventory?search=POS-CAMERA&status=in_stock&limit=1",
      );
      const next = await api(
        admin,
        "/inventory?search=POS-CAMERA&status=in_stock&limit=1&offset=1",
      );
      assert.equal(initial.totalCount, 2);
      assert.equal(initial.items.length, 1);
      assert.equal(next.items.length, 1);
      assert.notEqual(initial.items[0].id, next.items[0].id);
      const adjusted = await api(admin, "/inventory", {
        method: "PATCH",
        data: {
          variantId: fixtureVariant,
          counted: 19,
          expectedStock: 20,
          reason: "Synthetic stock count",
        },
      });
      assert.ok(adjusted.movementId);
      await api(admin, "/inventory", {
        method: "PATCH",
        data: {
          variantId: fixtureVariant,
          counted: 18,
          expectedStock: 20,
          reason: "Stale duplicate count",
        },
        status: 409,
      });
      const rejected = await api(admin, "/inventory", {
        method: "POST",
        data: { variantId: fixtureVariant, delta: -100, type: "sale" },
        status: 400,
      });
      assert.equal(rejected.code, "insufficient_stock");
      const history = await api(
        admin,
        `/inventory?variantId=${fixtureVariant}`,
      );
      assert.equal(history.movements.length, 1);
      assert.equal(history.movements[0].delta, -1);
      assert.equal(history.movements[0].resulting_qty, 19);
    },
  );

  await check(
    "Directory search, filter, pagination and customer detail",
    async () => {
      const first = await api(admin, "/users?q=Fixture&limit=1&offset=0");
      const second = await api(admin, "/users?q=Fixture&limit=1&offset=1");
      assert.ok(first.totalCount >= 5);
      assert.equal(first.users.length, 1);
      assert.equal(second.users.length, 1);
      assert.notEqual(first.users[0].id, second.users[0].id);
      const workers = await api(admin, "/users?role=worker&status=active");
      assert.deepEqual(
        workers.users.map((user) => user.id),
        [actors.worker.id],
      );
      const customer = await api(admin, `/customers?id=${actors.customer.id}`);
      assert.equal(customer.customer.id, actors.customer.id);
      assert.equal(customer.customer.role, "customer");
      assert.deepEqual(customer.orders, []);
      const byEmail = await api(
        admin,
        `/customers?q=${encodeURIComponent(actors.customer.email)}&activeOnly=true`,
      );
      assert.deepEqual(
        byEmail.customers.map((row) => row.id),
        [actors.customer.id],
      );
      const deniedAuthDirectory = await fetch(
        `${gateway}/auth/v1/admin/users`,
        {
          headers: {
            apikey: process.env.COMMERCE_TEST_PUBLISHABLE_KEY,
            authorization: `Bearer ${actors.customer.token}`,
          },
        },
      );
      assert.equal(deniedAuthDirectory.status, 403);
      await api(admin, "/customers?id=invalid", { status: 400 });
      await api(admin, "/users", {
        method: "PATCH",
        data: { userId: actors.customer.id, status: "suspended" },
        status: 403,
      });
    },
  );

  for (const role of [
    "visitor",
    "inactive",
    "customer",
    "worker",
    "admin",
    "ceo",
  ]) {
    await check(`Management access for ${role}`, async () => {
      const context = await browser.newContext({ baseURL: base });
      try {
        if (role !== "visitor")
          await context.addCookies([fixtureCookie(actors[role], base)]);
        const allowed = role === "admin" || role === "ceo";
        await api(context, "/inventory?limit=1", {
          status: allowed ? 200 : 403,
        });
        const restricted = await context.newPage();
        await restricted.goto("/en/admin/inventory", {
          waitUntil: "domcontentloaded",
          timeout: 90_000,
        });
        if (allowed) {
          await expect(restricted.locator(".mgmt-shell-root")).toBeVisible();
        } else if (role === "visitor" || role === "inactive") {
          await expect(restricted).toHaveURL(`${base}/en/login`);
        } else {
          await expect(
            restricted.getByRole("heading", { name: "Access restricted" }),
          ).toBeVisible();
          await expect(restricted.locator(".mgmt-shell-root")).toHaveCount(0);
        }
      } finally {
        await context.close();
      }
    });
  }

  for (const locale of ["en", "he"]) {
    for (const segment of routeSegments) {
      const route = `/${locale}/admin${segment.replace("[id]", productId)}`;
      const expectedRead =
        segment === "/products/[id]"
          ? `/products/${productId}`
          : workspaceReads[segment];
      await check(
        route,
        async () => {
          try {
            return await inspectWorkspace(ceo, route, locale, expectedRead);
          } catch (error) {
            if (
              !error.message.startsWith("page.goto:") ||
              !/ERR_NETWORK_IO_SUSPENDED|ERR_ABORTED|interrupted by another navigation|Timeout/.test(
                error.message,
              )
            )
              throw error;
            report.navigationRetries.push({ route, message: error.message });
            return inspectWorkspace(ceo, route, locale, expectedRead);
          }
        },
        { matrix: true },
      );
    }
  }
} finally {
  await browser.close();
}
assert.equal(
  report.failures.length,
  0,
  `${report.failures.length} management checks failed; see ${output}`,
);
console.log(
  `PASS management ${report.routes.length}/${routeSegments.length * 2} route renders and ${report.operations.length} workflow/access checks; evidence ${output}`,
);
