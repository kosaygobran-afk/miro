import type { Metadata } from "next";
import { getMessages, isLocale, locales, type Locale } from "@/lib/i18n";

const devFallbackSiteUrl = "http://localhost:3000";

function resolveSiteUrl() {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined) ||
    (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : undefined);

  const hostedProduction = process.env.VERCEL_ENV === "production";
  const requireProductionOrigin =
    hostedProduction ||
    (process.env.NODE_ENV === "production" &&
      process.env.VERCEL_ENV !== "preview");

  if (!raw) {
    if (requireProductionOrigin) {
      throw new Error(
        "Production build requires NEXT_PUBLIC_SITE_URL (or NEXT_PUBLIC_APP_URL / VERCEL_PROJECT_PRODUCTION_URL); refusing a localhost canonical.",
      );
    }
    return devFallbackSiteUrl;
  }

  try {
    const url = new URL(raw);
    const local =
      url.hostname === "localhost" ||
      url.hostname.endsWith(".localhost") ||
      url.hostname === "[::1]" ||
      /^127(?:\.\d{1,3}){3}$/.test(url.hostname);
    const allowHttp = !requireProductionOrigin || local;
    if (
      (url.protocol === "https:" || (allowHttp && url.protocol === "http:")) &&
      !url.username &&
      !url.password &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash &&
      !(hostedProduction && local)
    ) {
      return url.origin;
    }
  } catch {
    // Configuration errors use a fixed message without printing the URL.
  }

  if (requireProductionOrigin) {
    throw new Error("The production site URL must be a valid HTTPS origin.");
  }
  return devFallbackSiteUrl;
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
