import { AccountsDashboard } from "@/components/management/accounts/accounts-dashboard";
import { requireRole } from "@/lib/auth";

export default async function AccountsPage({
  params,
}: {
  params: Promise<{ locale: "he" | "en" }>;
}) {
  const { locale } = await params;
  await requireRole(locale, ["admin", "ceo"]);

  return <AccountsDashboard locale={locale} />;
}
