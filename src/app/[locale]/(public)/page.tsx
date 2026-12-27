import { BrandArtwork } from "@/components/brand/brand-artwork";
import Link from "@/components/motion/motion-link";
import { CompanyRail } from "@/features/store-design/company-rail";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  ChevronDown,
  CircuitBoard,
  ClipboardCheck,
  Grid2X2Plus,
  ScanLine,
  Signpost,
  Waypoints,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ProductsClient } from "@/components/products/ProductsClient";
import { CatalogUnavailable } from "@/components/products/catalog-unavailable";
import { ProductSubNav } from "@/components/products/ProductSubNav";
import { StoreTopCategoryNav } from "@/components/products/store-top-category-nav";
import { ProductMovingRail } from "@/features/catalog/product-moving-rail";
import { SecurityComposition } from "@/components/products/ProductVisual";
import { isLocale, withLocale } from "@/lib/i18n";
import { storeCopy } from "@/features/catalog/store-copy";
import type { Metadata } from "next";
import { getSiteUrl, pageMetadata } from "@/lib/seo";
import type { Locale } from "@/lib/i18n";
import { getStorePageData } from "@/lib/store-data";
import { getStorefrontCategoryArtwork } from "@/lib/catalog/storefront-category-artwork-server";
import { StoreLiveRefresh } from "@/features/catalog/store-live-refresh";
import {
  StoreFloorPlanIcon,
  StoreSystemDiagram,
} from "@/features/catalog/store-system-diagram";
import { headers } from "next/headers";

const systemTones = ["gold", "blue", "teal"] as const;
const assuranceArt = [
  { Icon: StoreFloorPlanIcon, LegacyIcon: ScanLine, tone: "gold" },
  { Icon: Waypoints, LegacyIcon: CircuitBoard, tone: "teal" },
  { Icon: ClipboardCheck, LegacyIcon: ClipboardCheck, tone: "blue" },
  { Icon: Signpost, LegacyIcon: Building2, tone: "violet" },
] as const;
const guideArt = [
  { Icon: StoreFloorPlanIcon, tone: "gold" },
  { Icon: Waypoints, tone: "teal" },
  { Icon: Grid2X2Plus, tone: "violet" },
] as const;

interface ProductsPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}

export async function generateMetadata({
  params,
}: ProductsPageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "metadata.products" });
  return pageMetadata({
    locale: locale as Locale,
    title: t("title"),
    description: t("description"),
  });
}

