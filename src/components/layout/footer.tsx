import Link from "@/components/motion/motion-link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Heart,
  ShoppingCart,
  BookOpen,
  LayoutGrid,
  ListChecks,
  MessageSquareText,
} from "lucide-react";
import { withLocale, type Locale } from "@/lib/i18n";
import { getTranslations } from "next-intl/server";
import { Brand } from "@/components/layout/brand";

export async function Footer({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "layout" });
  const he = locale === "he";
  const Arrow = he ? ArrowLeft : ArrowRight;
  const year = new Date().getFullYear();
  const links = [
    ["", t("footer.links.store")],
    ["services", t("footer.links.services")],
    ["home", t("footer.links.home")],
    ["about", t("footer.links.about")],
    ["contact", t("footer.links.contact")],
  ];
  const legal = [
    ["shipping", t("footer.links.shipping")],
    ["returns", t("footer.links.returns")],
    ["warranty", t("footer.links.warranty")],
    ["payment", t("footer.links.payment")],
    ["support", t("footer.links.support")],
    ["privacy", t("footer.links.privacy")],
    ["terms", t("footer.links.terms")],
    ["accessibility", t("footer.links.accessibility")],
  ];
  const shortcuts = [
    {
      path: "cart",
      label: he ? "סל הקניות" : "Shopping cart",
      icon: ShoppingCart,
    },
    {
      path: "wishlist",
      label: he ? "המוצרים ששמרתי" : "Saved products",
      icon: Heart,
    },
    {
      path: "home",
      hash: "#equipment-heading",
      label: he ? "מדריך לבחירת ציוד" : "Equipment guide",
      icon: BookOpen,
    },
    {
      path: "",
      hash: "#store-items",
      label: he ? "כל המוצרים" : "All products",
      icon: LayoutGrid,
    },
    {
      path: "",
      hash: "#store-guide",
      label: he ? "מדריך קנייה" : "Buying guide",
      icon: ListChecks,
    },
  ];
  return (
    <footer
      className="miro-footer premium-footer buyer-footer"
      suppressHydrationWarning
    >
      <div className="miro-container premium-footer-main">
        <div className="premium-footer-brand">
          <Link href={withLocale(locale)} aria-label={t("header.homeLabel")}>
            <Brand locale={locale} />
          </Link>
          <p>{t("footer.brandDescription")}</p>
          <span className="premium-footer-motto" dir="ltr">
            A SAFER, SMARTER EVERYDAY.
          </span>
        </div>
        <div className="premium-footer-column">
          <h2>{t("footer.discover")}</h2>
          <nav aria-label={t("footer.navLabel")}>
            {links.map(([path, label]) => (
              <Link key={path} href={withLocale(locale, path)}>
                {label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="premium-footer-column buyer-shortcuts" data-buyer-web>
          <h2>{he ? "קיצורי דרך" : "Quick links"}</h2>
          <nav aria-label={he ? "קיצורי דרך לקניות" : "Shopping shortcuts"}>
            {shortcuts.map(({ path, hash, label, icon: Icon }) => (
              <Link
                key={hash ?? path}
                href={withLocale(locale, path) + (hash ?? "")}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="premium-footer-column premium-footer-consult">
          <MessageSquareText size={25} strokeWidth={1.5} aria-hidden="true" />
          <h2>{t("footer.consult.title")}</h2>
          <p>{t("footer.consult.text")}</p>
          <Link href={withLocale(locale, "contact")}>
            {t("footer.consult.cta")}
            <Arrow size={16} aria-hidden="true" />
          </Link>
        </div>
      </div>
      <div className="premium-footer-bottom">
        <div className="miro-container">
          <span>{t("footer.copyright", { year })}</span>
          <nav
            className="premium-footer-legal"
            aria-label={t("footer.legalLabel")}
          >
            {legal.map(([path, label]) => (
              <Link key={path} href={withLocale(locale, path)}>
                {label}
              </Link>
            ))}
          </nav>
          <span className="premium-preview-label">
            {t("footer.previewLabel")}
          </span>
          <a
            data-buyer-web
            className="buyer-return"
            href="#main-content"
            aria-label={he ? "חזרה לראש התוכן" : "Back to top"}
          >
            <ArrowUp size={19} aria-hidden="true" />
          </a>
        </div>
      </div>
    </footer>
  );
}
