import type { Metadata } from "next";
import { getMessages, isLocale, locales, type Locale } from "@/lib/i18n";

const devFallbackSiteUrl = "http://localhost:3000";

function resolveSiteUrl() {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined);

  const isProduction = process.env.NODE_ENV === "production";
  const isPreviewDeploy = process.env.VERCEL_ENV === "preview";

  if (!raw) {
    // Production canonicals must never silently fall back to localhost.
    // Preview deployments stay noindex (see devPreviewRobots) and may use the
    // local fallback; development uses it too.
    if (isProduction && !isPreviewDeploy) {
      throw new Error(
        "Production build requires NEXT_PUBLIC_SITE_URL (or NEXT_PUBLIC_APP_URL / VERCEL_PROJECT_PRODUCTION_URL); refusing a localhost canonical.",
      );
    }
    return devFallbackSiteUrl;
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    if (isProduction && !isPreviewDeploy) {
      throw new Error(`Invalid production site URL: ${raw}`);
    }
    return devFallbackSiteUrl;
  }

  const isLocalhost = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (
    isProduction &&
    !isPreviewDeploy &&
    url.protocol !== "https:" &&
    !isLocalhost
  ) {
    throw new Error(`Production site URL must be HTTPS, got: ${url.origin}`);
  }

  return url.origin;
}

export function getSiteUrl() {
  return resolveSiteUrl();
}

export function localizedUrl(locale: Locale, path = "") {
  const normalized = path === "/" ? "" : path.replace(/^\/+/, "");
  return `${getSiteUrl()}/${locale}${normalized ? `/${normalized}` : ""}`;
}

export function localizedAlternates(path = "") {
  return {
    canonical: localizedUrl("he", path),
    languages: {
      he: localizedUrl("he", path),
      en: localizedUrl("en", path),
      "x-default": localizedUrl("he", path),
    },
  };
}

export async function pageMetadata({
  locale,
  path = "",
  title,
  description,
  noIndex = false,
}: {
  locale: string;
  path?: string;
  title: string;
  description?: string;
  noIndex?: boolean;
}): Promise<Metadata> {
  const safeLocale = isLocale(locale) ? locale : "he";
  const messages = getMessages(safeLocale);
  const metaDescription = description || messages.site.description;

  return {
    title,
    description: metaDescription,
    metadataBase: new URL(getSiteUrl()),
    alternates: {
      canonical: localizedUrl(safeLocale, path),
      languages: Object.fromEntries(
        locales.map((item) => [item, localizedUrl(item, path)]),
      ),
    },
    robots: noIndex ? { index: false, follow: false } : undefined,
    openGraph: {
      title,
      description: metaDescription,
      url: localizedUrl(safeLocale, path),
      siteName: messages.site.name,
      locale: safeLocale === "he" ? "he_IL" : "en_US",
      type: "website",
    },
  };
}

export function devPreviewRobots(): Metadata["robots"] {
  return { index: false, follow: false };
}
