import "server-only";

import { getAuthContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AppRole } from "@/lib/roles";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const USER_DIRECTORY_PAGE_SIZE = 25;
export const USER_DIRECTORY_ROLES = [
  "customer",
  "worker",
  "admin",
  "ceo",
] as const;
export const USER_DIRECTORY_STATUSES = [
  "active",
  "suspended",
  "blocked",
] as const;

type DirectoryStatus = (typeof USER_DIRECTORY_STATUSES)[number];

export type ManagedUser = {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  account_status: DirectoryStatus;
  role: AppRole;
  created_at: string;
};

export type UserDirectoryPage = {
  users: ManagedUser[];
  totalCount: number;
};

type DirectoryFilters = {
  query?: string | null;
  role?: AppRole | null;
  status?: DirectoryStatus | null;
  limit?: number;
  offset?: number;
};

type DirectoryResult = {
  data: UserDirectoryPage | null;
  error: { code?: string } | null;
};

async function readLegacyDirectory(
  client: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  { query, role, status, limit, offset }: Required<DirectoryFilters>,
): Promise<DirectoryResult> {
  // Older schemas have no directory RPC. Re-verify the caller before
  // using the existing GoTrue admin read for the legacy 1,000-user window.
  const actor = await getAuthContext(client);
  if (
    actor?.status !== "active" ||
    (actor.role !== "admin" && actor.role !== "ceo")
  )
    return { data: null, error: { code: "42501" } };

  const admin = createAdminClient();
  const [
    { data: profiles, error: profilesError },
    { data: roles, error: rolesError },
    { data: authUsers, error: authError },
  ] = await Promise.all([
    client
      .from("profiles")
      .select("id, full_name, phone, account_status, created_at")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1000),
    client.from("user_roles").select("user_id, role").limit(1000),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
  ]);
  const error = profilesError ?? rolesError ?? authError;
  if (error) return { data: null, error };

  const rolesById = new Map(
    (roles ?? []).map((row) => [row.user_id, row.role]),
  );
  const emailsById = new Map(
    authUsers.users.map((row) => [row.id, row.email ?? ""]),
  );
  const needle = query?.toLowerCase();
  const matches = (profiles ?? [])
    .map((profile): ManagedUser => ({
      ...profile,
      account_status: profile.account_status as DirectoryStatus,
      role: (rolesById.get(profile.id) ?? "customer") as AppRole,
      email: emailsById.get(profile.id) ?? "",
    }))
    .filter(
      (user) =>
        (!role || user.role === role) &&
        (!status || user.account_status === status) &&
        (!needle ||
          [user.full_name, user.phone, user.email].some((value) =>
            value?.toLowerCase().includes(needle),
          )),
    );
  return {
    data: {
      users: matches.slice(offset, offset + limit),
      totalCount: matches.length,
    },
    error: null,
  };
}

export async function readUserDirectory({
  query = null,
  role = null,
  status = null,
  limit = USER_DIRECTORY_PAGE_SIZE,
  offset = 0,
}: DirectoryFilters = {}): Promise<DirectoryResult> {
  const client = await createServerSupabaseClient();
  const { data, error } = await client.rpc("management_user_directory", {
    p_query: query,
    p_role: role,
    p_status: status,
    p_limit: limit,
    p_offset: offset,
  });
  if (error?.code === "PGRST202" || error?.code === "42883")
    return readLegacyDirectory(client, { query, role, status, limit, offset });
  return { data: data as UserDirectoryPage | null, error };
}
