import { requireRole } from "@/lib/auth";
import { isLocale, type Locale } from "@/lib/i18n";
import { ProductEditor } from "@/components/management/product-editor/product-editor";
import { privateMetadata } from "@/components/auth/private-closed-page";

export const generateMetadata = privateMetadata("admin", "products");

export default async function ProductEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  const [{ locale, id }, { section }] = await Promise.all([
    params,
    searchParams,
  ]);
  const safeLocale = (isLocale(locale) ? locale : "he") as Locale;
  await requireRole(safeLocale, ["admin", "ceo"]);

  return (
    <ProductEditor
      key={`${id}:${section === "media" ? "media" : "general"}`}
      locale={safeLocale}
      productId={id}
      initialSection={section === "media" ? "media" : "general"}
    />
  );
}
