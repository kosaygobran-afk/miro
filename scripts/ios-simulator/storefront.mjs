import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { waitForSafari, withSafari } from "./webdriver.mjs";

const findVisible = `
  const node = Array.from(document.querySelectorAll(arguments[0])).find(node =>
    node.getClientRects().length && getComputedStyle(node).visibility === "visible"
  );
`;
const visibleElement = `${findVisible} return Boolean(node);`;
// Safari's WebDriver element click can apply an incorrect iOS viewport offset.
// Use DOM activation here and use the separate native smoke test for touch.
const activateElement = `${findVisible}
  if (!node) return false;
  node.click();
  return true;
`;
const enterSearch = `${findVisible}
  if (!node) return false;
  node.focus({ preventScroll: true });
  // Set the browser value before dispatching React's controlled input event.
  const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  set.call(node, arguments[1]);
  node.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
`;
const fixture = {
  en: {
    product: "Fixture camera",
    category: "Fixture cameras",
    direction: "ltr",
    results: "Product search results",
    query: "SIM-CAM",
  },
  he: {
    product: "מצלמת בדיקה",
    category: "מצלמות בדיקה",
    direction: "rtl",
    results: "תוצאות חיפוש מוצרים",
    query: "מצלמת בדיקה",
  },
};

async function checkLocale(browser, origin, evidence, locale, result) {
  const expected = fixture[locale];
  const home = `/${locale}`;
  const category = `${home}/store/cameras`;
  const subcategory = `${category}?subcategory=outdoor`;
  const product = `${category}/fixture-camera`;
  const { query } = expected;
  const categoryTile = `#store-top-categories a[href="${category}"]`;
  const mobileMenu = 'button[aria-controls="mobile-navigation"]';
  const search = 'form[role="search"] input[type="search"]';
  const themeButton = "button[data-theme-cycle]";
  const element = (selector) =>
    waitForSafari(selector, () => browser.evaluate(visibleElement, selector));
  const click = (selector) =>
    waitForSafari(selector, () => browser.evaluate(activateElement, selector));
  const expectPage = async (route, heading) => {
    const page = await waitForSafari(
      route,
      async () => {
        const current = await browser.readPage();
        return (
          current.url === origin + route &&
          current.ready === "complete" &&
          current.headings.some((text) =>
            heading ? text.trim() === heading : text.trim(),
          ) &&
          current
        );
      },
      45_000,
    );
    assert.equal(page.language, locale);
    assert.equal(page.direction, expected.direction);
    assert.ok(
      page.viewport.width > 0 &&
        page.viewport.scrollWidth <= page.viewport.width + 1,
      `Horizontal overflow on ${route}: ${page.viewport.scrollWidth}px in a ${page.viewport.width}px viewport`,
    );
    return page;
  };
  const capture = async (name) =>
    writeFile(
      join(evidence, `${locale}-${name}.png`),
      Buffer.from(await browser.screenshot(), "base64"),
    );

  await browser.navigate(origin + home);
  result.home = await expectPage(home);
  assert.equal(
    await browser.evaluate(
      "return document.querySelector(arguments[0])?.innerText.trim()",
      categoryTile,
    ),
    expected.category,
    "Start the synthetic storefront with npm run simulator -- serve.",
  );
  await capture("home");

  const readTheme = () =>
    browser.evaluate("return document.documentElement.dataset.theme");
  const initialTheme = await readTheme();
  result.themes = [];
  let currentTheme = initialTheme;
  for (let step = 0; step < 3; step += 1) {
    await click(themeButton);
    const previous = currentTheme;
    currentTheme = await waitForSafari("theme change", async () => {
      const next = await readTheme();
      return next !== previous && next;
    });
    result.themes.push(currentTheme);
  }
  assert.deepEqual([...result.themes].sort(), ["dark", "light", "medium"]);
  assert.equal(currentTheme, initialTheme);

  if (await browser.evaluate(visibleElement, mobileMenu)) {
    await click(mobileMenu);
    await element("#mobile-navigation nav a[href]");
    result.navigation = "mobile menu";
  } else {
    await element("header nav a[href]");
    result.navigation = "desktop navigation";
  }
  await waitForSafari("search field", () =>
    browser.evaluate(enterSearch, search, query),
  );
  const searchLink = `[aria-label="${expected.results}"] a[href="${product}"]`;
  const searchText = await waitForSafari(
    "localized fixture search result",
    async () => {
      const text = await browser.evaluate(
        "return document.querySelector(arguments[0])?.innerText",
        searchLink,
      );
      return text?.includes(expected.product) && text;
    },
  );
  const searchRequest = await browser.evaluate(
    `
    return performance.getEntriesByType("resource").map(entry => new URL(entry.name)).find(url =>
      url.pathname === "/api/catalog/product-search" &&
      url.searchParams.get("locale") === arguments[0] && url.searchParams.get("q") === arguments[1]
    )?.href || null;
  `,
    locale,
    query,
  );
  assert.ok(searchRequest, "Safari did not record the fixture search request.");
  result.search = { query, searchRequest, searchText };
  await capture("search");
  await click(searchLink);
  await expectPage(product, expected.product);
  result.product = await waitForSafari(
    "loaded fixture product image",
    async () => {
      const page = await browser.readPage();
      return (
        page.images.some(
          (img) =>
            img.path === "/images/catalog/dome-01.svg" &&
            img.alt === expected.product &&
            img.naturalWidth > 0,
        ) && page
      );
    },
  );
  await capture("product");

  await click(`nav.sf-breadcrumb a[href="${category}"]`);
  result.category = await expectPage(category, expected.category);
  await click(`nav.sf-subcategories a[href="${subcategory}"]`);
  result.subcategory = await expectPage(subcategory, expected.category);
  await element(
    `nav.sf-subcategories a[href="${subcategory}"][aria-current="page"]`,
  );
  await element(`main a[href="${product}"]`);
  await capture("subcategory");
}

export function verifyStorefront(udid, origin, evidence) {
  return withSafari(udid, async (browser) => {
    const report = { capabilities: browser.capabilities, locales: {} };
    try {
      for (const locale of ["en", "he"]) {
        const result = {};
        report.locales[locale] = result;
        try {
          await checkLocale(browser, origin, evidence, locale, result);
          console.log(
            `${locale}: home, theme, navigation, search, product and category passed.`,
          );
        } catch (error) {
          report.error = `${locale}: ${error.message}`;
          try {
            await writeFile(
              join(evidence, "failure.png"),
              Buffer.from(await browser.screenshot(), "base64"),
            );
          } catch {
            // The driver itself may be unavailable after a failure.
          }
          throw new Error(report.error, { cause: error });
        }
      }
    } finally {
      await writeFile(
        join(evidence, "results.json"),
        JSON.stringify(report, null, 2),
      );
    }
  });
}
