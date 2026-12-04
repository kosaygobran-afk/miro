import { NextResponse } from "next/server";
import { z } from "zod";
import {
  withManagementAuth,
  checkManagementRateLimit,
  getClientIp,
  tooManyRequests,
  errorResponse,
} from "@/app/api/management/_shared";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const requeueSchema = z
  .object({
    outbox_id: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

/**
 * Reviewed requeue of one quarantined outbox job. The database function is
 * CEO-only and writes an audit event; this route never resets all jobs or
 * changes the scheduler cadence.
 */
export async function POST(request: Request) {
  const auth = await withManagementAuth(request, "manageIntegrations");
  if (!auth.ok) return auth.response;
  const limit = await checkManagementRateLimit(
    auth.admin,
    getClientIp(request),
    auth.actor.user.id,
  );
  if (limit === "error") return errorResponse("Unable to process request", 503);
  if (limit === "limited") return tooManyRequests();

  const parsed = requeueSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json(
      { error: "Invalid requeue request", code: "invalid_input" },
      { status: 400 },
    );

  const supabase = await createServerSupabaseClient();
  const result = await supabase.rpc("commerce_requeue_outbox", {
    p_outbox_id: parsed.data.outbox_id,
    p_reason: parsed.data.reason,
  });
  if (result.error) {
    if (result.error.code === "42501")
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (result.error.code === "PT409")
      return NextResponse.json(
        { error: "Only quarantined jobs can be requeued", code: "conflict" },
        { status: 409 },
      );
    if (result.error.code === "22023")
      return NextResponse.json(
        { error: "Invalid requeue request", code: "invalid_input" },
        { status: 400 },
      );
    return NextResponse.json(
      { error: "Requeue failed", code: "commerce_unavailable" },
      { status: 503 },
    );
  }
  return NextResponse.json(result.data);
}
