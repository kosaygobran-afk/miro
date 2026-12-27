import { Building2, House, LayoutGrid } from "lucide-react";
import Link from "@/components/motion/motion-link";
import { withLocale, type Locale } from "@/lib/i18n";

const views = [
  { key: "services", icon: LayoutGrid, en: "All services", he: "כל השירותים" },
  { key: "home", icon: House, en: "For home", he: "לבית" },
  { key: "business", icon: Building2, en: "For business", he: "לעסק" },
] as const;

export function SolutionNavigation({
  locale,
  current,
}: {
  locale: Locale;
  current: (typeof views)[number]["key"];
}) {
  return (
    <nav
      data-buyer-web
      className="buyer-solution-nav"
      aria-label={locale === "he" ? "בחירת שירותים" : "Service guides"}
    >
      {views.map(({ key, icon: Icon, ...label }) => (
        <Link
          key={key}
          href={withLocale(
            locale,
            key === "services" ? "services" : `services/${key}`,
          )}
          aria-current={current === key ? "page" : undefined}
        >
          <Icon size={17} aria-hidden="true" />
          {label[locale]}
        </Link>
      ))}
    </nav>
  );
}
