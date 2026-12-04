import { expect, test } from "@playwright/test";
import { signInAsFixtureAccount } from "./fixtures/recovery-session";

for (const { locale, name, account, shownPrice } of [
  { locale: "en", name: "Fixture camera", account: "worker", shownPrice: "72" },
  { locale: "he", name: "מצלמת בדיקה", account: "guest", shownPrice: "100" },
]) {
  test(`${locale} product metadata uses the canonical alias and public price for ${account}`, async ({
    page,
    baseURL,
  }) => {
    if (account !== "guest")
      await signInAsFixtureAccount(page, baseURL!, account);
    const path = "/store/cameras/fixture-camera";
    const canonical = `https://miro.example/${locale}${path}`;
    const response = await page.goto(
      `/${locale}/store/security-cameras/fixture-camera`,
    );
    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    await expect(
      page.locator(".sf-price-display__amount strong"),
    ).toContainText(shownPrice);
    const schema = await page
      .locator('script[type="application/ld+json"]')
      .textContent();
    const productMetadata = JSON.parse(schema!);
    expect(productMetadata.offers.price).toBe("100");
    expect(response?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      canonical,
    );
    for (const language of ["en", "he"]) {
      await expect(
        page.locator(`link[hreflang="${language}"]`),
      ).toHaveAttribute("href", `https://miro.example/${language}${path}`);
    }
    expect(productMetadata).toMatchObject({
      "@type": "Product",
      url: canonical,
      offers: {
        url: canonical,
        priceCurrency: "ILS",
        availability: "https://schema.org/InStock",
      },
    });
  });
}

test("sitemap includes the localized storefront and the canonical product paths", async ({
  request,
}) => {
  const response = await request.get("/sitemap.xml");
  expect(response.ok()).toBe(true);
  const xml = await response.text();
  for (const language of ["en", "he"]) {
    expect(xml).toContain(`<loc>https://miro.example/${language}</loc>`);
    expect(xml).toContain(
      `<loc>https://miro.example/${language}/store/cameras/fixture-camera</loc>`,
    );
  }
  expect(xml).not.toContain("/store/security-cameras/");
  expect(xml).not.toMatch(/\/(?:admin|worker|account|checkout)\b/);
});
