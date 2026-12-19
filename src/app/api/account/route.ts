import { hasSameOrigin } from "@/lib/request-origin";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("profile"),
    owner: z.uuid().optional(),
    full_name: z.string().trim().min(1).max(100),
    phone: z.string().trim().max(30),
  }),
  z.object({
    action: z.literal("request"),
    owner: z.uuid().optional(),
    locale: z.enum(["he", "en"]).optional(),
    message: z.string().trim().min(10).max(4000),
  }),
]);

export async function POST(request: Request) {
  if (!hasSameOrigin(request))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const actor = await getAuthContext();
  if (!actor || actor.status !== "active")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const data = parsed.data;
  if (data.owner !== undefined && data.owner !== actor.user.id)
    return NextResponse.json({ error: "account_changed" }, { status: 409 });
  const client = await createServerSupabaseClient();
  const result =
    data.action === "profile"
      ? await client
          .from("profiles")
          .update({ full_name: data.full_name, phone: data.phone || null })
          .eq("id", actor.user.id)
          .select("id")
          .single()
      : await client.from("service_requests").insert({
          customer_id: actor.user.id,
          source: "account_page",
          locale: data.locale,
          name: actor.profile?.full_name || actor.user.email || "Customer",
          email: actor.user.email || "",
          phone: actor.profile?.phone,
          message: data.message,
        });
  if (result.error)
    return NextResponse.json(
      { error: "Unable to save this change." },
      { status: result.error.code === "42501" ? 403 : 400 },
    );
  return NextResponse.json({ ok: true });
}
