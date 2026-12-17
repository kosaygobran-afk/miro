import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { signInAsFixtureAccount } from "./fixtures/recovery-session";

const identity = {
  legal_name: "Fixture Systems Ltd.",
  trade_name: "Fixture Systems",
  entity_kind: "company",
  address: {
    street: "12 Main Street",
    city: "Haifa",
    postal_code: "3300000",
    country: "IL",
  },
  registration_number: "001234567",
  phone: "+972 4 555 0100",
  email: "office@example.test",
  prices_include_vat: true,
  document_language: "he",
};

async function workspace(page: Page, baseURL: string, role = "ceo") {
  await signInAsFixtureAccount(page, baseURL, role);
  const saved = { identity, revision: 7 };
  await page.route("**/api/management/commerce/settings?*", (route) =>
    route.fulfill({ json: { rows: [saved] } }),
  );
  await page.route("**/api/management/commerce/integrations?*", (route) =>
    route.fulfill({
      json: {
        rows: [
          { provider: "payplus", status: "not_configured", mode: "sandbox" },
        ],
        runtime: {
          provider: "mock",
          environment: "sandbox",
          verification: "mock_only",
          configured: true,
          capabilities: {
            hostedCard: "enabled",
            wallets: { applePay: "unverified" },
          },
          checks: [{ key: "production_approved", state: "unverified" }],
          queue: { pending: 1, leased: 0, quarantined: 0 },
        },
      },
    }),
  );
  await page.route("**/api/management/commerce/payment-settings", (route) =>
    route.fulfill({
      json: {
        publication: {
          revision: 2,
          paused: true,
          requested_methods: ["credit_card"],
          max_card_installments: 3,
          updated_at: null,
        },
        effective_methods: [],
        available_methods: ["credit_card", "bit"],
        card_installments: [],
        max_available_card_installments: 3,
        provider: "MIRO test",
        environment: "sandbox",
        blocker: "publication_paused",
        checked_at: "2026-12-15T10:00:00Z",
      },
    }),
  );
  return saved;
}

test("CEO validates edits and saves only changed identity fields with the saved revision", async ({
  page,
  baseURL,
}) => {
  const saved = await workspace(page, baseURL!);
  const writes: unknown[] = [];
  await page.route("**/api/management/commerce/settings", (route) => {
    const body = route.request().postDataJSON();
    writes.push(body);
    saved.identity = { ...saved.identity, ...body.payload.patch };
    saved.revision++;
    return route.fulfill({ json: { ok: true, data: saved } });
  });
  await page.goto("/en/admin/integrations#business-identity");
  await expect(page.locator("#business-identity")).toBeFocused();
  const button = page.getByRole("button", { name: "Save business identity" });
  const company = page.getByLabel("Legal name", { exact: true });
  await expect(company).toHaveValue(identity.legal_name);
  await company.fill("");
  await expect(company).toHaveAttribute("aria-invalid", "true");
  await expect(button).toBeDisabled();
  await company.fill(identity.legal_name);
  const email = page.getByLabel("Email", { exact: true });
  await email.fill("incorrect");
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(button).toBeDisabled();
  await email.fill(identity.email);
  await expect(page.getByText("Unsaved changes")).toHaveCount(0);
  await page.getByLabel("City", { exact: true }).fill("עכו");
  await page.getByLabel("Prices include VAT").selectOption("false");
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  await button.click();
  await expect(page.getByText("Business identity saved.")).toBeVisible();
  await expect(page.getByText("Revision 8")).toBeVisible();
  await expect(button).toBeDisabled();
  expect(writes).toEqual([
    {
      action: "settings_save",
      payload: {
        expected_revision: 7,
        patch: {
          address: { ...identity.address, city: "עכו" },
          prices_include_vat: false,
        },
      },
    },
  ]);
});

