import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testMatch: [
    "password-recovery.spec.ts",
    "auth.spec.ts",
    "account-actions.spec.ts",
    "management-origin.spec.ts",
    "management-alerts.spec.ts",
    "management-workspaces.spec.ts",
    "management-integrations.spec.ts",
    "management-expenses.spec.ts",
    "product-seo.spec.ts",
    "legal-pages.spec.ts",
  ],
  timeout: 30_000,
  // Concurrent first renders can corrupt Next 16.4.6's dev prerender manifest.
  workers: 1,
  use: { baseURL: "http://127.0.0.1:3100", ...devices["Desktop Chrome"] },
  webServer: [
    {
      command: "node tests/fixtures/recovery-server.mjs",
      url: "http://127.0.0.1:54331/health",
      reuseExistingServer: false,
    },
    {
      // The disposable Auth fixture uses HTTP on loopback. Production CSP
      // requires HTTPS for the browser's Supabase origin.
      command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
      url: "http://127.0.0.1:3100",
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54331",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-public-key",
        SUPABASE_SECRET_KEY: "sb_secret_recovery_fixture",
        NEXT_PUBLIC_SITE_URL: "",
        NEXT_PUBLIC_APP_URL: "",
        VERCEL_PROJECT_PRODUCTION_URL: "miro.example",
        VERCEL_ENV: "preview",
      },
    },
  ],
});
