import { expect, test } from "@playwright/test";

function enquiryPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: "Playwright Tester",
    email: "playwright.tester@example.com",
    phone: "",
    message: "I would like a quote for a security camera installation.",
    locale: "en",
    source: "contact_page",
    ...overrides,
  };
}

// The disposable integration fixture emulates Vercel. Ordinary local servers
// use one shared bucket, regardless of forwarded headers.
function uniqueIp() {
  const part = () => Math.floor(Math.random() * 256);
  return `198.${part()}.${part()}.${part()}`;
}

test.describe("enquiry flow", () => {
  test("/en/contact renders the enquiry form", async ({ page }) => {
    const response = await page.goto("/en/contact");

    expect(response?.status()).toBe(200);

    const form = page.locator("form.miro-contact-form");
    await expect(form).toBeVisible();
    await expect(form.locator('input[name="name"]')).toBeVisible();
    await expect(form.locator('input[name="email"]')).toBeVisible();
    await expect(form.locator('input[name="phone"]')).toBeVisible();
    await expect(form.locator('textarea[name="message"]')).toBeVisible();
    await expect(
      form.getByRole("button", { name: "Send enquiry" }),
    ).toBeVisible();
    // The honeypot is kept bot-plausible (off-screen 1px clip, not
    // display:none), so assert invisibility to humans/AT instead:
    const honeypot = form.locator('input[name="company"]');
    await expect(honeypot).toHaveAttribute("tabindex", "-1");
    await expect(honeypot.locator("..").locator("..")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  test("invalid input is flagged client-side before submission", async ({
    page,
  }) => {
    await page.goto("/en/contact");

    const form = page.locator("form.miro-contact-form");
    await form.locator('input[name="name"]').fill("Playwright Tester");
    await form.locator('input[name="email"]').fill("not-an-email");
    await form.locator('textarea[name="message"]').fill("Hello MIRO.");
    await form.getByRole("button", { name: "Send enquiry" }).click();

    await expect(form.locator("#contact-error-summary")).toContainText(
      "Some details are missing or invalid",
    );
    await expect(form.locator("#contact-error-email")).toContainText(
      "valid email",
    );
    await expect(form.locator('input[name="email"]')).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(form.locator("#contact-error-summary")).toBeFocused();
    await expect(form.locator("#contact-success")).toHaveCount(0);
  });

  test("Hebrew product enquiries keep the mixed-direction item and selected variant", async ({
    page,
  }) => {
    const product = "1d1239c3-2366-4a3a-926d-b0a88ad3b508";
    const variant = "61d142a5-c20c-4879-83eb-87dad650ca01";
    const item = "מצלמת MIRO (CA-22) <b>demo</b>";
    const query = new URLSearchParams({ product, variant, item });
    await page.route("**/api/enquiries", (route) =>
      route.fulfill({ json: { ok: true, requestId: crypto.randomUUID() } }),
    );
    await page.goto(`/he/contact?${query}`);

    const form = page.getByRole("form", { name: "שלחו לנו הודעה" });
    const context = form.locator(".experience-contact-context bdi");
    await expect(context).toHaveText(item);
    await expect(context.locator("b")).toHaveCount(0);

    await form.getByLabel("שם מלא").fill("בודק התצוגה");
    await form.getByLabel("דוא״ל").fill("contact-test@example.com");
    const message = form.getByLabel("הודעה");
    await message.fill("אשמח לפרטים נוספים על המוצר.");
    await expect(message).toHaveAttribute(
      "aria-describedby",
      "contact-message-hint",
    );
    const [submission] = await Promise.all([
      page.waitForRequest(
        (request) =>
          request.method() === "POST" &&
          request.url().endsWith("/api/enquiries"),
      ),
      form.getByRole("button", { name: "שליחת הפנייה" }).click(),
    ]);
    expect(submission.postDataJSON().elapsedMs).toBeGreaterThanOrEqual(2000);
    expect(submission.postDataJSON()).toMatchObject({
      locale: "he",
      source: "product_page",
      productId: product,
      variantId: variant,
    });
    await expect(form.getByRole("status")).toBeFocused();
    await expect(message).toHaveValue("");
  });

  test("invalid submission returns the 400 error envelope", async ({
    request,
    baseURL,
  }) => {
    const response = await request.post("/api/enquiries", {
      headers: { origin: baseURL!, "x-vercel-forwarded-for": uniqueIp() },
      data: enquiryPayload({ name: "", email: "not-an-email", message: "" }),
    });

    expect(response.status()).toBe(400);
    const body = await response.json();
    expect(body.ok).toBe(false);
    expect(body.code).toBe("invalid_input");
    expect(typeof body.message).toBe("string");
    expect(body.issues).toEqual(
      expect.arrayContaining(["name", "email", "message"]),
    );
  });

  test("honeypot submission returns a fake success", async ({
    request,
    baseURL,
  }) => {
    const response = await request.post("/api/enquiries", {
      headers: { origin: baseURL!, "x-vercel-forwarded-for": uniqueIp() },
      data: enquiryPayload({ company: "Spam Bot Industries" }),
    });

    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  test("cross-origin submission is rejected with 403", async ({ request }) => {
    const response = await request.post("/api/enquiries", {
      headers: { origin: "https://example.com" },
      data: enquiryPayload(),
    });

    expect(response.status()).toBe(403);
    const body = await response.json();
    expect(body.ok).toBe(false);
    expect(body.code).toBe("unavailable");
  });

  test("the sixth submission in a minute is rate limited", async ({
    request,
    baseURL,
  }) => {
    const hostname = new URL(baseURL!).hostname;
    test.skip(
      hostname !== "localhost" && hostname !== "127.0.0.1",
      "Hosted proxies control client IP; run this stress check on loopback",
    );
    const ip = uniqueIp();
    // Invalid bodies fail validation after the rate check, so the first five
    // requests exercise the bucket without writing service_requests rows.
    const data = enquiryPayload({ email: "not-an-email" });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await request.post("/api/enquiries", {
        headers: { origin: baseURL!, "x-vercel-forwarded-for": ip },
        data,
      });
      expect(response.status()).toBe(400);
    }

    const limited = await request.post("/api/enquiries", {
      headers: { origin: baseURL!, "x-vercel-forwarded-for": ip },
      data,
    });

    expect(limited.status()).toBe(429);
    expect(limited.headers()["retry-after"]).toBe("60");
    const body = await limited.json();
    expect(body.ok).toBe(false);
    expect(body.code).toBe("rate_limited");
    expect(typeof body.message).toBe("string");
  });
});

test("unconfirmed contact submissions keep the draft until a reference returns", async ({
  page,
}) => {
  let attempts = 0;
  await page.route("**/api/enquiries", (route) =>
    route.fulfill({
      json:
        ++attempts === 1
          ? { ok: true }
          : { ok: true, requestId: crypto.randomUUID() },
    }),
  );
  await page.goto("/en/contact");
  const form = page.locator("form.miro-contact-form");
  await form.locator('[name="name"]').fill("Test visitor");
  await form.locator('[name="email"]').fill("contact@example.test");
  const message = form.locator("textarea");
  await message.fill("Please contact me");
  const submit = form.getByRole("button", { name: "Send enquiry" });
  await submit.click();
  await expect(form.getByRole("alert")).toBeFocused();
  await expect(message).toHaveValue("Please contact me");
  await expect(form.locator("#contact-success")).toHaveCount(0);
  await submit.click();
  await expect(form.locator("#contact-success")).toBeFocused();
  await expect(message).toHaveValue("");
  expect(attempts).toBe(2);
});

if (process.env.ENQUIRY_REVIEW === "1") {
  test("a fast autofill submission returns a recorded reference", async ({
    page,
    baseURL,
  }) => {
    expect(baseURL).toBe(process.env.COMMERCE_NEXT_URL);
    expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
    await page.goto("/en/contact");
    const form = page.locator("form.miro-contact-form");
    await form.locator('[name="name"]').fill("Test visitor");
    await form.locator('[name="email"]').fill("saved-contact@example.test");
    await form.locator("textarea").fill("Request a camera quote");
    const response = page.waitForResponse("**/api/enquiries");
    await form.getByRole("button", { name: "Send enquiry" }).click();
    expect((await (await response).json()).requestId).toMatch(
      /^[a-f0-9-]{36}$/,
    );
    await expect(form.locator("#contact-success")).toBeFocused();
    await expect(form.locator("textarea")).toHaveValue("");
  });
}
