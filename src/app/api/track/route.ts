import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createFastServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseUnavailable } from "@/lib/supabase/fetch";
import { hasSameOrigin } from "@/lib/request-origin";
import { getAuthContext } from "@/lib/auth";

const trackSchema = z.object({
  type: z.enum([
    "product_view",
    "product_impression",
    "product_search",
    "search_no_result",
    "category_view",
    "product_contact_click",
    "product_phone_click",
    "product_whatsapp_click",
    "product_inquiry",
    // Financial events ("sale", "return") are intentionally not accepted here:
    // browser tracking must never carry financial data; trusted sale data comes
    // from orders.
  ]),
  productId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  searchQuery: z.string().max(200).optional(),
  resultsCount: z.number().int().min(0).optional(),
  locale: z.enum(["he", "en"]).optional(),
});

// Per-session/IP rate limiting for analytics tracking (tiered: 100/min, 500/hour)
async function checkTrackingRateLimit(
  supabase: SupabaseClient,
  sessionId: string | null,
  clientIp: string,
): Promise<"ok" | "limited" | "error"> {
  const buckets = sessionId
    ? [
        { key: `track:sid:${sessionId}:1m`, limit: 100, window: "1 minute" },
        { key: `track:sid:${sessionId}:1h`, limit: 500, window: "1 hour" },
        { key: `track:ip:${clientIp}:1m`, limit: 500, window: "1 minute" },
        { key: `track:ip:${clientIp}:1h`, limit: 2500, window: "1 hour" },
      ]
    : [
        { key: `track:ip:${clientIp}:1m`, limit: 100, window: "1 minute" },
        { key: `track:ip:${clientIp}:1h`, limit: 500, window: "1 hour" },
      ];

  // Evaluate both windows together. The previous sequential loop doubled the
  // outage penalty and skipped the hourly budget whenever the minute denied.
  const checks = await Promise.all(
    buckets.map(async (bucket) => {
      const { data: allowed, error } = await supabase.rpc("check_rate_limit", {
        p_key: bucket.key,
        p_limit: bucket.limit,
        p_window: bucket.window,
      });
      if (error) return { status: "error" as const, code: error.code };
      return {
        status: allowed === true ? ("ok" as const) : ("limited" as const),
      };
    }),
  );

  const failure = checks.find(
    (check): check is { status: "error"; code: string } =>
      check.status === "error",
  );
  if (failure) {
    console.error("check_rate_limit failed:", failure.code || "transport");
    return "error";
  }
  return checks.some((check) => check.status === "limited") ? "limited" : "ok";
}

function getClientIp(request: NextRequest): string {
  const forwarded =
    request.headers.get("x-vercel-forwarded-for") ||
    request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(request: NextRequest) {
  // Same-origin check
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    // Silently ignore invalid JSON
    return NextResponse.json({ ok: true });
  }

  const parsed = trackSchema.safeParse(body);
  if (!parsed.success) {
    // Silently ignore invalid payload
    return NextResponse.json({ ok: true });
  }

  const { type, productId, categoryId, searchQuery, resultsCount, locale } =
    parsed.data;

  // Analytics is non-critical. During an upstream outage, answer immediately
  // instead of holding beacons open and piling more work onto the transport.
  if (isSupabaseUnavailable()) {
    return NextResponse.json({ ok: true });
  }

  // Get session ID from header or cookie
  const candidateSessionId =
    request.headers.get("x-miro-sid") ??
    request.cookies.get("miro-sid")?.value ??
    null;
  const sessionId =
    candidateSessionId &&
    z.string().uuid().safeParse(candidateSessionId).success
      ? candidateSessionId
      : null;

  const supabase = await createFastServerSupabaseClient();
  const clientIp = getClientIp(request);
  const hasAuthCookie = request.cookies
    .getAll()
    .some(({ name }) => name.startsWith("sb-"));

  // Auth attribution and rate limiting are independent. Resolve them together
  // and only verify the session when the browser actually sent one.
  const [rateLimit, userId] = await Promise.all([
    checkTrackingRateLimit(supabase, sessionId, clientIp),
    hasAuthCookie
      ? getAuthContext(supabase)
          .then((actor) => actor?.user.id ?? null)
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  if (rateLimit === "error" || rateLimit === "limited") {
    // Silently drop rate-limited tracking events - never block UI
    return NextResponse.json({ ok: true });
  }

  try {
    // Analytics writes are best-effort; never surface storage failures to the
    // storefront or log once per event.
    await supabase.from("analytics_events").insert({
      event_type: type,
      product_id: productId ?? null,
      category_id: categoryId ?? null,
      search_query: searchQuery ?? null,
      results_count: resultsCount ?? null,
      locale: locale ?? null,
      session_id: sessionId,
      user_id: userId,
    });

    return NextResponse.json({ ok: true });
  } catch {
    // Silently swallow DB errors - never block UI
    return NextResponse.json({ ok: true });
  }
}
