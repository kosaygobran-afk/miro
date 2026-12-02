export async function selectPublicTheme(page, theme) {
  const button = page.locator(".premium-header [data-theme-cycle]");
  for (let clicks = 0; clicks < 2; clicks += 1) {
    const current = await button.getAttribute("data-theme-cycle");
    if (current === theme) return;
    await button.click();
    await page.waitForFunction(
      (previous) =>
        document.querySelector(".premium-header [data-theme-cycle]")?.dataset
          .themeCycle !== previous,
      current,
    );
  }
}