export default async function ProductsPage({
  params,
  searchParams,
}: ProductsPageProps) {
  const [{ locale: rawLocale }, query] = await Promise.all([
    params,
    searchParams,
  ]);
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "he";
  const copy = storeCopy[locale];
  const Arrow = locale === "he" ? ArrowLeft : ArrowRight;

  const [{ viewer, catalog }, categoryArtwork] = await Promise.all([
    getStorePageData(locale),
    getStorefrontCategoryArtwork(),
  ]);
  if (catalog.error) return <CatalogUnavailable locale={locale} />;
  const savedProductIds = new Set(viewer.savedProductIds);

  const featuredProducts = catalog.products
    .filter(
      (product) =>
        product.railSortOrder !== null && product.railSortOrder !== undefined,
    )
    .sort((a, b) => (a.railSortOrder ?? 0) - (b.railSortOrder ?? 0));
  const eagerProductIds = featuredProducts
    // Wide screens can show seven or eight cards in the opening rail.
    .slice(0, 8)
    .map((product) => product.id);
  const categories = catalog.categories.map((category) => ({
    ...category,
    href: `/${locale}${category.href}`,
  }));
  const categoryCounts = new Map<string, number>();
  for (const { category } of catalog.products) {
    categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
  }
  const initialQuery = typeof query.q === "string" ? query.q.slice(0, 200) : "";
  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${getSiteUrl()}/#website`,
    url: getSiteUrl(),
    name: "MIRO Group",
    alternateName: ["מירו גרופ", "MIRO"],
  };

  return (
    <div className="sf-storefront">
      <script
        nonce={(await headers()).get("x-nonce") ?? undefined}
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(websiteJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <StoreLiveRefresh />
      <StoreTopCategoryNav
        categories={categories}
        productCounts={categoryCounts}
        artworkById={categoryArtwork}
        locale={locale}
      />
      <CompanyRail locale={locale} />

      <ProductMovingRail
        featuredProducts={featuredProducts}
        eagerProductIds={eagerProductIds}
        locale={locale}
      />

      <section
        className="sf-collection-section"
        id="store-items"
        aria-labelledby="store-title"
      >
        <div className="miro-container">
          <div className="sf-section-heading">
            <div id="collection-title">
              <p className="sf-eyebrow">{copy.catalogLabel}</p>
              <h1 id="store-title">{copy.collection}</h1>
            </div>
            <p>{copy.collectionText}</p>
          </div>
          <h2 className="sr-only">
            {locale === "he" ? "רשימת מוצרים" : "Product results"}
          </h2>
          <ProductsClient
            key={initialQuery}
            products={catalog.products}
            eagerProductIds={eagerProductIds}
            categories={catalog.categories}
            locale={locale}
            initialQuery={initialQuery}
            savedProductIds={Array.from(savedProductIds)}
          />
          <p className="sf-preview-note">
            <span aria-hidden="true" />
            {copy.demo}
          </p>
        </div>
      </section>

      <section className="sf-bundle-section" aria-labelledby="bundle-title">
        <div className="miro-container">
          <div className="sf-bundle">
            <div className="sf-bundle-copy">
              <p className="sf-eyebrow">{copy.bundleEyebrow}</p>
              <h2 id="bundle-title">{copy.bundleTitle}</h2>
              <p>{copy.bundleText}</p>
              <div className="sf-bundle-tags">
                {copy.bundleTags.map((tag, index) => (
                  <span key={tag} data-feature-tone={systemTones[index]}>
                    {tag}
                  </span>
                ))}
              </div>
              <Link
                href={withLocale(locale, "services")}
                className="miro-button miro-button-primary"
              >
                {copy.bundleAction}
                <Arrow size={17} aria-hidden="true" />
              </Link>
            </div>
            <SecurityComposition />
            <StoreSystemDiagram label={copy.bundleDiagramLabel} />
            <span className="sf-bundle-watermark" aria-hidden="true">
              <BrandArtwork locale={locale} compact />
            </span>
          </div>
          <ul className="sf-assurance-grid" role="list">
            {copy.assurance.map((item, index) => {
              const { Icon, LegacyIcon, tone } = assuranceArt[index];
              return (
                <li
                  className="sf-assurance"
                  key={item.title}
                  data-feature-tone={tone}
                >
                  <LegacyIcon size={25} strokeWidth={1.5} aria-hidden="true" />
                  <span className="sf-feature-icon" aria-hidden="true">
                    <Icon size={24} strokeWidth={1.7} />
                  </span>
                  <div>
                    <h3>{item.title}</h3>
                    <p>{item.text}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section
        id="store-guide"
        className="sf-guide-section"
        aria-labelledby="store-guide-title"
      >
        <div className="miro-container">
          <div className="sf-section-heading">
            <div>
              <p className="sf-eyebrow">{copy.quickEyebrow}</p>
              <h2 id="store-guide-title">{copy.quickTitle}</h2>
            </div>
            <p>{copy.quickText}</p>
          </div>
          <ol className="sf-guide-grid" role="list">
            {copy.buying.map((item, index) => {
              const { Icon, tone } = guideArt[index];
              return (
                <li
                  className="sf-guide-card"
                  key={item.number}
                  data-feature-tone={tone}
                >
                  <span className="sf-guide-number" aria-hidden="true">
                    {item.number}
                  </span>
                  <div className="sf-feature-icon" aria-hidden="true">
                    <Icon size={24} strokeWidth={1.7} />
                  </div>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                  <div className="sf-guide-rule" aria-hidden="true" />
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <section className="sf-faq-section">
        <div className="miro-container sf-faq-layout">
          <div>
            <p className="sf-eyebrow">{copy.faqEyebrow}</p>
            <h2>{copy.faqTitle}</h2>
            <Link href={withLocale(locale, "contact")} className="sf-text-link">
              {copy.consult}
              <Arrow size={17} aria-hidden="true" />
            </Link>
          </div>
          <div className="sf-faq-list">
            {copy.faqs.map((item) => (
              <details key={item.question}>
                <summary>
                  {item.question}
                  <ChevronDown size={19} aria-hidden="true" />
                </summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <ProductSubNav
        categories={categories}
        locale={locale}
        ariaLabel={copy.category}
      />
    </div>
  );
}
