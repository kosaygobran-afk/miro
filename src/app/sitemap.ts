import type { MetadataRoute } from "next";
import { getProductStorefrontPath } from "@/lib/catalog/routes";
import { locales } from "@/lib/i18n";
import { localizedUrl } from "@/lib/seo";
import { getStoreCatalog } from "@/lib/store-data";

// Read the current public catalog after CEO edits, without request cookies.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const catalog = await getStoreCatalog("he", null, true);
  const publicPaths = [
    "",
    "services",
    "home",
    "services/home",
    "services/business",
    "services/security-cameras",
    "services/alarm-systems",
    "services/intercom-access",
    "services/network-wifi",
    "about",
    "contact",
    ...catalog.categories.map((category) => `store/${category.key}`),
    ...catalog.products.map((product) =>
      getProductStorefrontPath(product.category, product.slug),
    ),
  ];

  return locales.flatMap((locale) =>
    publicPaths.map((path) => ({
      url: localizedUrl(locale, path),
      changeFrequency: path === "" ? ("daily" as const) : ("monthly" as const),
      priority: path === "" ? 1 : path === "home" ? 0.6 : 0.8,
    })),
  );
}
