import { getTranslations } from "next-intl/server";
import { isLocale, type Locale } from "@/lib/i18n";
import { pageMetadata } from "@/lib/seo";
import { LegalDraftPage } from "@/components/legal/legal-draft-page";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({
    locale,
    namespace: "metadata.accessibility",
  });
  return pageMetadata({
    locale,
    path: "accessibility",
    title: t("title"),
    description: t("description"),
    noIndex: true,
  });
}

export default async function AccessibilityPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "he";
  return <LegalDraftPage locale={locale} page="accessibility" />;
}
