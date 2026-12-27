import type { Metadata } from "next";
import { Heebo } from "next/font/google";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { SiteTelemetry } from "@/components/layout/site-telemetry";
import "../globals.css";
import "@/styles/premium.css";
import "@/styles/experience.css";
import "@/styles/storefront.css";
import "@/styles/customer-refinement.css";
import "@/styles/appearance-v1.css";
import "@/styles/customer-evolution.css";
import { getPublicStorefrontDesign } from "@/lib/storefront-design-server";
import { StoreDesignProvider } from "@/features/store-design/design-context";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { RecoveryRedirect } from "@/components/auth/recovery-redirect";
import { SiteChrome } from "@/components/layout/site-chrome";
import { ThemeBootstrap } from "@/components/theme-bootstrap";
import { ShoppingSyncNotice } from "@/features/cart/shopping-sync-notice";
import { CartProvider } from "@/features/cart/cart-context";
import { Suspense } from "react";
import { AnimationProvider } from "@/components/motion/animation-provider";
import { NavigationProgress } from "@/components/motion/navigation-progress";
import { PageReveal } from "@/components/motion/page-reveal";
import { getPublicAnimationSettings } from "@/lib/animation-settings-server";
import { getPublicGlassSettings } from "@/lib/glass-settings-server";
import { getStoreNavigationCategories } from "@/lib/store-data";
import { motionAttributes, motionStyle } from "@/lib/motion";
import "@/styles/motion.css";
import "@/styles/product-card-sections.css";
import "@/styles/product-detail-refinement.css";
import "@/styles/product-identifiers.css";
import "@/styles/product-preview-refinement.css";
import "@/styles/navigation-refinements.css";
import "@/styles/category-hierarchy.css";
import "@/styles/card-refinement.css";
import "@/styles/cart-refinement.css";
import "@/styles/deep-glass.css";
import "@/styles/account-web.css";
import "@/styles/shopping-web.css";
import "@/styles/catalog-web.css";
import "@/styles/buyer-web.css";
import "@/styles/public-refinement.css";
import {
  getDirection,
  getMessages,
  isLocale,
  locales,
  type Locale,
} from "@/lib/i18n";
import { getSiteUrl, localizedUrl } from "@/lib/seo";

const heebo = Heebo({
  subsets: ["hebrew", "latin"],
  display: "swap",
  variable: "--font-miro",
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : "he";
  const messages = getMessages(locale);

  return {
    title: {
      template: `%s | ${messages.site.name}`,
      default: messages.site.defaultTitle,
    },
    description: messages.site.description,
    metadataBase: new URL(getSiteUrl()),
    alternates: {
      canonical: localizedUrl(locale),
      languages: Object.fromEntries(
        locales.map((item) => [item, localizedUrl(item)]),
      ),
    },
  };
}

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;

  if (!isLocale(rawLocale)) {
    notFound();
  }

  const locale: Locale = rawLocale;
  // Header's request-cached public labels can load during the appearance reads
  // rather than starting another network wave after the layout is ready.
  void getStoreNavigationCategories(locale);
  const [requestHeaders, storeDesign, animationSettings, glassSettings] =
    await Promise.all([
      headers(),
      getPublicStorefrontDesign(),
      getPublicAnimationSettings(),
      getPublicGlassSettings(),
    ]);
  const nonce = requestHeaders.get("x-nonce") ?? undefined;
  return (
    <html
      lang={locale}
      dir={getDirection(locale)}
      className={heebo.variable}
      data-theme="dark"
      data-glass={glassSettings.enabled ? "on" : "off"}
      suppressHydrationWarning
      {...motionAttributes(animationSettings)}
      style={motionStyle(animationSettings)}
    >
      <body>
        <ThemeBootstrap key={locale} nonce={nonce} />
        <AnimationProvider settings={animationSettings}>
          <Suspense fallback={null}>
            <NavigationProgress />
            <PageReveal />
          </Suspense>
          <StoreDesignProvider design={storeDesign}>
            <CartProvider syncAccount>
              <RecoveryRedirect locale={locale} />
              <a className="premium-skip-link" href="#main-content">
                {locale === "he" ? "דילוג לתוכן הראשי" : "Skip to main content"}
              </a>
              <SiteChrome>
                <Header locale={locale} />
              </SiteChrome>
              <main id="main-content" tabIndex={-1} className="miro-main">
                <SiteChrome>
                  <ShoppingSyncNotice locale={locale} />
                </SiteChrome>
                {children}
              </main>
              <SiteChrome>
                <Footer locale={locale} />
              </SiteChrome>
              {process.env.VERCEL ? <SiteTelemetry /> : null}
            </CartProvider>
          </StoreDesignProvider>
        </AnimationProvider>
      </body>
    </html>
  );
}
