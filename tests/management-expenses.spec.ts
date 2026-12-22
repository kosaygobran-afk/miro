import { expect, test } from "@playwright/test";
import { signInAsFixtureAccount } from "./fixtures/recovery-session";

const expense = {
  id: "10000000-0000-4000-8000-000000000001",
  supplier_id: "10000000-0000-4000-8000-000000000002",
  supplier_snapshot: { name: "Fixture supplier" },
  source_document_reference: "Test-reference",
  category: "office",
  expense_date: "2026-12-18",
  revision: 1,
  gross_agorot: 11800,
  items: [
    {
      description: "Paper",
      quantity: 2,
      net_agorot: 8000,
      vat_agorot: 1440,
      gross_agorot: 9440,
    },
    {
      description: "Ink",
      quantity: 1,
      net_agorot: 2000,
      vat_agorot: 360,
      gross_agorot: 2360,
    },
  ],
};

test("expense edits preserve every line and supplier, and uploaded evidence stays available after submission", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "ceo");
  const writes: unknown[] = [];
  const reads: string[] = [];
  const row = { ...expense, state: "draft" };
  await page.route("**/api/management/commerce/expenses?*", (route) => {
    reads.push(route.request().url());
    return route.fulfill({ json: { rows: [row], total_count: 1 } });
  });
  await page.route("**/api/management/commerce/expenses", (route) => {
    const body = route.request().postDataJSON();
    writes.push(body);
    row.revision++;
    if (body.action === "expense_submit") row.state = "submitted";
    return route.fulfill({
      json: {
        ok: true,
        data: {
          id: row.id,
          state: row.state,
          revision: row.revision,
          gross_agorot: row.gross_agorot,
        },
      },
    });
  });
  await page.route(
    "**/api/management/commerce/expenses/*/attachments",
    (route) =>
      route.fulfill({
        json: {
          id: "10000000-0000-4000-8000-000000000003",
          expense_id: row.id,
          original_name: "test.pdf",
        },
      }),
  );
  await page.goto("/en/admin/expenses");
  const record = page.getByRole("row").filter({ hasText: "Test-reference" });
  await expect(record).toContainText("Fixture supplier");
  const status = page.getByLabel("Status", { exact: true });
  await status.selectOption({ label: "Voided" });
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect.poll(() => reads.at(-1)).toContain("status=void");
  await status.selectOption("draft");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await record.getByRole("button", { name: "Select" }).click();
  await page.getByLabel("Item description").nth(1).fill("Printer ink");
  const submit = page.getByRole("button", { name: "Submit for approval" });
  await expect(submit).toBeDisabled();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(submit).toBeEnabled();
  expect(writes[0]).toMatchObject({
    action: "expense_save",
    payload: {
      id: row.id,
      expected_revision: 1,
      supplier: { id: row.supplier_id },
      items: [
        expense.items[0],
        { ...expense.items[1], description: "Printer ink" },
      ],
    },
  });
  expect(reads.at(-1)).toContain("status=draft");
  await page.getByLabel("Choose file").setInputFiles({
    name: "test.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7"),
  });
  await expect(page.getByText("test.pdf")).toBeVisible();
  await submit.click();
  await expect(page.getByText("Expense submitted for approval.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Secure download" }),
  ).toBeEnabled();
  expect(writes[1]).toEqual({
    action: "expense_submit",
    payload: { expense_id: row.id, expected_revision: 2 },
  });
});

test("partial payments use the confirmed balance and close when switching expenses", async ({
  page,
  baseURL,
}) => {
  await signInAsFixtureAccount(page, baseURL!, "ceo");
  const row = { ...expense, state: "approved", paid_agorot: 0 };
  const other = {
    ...row,
    id: "10000000-0000-4000-8000-000000000004",
    source_document_reference: "Other",
  };
  await page.route("**/api/management/commerce/expenses?*", (route) =>
    route.fulfill({ json: { rows: [row, other] } }),
  );
  const writes: unknown[] = [];
  await page.route("**/api/management/commerce/expenses", (route) => {
    writes.push(route.request().postDataJSON());
    row.state = "partially_paid";
    row.paid_agorot = 4800;
    row.revision++;
    return route.fulfill({ json: { ok: true, data: row } });
  });
  await page.goto("/en/admin/expenses");
  const select = page.getByRole("button", { name: "Select", exact: true });
  await select.first().click();
  const pay = page.getByRole("button", { name: "Record payment" });
  const amount = page.getByLabel("Payment amount (ILS)");
  await pay.click();
  await amount.fill("48");
  await page.getByRole("button", { name: "Confirm recorded payment" }).click();
  await expect(amount).toHaveCount(0);
  await pay.click();
  await expect(amount).toHaveValue("70.00");
  await select.last().click();
  await expect(amount).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({
    action: "expense_pay",
    payload: { expense_id: row.id, amount_agorot: 4800 },
  });
});

for (const section of ["documents", "payments"] as const) {
  test(`${section} page controls request older records and clear prior selections`, async ({
    page,
    baseURL,
  }) => {
    await signInAsFixtureAccount(page, baseURL!, "ceo");
    for (const name of ["settings", "intents", "report"])
      await page.route(`**/api/management/commerce/${name}?*`, (route) =>
        route.fulfill({ json: { rows: [], summary: {} } }),
      );
    await page.route("**/api/management/sales?*", (route) =>
      route.fulfill({ json: { orders: [] } }),
    );
    const requests: URLSearchParams[] = [];
    await page.route(`**/api/management/commerce/${section}?*`, (route) => {
      const params = new URL(route.request().url()).searchParams;
      requests.push(params);
      const number = Number(params.get("page") ?? 1);
      const id =
        number === 1
          ? "10000000-0000-4000-8000-000000000001"
          : "20000000-0000-4000-8000-000000000002";
      return route.fulfill({
        json: {
          rows: [
            {
              id,
              number: null,
              document_type: "receipt",
              state: section === "payments" ? "captured" : "draft",
              currency: "ILS",
              amount_agorot: 200,
              created_at: "2026-12-16T00:00:00Z",
            },
          ],
          total_count: 101,
        },
      });
    });
    if (section === "payments") {
      await page.goto("/en/admin/commerce-reports");
      await page.getByLabel("From", { exact: true }).fill("2026-12-01");
      await expect(
        page.getByRole("button", { name: "Download CSV", exact: true }),
      ).toBeDisabled();
      await page.getByRole("button", { name: "Refresh report" }).click();
      await expect(
        page.getByRole("button", { name: "Download CSV", exact: true }),
      ).toBeEnabled();
      await page.getByRole("tab", { name: "Payments & refunds" }).click();
    } else await page.goto("/en/admin/documents");
    await page
      .getByRole("row")
      .filter({ hasText: "10000000" })
      .getByRole("button", { name: "Select" })
      .click();
    const details = page.getByRole("heading", {
      name:
        section === "payments"
          ? "Refunds for selected payment"
          : "Document details (snapshot)",
    });
    await expect(details).toBeVisible();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(
      page.getByRole("row").filter({ hasText: "20000000" }),
    ).toBeVisible();
    await expect(details).toHaveCount(0);
    expect(requests.at(-1)?.get("page")).toBe("2");
    if (section === "payments")
      expect(requests.at(-1)?.get("from")).toBe("2026-12-01");
    await page.getByLabel("Rows per page").selectOption("25");
    await expect(
      page.getByRole("row").filter({ hasText: "10000000" }),
    ).toBeVisible();
    expect(requests.at(-1)?.get("page")).toBe("1");
    expect(requests.at(-1)?.get("limit")).toBe("25");
  });
}
