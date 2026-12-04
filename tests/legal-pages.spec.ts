import { expect, test } from "@playwright/test";

const policies = [
  "privacy",
  "terms",
  "accessibility",
  "shipping",
  "returns",
  "warranty",
  "payment",
  "support",
] as const;

const locales = [
  { locale: "he", dir: "rtl" },
  { locale: "en", dir: "ltr" },
] as const;

test.describe("legal draft pages", () => {
  for (const { locale, dir } of locales) {
    for (const policy of policies) {
      test(`${locale}/${policy} renders the owner-review draft`, async ({
        page,
      }) => {
        const response = await page.goto(`/${locale}/${policy}`);
        expect(response?.status()).toBe(200);
        await expect(page.locator("html")).toHaveAttribute("lang", locale);
        await expect(page.locator("html")).toHaveAttribute("dir", dir);
        await expect(page.locator("h1")).toContainText(
          locale === "he" ? "טיוטת" : "Draft",
        );
        const notice = page.getByRole("note");
        await expect(notice).toBeVisible();
        await expect(notice).toContainText(
          locale === "he" ? "טיוטה" : "engineering draft",
        );
        const reviewHeading = page.locator("article h2").last();
        await expect(reviewHeading).toContainText(
          locale === "he" ? "עובדות" : "Facts",
        );
      });
    }

    test(`${locale} footer links to every policy`, async ({ page }) => {
      await page.goto(`/${locale}`);
      const footer = page.locator("footer");
      for (const policy of policies) {
        await expect(
          footer.locator(`a[href="/${locale}/${policy}"]`),
        ).toHaveCount(1);
      }
    });
  }
});
