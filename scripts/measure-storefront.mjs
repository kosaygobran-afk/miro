import assert from "node:assert/strict";
import { chromium, devices } from "@playwright/test";

const origin = new URL(process.argv[2] || "http://127.0.0.1:3210");
assert.ok(
  origin.protocol === "http:" &&
    origin.hostname === "127.0.0.1" &&
    origin.href === origin.origin + "/",
  "Start the synthetic simulator fixture on HTTP loopback first.",
);
const productPath = "/store/cameras/fixture-camera";
const marker = await fetch(new URL("/en" + productPath, origin), {
  redirect: "error",
});
assert.equal(marker.status, 200);
assert.match(await marker.text(), /Fixture camera/);

function observePerformance() {
  const sample = { lcpMs: null, cls: 0, longestInteractionMs: null };
  const supported = PerformanceObserver.supportedEntryTypes;
  if (supported.includes("largest-contentful-paint")) {
    new PerformanceObserver((list) => {
      sample.lcpMs = list.getEntries().at(-1)?.startTime ?? sample.lcpMs;
    }).observe({ type: "largest-contentful-paint", buffered: true });
  }
  if (supported.includes("layout-shift")) {
    let first = 0;
    let last = 0;
    let score = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        if (entry.startTime - last > 1_000 || entry.startTime - first > 5_000) {
          first = entry.startTime;
          score = 0;
        }
        last = entry.startTime;
        score += entry.value;
        sample.cls = Math.max(sample.cls, score);
      }
    }).observe({ type: "layout-shift", buffered: true });
  }
  if (supported.includes("event")) {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (
          entry.interactionId &&
          entry.duration > (sample.longestInteractionMs ?? 0)
        )
          sample.longestInteractionMs = entry.duration;
      }
    }).observe({ type: "event", buffered: true, durationThreshold: 16 });
  }
  window.storefrontPerf = sample;
}

async function measure(page, path, cache) {
  const response =
    cache === "cold"
      ? await page.goto(path, { waitUntil: "load" })
      : await page.reload({ waitUntil: "load" });
  assert.equal(response?.status(), 200, path);
  await page
    .locator('html[data-motion-ready="true"]')
    .waitFor({ state: "attached" });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
  });
  const add = page.locator(".sf-detail-purchase .sf-add-cart-button");
  if (
    path.endsWith(productPath) &&
    (await add.isVisible()) &&
    (await add.isEnabled())
  ) {
    await add.click();
  }
  return page.evaluate(() => {
    const round = (number) => Number(number.toFixed(2));
    const [nav] = performance.getEntriesByType("navigation");
    const resources = performance.getEntriesByType("resource");
    const scripts = resources.filter(({ name }) =>
      new URL(name).pathname.endsWith(".js"),
    );
    const images = resources.filter(
      ({ initiatorType }) => initiatorType === "img",
    );
    const sum = (entries, key) =>
      entries.reduce((result, entry) => result + entry[key], 0);
    return {
      destination: location.pathname,
      ttfbMs: round(nav.responseStart),
      loadMs: round(nav.loadEventEnd),
      ...window.storefrontPerf,
      requests: resources.length + 1,
      scriptBytes: sum(scripts, "decodedBodySize"),
      transferredScriptBytes: sum(scripts, "transferSize"),
      imagesLoaded: images.length,
      transferredImageBytes: sum(images, "transferSize"),
    };
  });
}

const browser = await chromium.launch();
try {
  const viewport = devices["iPhone 15"];
  const options = { ...viewport, baseURL: origin.origin };
  const setup = await browser.newContext(options);
  const setupPage = await setup.newPage();
  await setupPage.goto("/en" + productPath);
  await setupPage.locator(".sf-detail-purchase .sf-add-cart-button").click();
  await setupPage
    .locator(".premium-cart-link .premium-cart-count")
    .waitFor({ state: "attached" });
  const storageState = await setup.storageState();
  await setup.close();

  const results = [];
  for (const locale of ["en", "he"]) {
    for (const route of [
      "",
      "/store/cameras",
      productPath,
      "/cart",
      "/checkout",
      "/account",
      "/admin",
      "/admin/pos",
    ]) {
      const path = `/${locale}${route}`;
      const context = await browser.newContext({ ...options, storageState });
      await context.addInitScript(observePerformance);
      try {
        const page = await context.newPage();
        const cold = await measure(page, path, "cold");
        const warm = await measure(page, path, "warm");
        results.push({ path, cold, warm });
      } finally {
        await context.close();
      }
    }
  }
  console.log(
    JSON.stringify(
      { browser: browser.version(), viewport: viewport.viewport, results },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