test("identity stays usable when diagnostics fail and an uncertain save requires a fresh read", async ({
  page,
  baseURL,
}) => {
  const saved = await workspace(page, baseURL!);
  await page.route("**/api/management/commerce/integrations?*", (route) =>
    route.fulfill({ status: 503, json: { code: "commerce_unavailable" } }),
  );
  let attempts = 0;
  await page.route("**/api/management/commerce/settings", (route) => {
    attempts++;
    saved.revision++;
    return route.abort();
  });
  await page.goto("/en/admin/integrations");
  await expect(page.getByText("Commerce area could not load")).toBeVisible();
  await page.getByLabel("Trade name").fill("New draft");
  const save = page.getByRole("button", { name: "Save business identity" });
  await save.click();
  const warning = page
    .getByRole("alert")
    .filter({ hasText: "Save unconfirmed" });
  await expect(warning).toBeVisible();
  await expect(save).toBeDisabled();
  await warning.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText(/Saved business details changed/)).toBeVisible();
  await expect(save).toBeDisabled();
  await page.getByRole("button", { name: "Discard draft" }).click();
  await expect(page.getByLabel("Trade name")).toHaveValue(identity.trade_name);
  expect(attempts).toBe(1);
});

test("Hebrew admins see localized identity details with no edit controls", async ({
  page,
  baseURL,
}) => {
  await workspace(page, baseURL!, "admin");
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/he/admin/integrations");
  const area = page.locator("[data-integrations]");
  await expect(area.getByText("לצפייה בלבד", { exact: true })).toBeVisible();
  await expect(area.getByText("חברה", { exact: true })).toBeVisible();
  await expect(area.getByText("Haifa", { exact: true })).toBeVisible();
  await expect(area).not.toContainText("postal_code");
  // The only input at this width is the scrollbar in commerce navigation.
  const scroll = area.locator('nav input.sf-headline-slider[type="range"]');
  await expect(scroll).toHaveAccessibleName("אזורי מסחר");
  await expect(area.locator("input,select,textarea")).toHaveCount(1);
  await expect(
    area.getByRole("button", { name: "שמירת זהות עסקית" }),
  ).toHaveCount(0);
  await expect(
    area.getByRole("button", { name: "עריכת אמצעי תשלום לבדיקה" }),
  ).toHaveCount(0);
  await area.getByRole("link", { name: "מצב המערכת" }).click();
  await expect(page.locator("#payment-diagnostics")).toBeInViewport();
  await area.getByText("יכולות הספק", { exact: true }).click();
  await expect(area.getByText("כרטיס אשראי מתארח")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});

for (const [locale, width] of [
  ["en", 1440],
  ["he", 320],
] as const) {
  test(`payment deep link, SVG marks and test checkout controls in ${locale}`, async ({
    page,
    baseURL,
  }) => {
    await workspace(page, baseURL!);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/${locale}/admin/integrations#payments`);
    await expect(page.locator("#payments")).toBeFocused();
    await expect(page.locator("#payments")).toBeInViewport();
    if (width === 320) {
      await expect(page.getByLabel("שם משפטי")).toHaveCSS("font-size", "16px");
    }
    const methods = page.locator("[data-website-payment-settings]");
    const marks = methods.locator('img[src$=".svg"]');
    await expect(marks).toHaveCount(4);
    for (const mark of await marks.all()) {
      await mark.scrollIntoViewIfNeeded();
      await expect(mark).toHaveAttribute("alt", "");
      await expect
        .poll(() => mark.evaluate((el: HTMLImageElement) => el.naturalWidth))
        .toBeGreaterThan(0);
    }
    expect(
      new Set(
        await marks.evaluateAll((images) =>
          images.map((el) => el.getAttribute("src")),
        ),
      ).size,
    ).toBe(4);
    await methods
      .getByRole("button", {
        name: /Edit test methods|עריכת אמצעי תשלום לבדיקה/,
      })
      .click();
    await expect(methods.getByRole("checkbox")).toHaveCount(2);
    await methods.getByRole("checkbox", { name: "bit", exact: true }).check();
    await methods
      .getByRole("button", { name: /Review changes|בדיקת השינויים/ })
      .click();
    await expect(page.getByRole("dialog")).toContainText("bit");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    const audit = await new AxeBuilder({ page })
      .include("[data-integrations]")
      .analyze();
    expect(audit.violations.map(({ id }) => id)).toEqual([]);
  });
}
