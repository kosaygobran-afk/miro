import { hasSameOrigin } from "@/lib/request-origin";
import { NextResponse } from "next/server";
import { getAuthContext, isCeo } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { z } from "zod";
import {
  readUserDirectory,
  USER_DIRECTORY_ROLES,
  USER_DIRECTORY_STATUSES,
} from "@/lib/management-user-directory";
import {
  withManagementAuth,
  errorResponse,
  tooManyRequests,
  checkManagementRateLimit,
  getClientIp,
} from "@/app/api/management/_shared";

const roles = ["customer", "worker", "admin"] as const;

function parsePagination(url: URL) {
  const limitParam = Number.parseInt(url.searchParams.get("limit") ?? "", 10);
  const offsetParam = Number.parseInt(url.searchParams.get("offset") ?? "", 10);
  const limit =
    Number.isFinite(limitParam) && limitParam >= 1
      ? Math.min(limitParam, 100)
      : 100;
  const offset =
    Number.isSafeInteger(offsetParam) && offsetParam >= 0
      ? Math.min(offsetParam, 2_147_483_647)
      : 0;
  return { limit, offset };
}

export async function GET(request: Request) {
  const auth = await withManagementAuth(request, "viewUsers");
  if (!auth.ok) return auth.response;

  const rateLimit = await checkManagementRateLimit(
    auth.admin,
    getClientIp(request),
    auth.actor.user.id,
  );
  if (rateLimit === "error") {
    return errorResponse("Unable to process request", 503);
  }
  if (rateLimit === "limited") {
    return tooManyRequests();
  }

  const url = new URL(request.url);
  const rawQ = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const roleParam = url.searchParams.get("role");
  const statusParam = url.searchParams.get("status");
  const role = USER_DIRECTORY_ROLES.find((value) => value === roleParam);
  const status = USER_DIRECTORY_STATUSES.find((value) => value === statusParam);
  const { limit, offset } = parsePagination(url);

  const { data, error } = await readUserDirectory({
    query: rawQ || null,
    role,
    status,
    limit,
    offset,
  });
  if (error || !data) {
    if (error?.code === "42501") return errorResponse("Forbidden", 403);
    console.error("User directory read failed", error?.code);
    return errorResponse("Unable to load users", 503);
  }

  return NextResponse.json({ ...data, limit, offset });
}

export async function PATCH(request: Request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const actor = await getAuthContext();
  if (!actor || actor.status !== "active" || !isCeo(actor.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = z
    .object({
      userId: z.string().uuid(),
      role: z.enum(roles).optional(),
      status: z.enum(USER_DIRECTORY_STATUSES).optional(),
    })
    .strict()
    .refine((value) => value.role || value.status)
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const client = await createServerSupabaseClient();
  const { error } = await client.rpc("manage_account", {
    target: parsed.data.userId,
    new_role: parsed.data.role ?? null,
    new_status: parsed.data.status ?? null,
  });
  if (error)
    return NextResponse.json(
      { error: "Account update was not permitted or could not be saved." },
      { status: error.code === "42501" ? 403 : 400 },
    );

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const actor = await getAuthContext();
  if (!actor || actor.status !== "active" || !isCeo(actor.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = z
    .object({ userId: z.string().uuid() })
    .strict()
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const client = await createServerSupabaseClient();
  const { error: rpcError } = await client.rpc("delete_user_account", {
    target: parsed.data.userId,
  });
  if (rpcError)
    return NextResponse.json(
      {
        error: "Account deletion was not permitted or could not be completed.",
      },
      { status: rpcError.code === "42501" ? 403 : 400 },
    );

  return NextResponse.json({ ok: true });
}
