import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import {
  isAuthSessionMissingError,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { withLocale, type Locale } from "@/lib/i18n";
import type { AppRole, AccountStatus } from "@/lib/roles";

export type { AppRole, AccountStatus } from "@/lib/roles";

export type AuthContext = {
  user: User;
  role: AppRole;
  status: AccountStatus;
  profile: {
    id: string;
    full_name: string | null;
    phone: string | null;
  } | null;
};

type AuthContextResult =
  | { kind: "verified"; actor: AuthContext }
  | { kind: "anonymous" | "unavailable"; actor: null };

const invalidSessionCodes = new Set([
  "bad_jwt",
  "session_not_found",
  "session_expired",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "user_not_found",
]);

function isAppRole(value: string | null | undefined): value is AppRole {
  return (
    value === "customer" ||
    value === "worker" ||
    value === "admin" ||
    value === "ceo"
  );
}

function isAccountStatus(
  value: string | null | undefined,
): value is AccountStatus {
  return value === "active" || value === "suspended" || value === "blocked";
}

export async function readAuthContext(
  client: SupabaseClient,
): Promise<AuthContextResult> {
  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser();

  if (authError) {
    const missingSession =
      isAuthSessionMissingError(authError) ||
      invalidSessionCodes.has(authError.code ?? "");
    return { kind: missingSession ? "anonymous" : "unavailable", actor: null };
  }
  if (!user) return { kind: "anonymous", actor: null };

  const [
    { data: profile, error: profileError },
    { data: roleRow, error: roleError },
  ] = await Promise.all([
    client
      .from("profiles")
      .select("id, full_name, phone, account_status")
      .eq("id", user.id)
      .maybeSingle(),
    client
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  if (
    profileError ||
    roleError ||
    !profile ||
    !isAccountStatus(profile.account_status)
  ) {
    return { kind: "unavailable", actor: null };
  }

  return {
    kind: "verified",
    actor: {
      user,
      role: isAppRole(roleRow?.role) ? roleRow.role : "customer",
      status: profile.account_status,
      profile: {
        id: profile.id,
        full_name: profile.full_name,
        phone: profile.phone,
      },
    },
  };
}

// Layouts and pages share one verified actor per render; no identity or role
// is cached across requests. Supplied mutation clients always verify afresh.
const getRequestAuthContext = cache(
  async () => (await readAuthContext(await createServerSupabaseClient())).actor,
);

export async function getAuthContext(
  supabase?: SupabaseClient,
): Promise<AuthContext | null> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !(
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    )
  )
    return null;

  return supabase
    ? (await readAuthContext(supabase)).actor
    : getRequestAuthContext();
}

export async function requireAuth(locale: Locale) {
  const context = await getAuthContext();
  if (!context) redirect(withLocale(locale, "login"));
  if (context.status !== "active") redirect(withLocale(locale, "login"));
  return context;
}

export async function requireRole(locale: Locale, roles: AppRole[]) {
  const context = await requireAuth(locale);
  if (!roles.includes(context.role)) {
    forbidden();
  }
  return context;
}

export function canManageAccounts(role: AppRole) {
  return role === "ceo" || role === "admin";
}

export function canControlAdmins(role: AppRole) {
  return role === "ceo";
}

export function isCeo(role: AppRole) {
  return role === "ceo";
}
