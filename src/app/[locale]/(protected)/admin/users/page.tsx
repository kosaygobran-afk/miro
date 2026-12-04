import { requireRole } from "@/lib/auth";
import { isLocale, type Locale } from "@/lib/i18n";
import {
  readUserDirectory,
  USER_DIRECTORY_PAGE_SIZE,
} from "@/lib/management-user-directory";
import { UsersManagement } from "@/components/management/users-management";
import { privateMetadata } from "@/components/auth/private-closed-page";

export const generateMetadata = privateMetadata("admin", "users");

export default async function UsersPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = (isLocale(locale) ? locale : "he") as Locale;
  const context = await requireRole(safeLocale, ["admin", "ceo"]);
  const { data, error } = await readUserDirectory();
  const initialError =
    error || !data
      ? safeLocale === "he"
        ? "לא ניתן לטעון משתמשים"
        : "Unable to load users"
      : "";

  return (
    <UsersManagement
      locale={safeLocale}
      canControlAdmins={context.role === "ceo"}
      initialUsers={data?.users ?? []}
      initialTotal={data?.totalCount ?? 0}
      initialLimit={USER_DIRECTORY_PAGE_SIZE}
      initialError={initialError}
    />
  );
}
