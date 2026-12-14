import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

import legacyImagePaths from "./src/lib/catalog/legacy-product-image-paths.json";

// Next accepts up to 50 remote patterns. Group the saved literal paths by host.
const pathsByHost = new Map<string, string[]>();
for (const { hostname, pathname } of legacyImagePaths) {
  const paths = pathsByHost.get(hostname) ?? [];
  paths.push(pathname);
  pathsByHost.set(hostname, paths);
}

const nextConfig: NextConfig = {
  experimental: {
    agentUpgrade: "security",
    authInterrupts: true,
  },
  // Support the same loopback hosts as the Supabase recovery allowlist.
  allowedDevOrigins: ["127.0.0.1"],
  // Keep development status badges out of storefront previews. Compile/runtime
  // errors remain visible in Next's error overlay and the server terminal.
  devIndicators: false,
  outputFileTracingIncludes: {
    "/api/management/commerce/**": ["./assets/fonts/commerce/**/*"],
    "/api/management/catalog-image-health": ["./public/**/*"],
    "/api/catalog-image-checks": ["./public/**/*"],
    "/api/commerce/jobs": ["./assets/fonts/commerce/**/*"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), fullscreen=(self)",
          },
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
            : []),
          ...(process.env.VERCEL_ENV === "preview"
            ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]
            : []),
        ],
      },
      {
        source:
          "/:locale(he|en)/:page(login|check-email|forgot-password|reset-password)",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {
        source: "/:locale/pay/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {
        source: "/api/:area(management|ceo|account|auth)/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/api/commerce/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
  // Existing external galleries retain their saved image paths.
  images: {
    remotePatterns: [
      ...Array.from(pathsByHost, ([hostname, paths]) => ({
        protocol: "https" as const,
        hostname,
        port: "",
        pathname: paths.length === 1 ? paths[0] : `@(${paths.join("|")})`,
      })),
      {
        protocol: "https",
        hostname: process.env.NEXT_PUBLIC_SUPABASE_URL
          ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
          : "ffzemicpwwxmxptuwevo.supabase.co",
      },
    ],
  },
  async redirects() {
    return [
      {
        source: "/:locale/store",
        destination: "/:locale",
        permanent: true,
      },
      {
        source: "/:locale/products",
        destination: "/:locale",
        permanent: true,
      },
      {
        source: "/:locale/products/:path*",
        destination: "/:locale/store/:path*",
        permanent: true,
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
