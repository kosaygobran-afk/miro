import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  checkManagementRateLimit,
  getClientIp,
  tooManyRequests,
  withManagementAuth,
} from "@/app/api/management/_shared";
import { scanCatalogImageBatch } from "@/lib/catalog/catalog-image-scan";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const maxDuration = 30;

async function respond(request: Request, scan: boolean) {
  const auth = await withManagementAuth(request, "viewCatalogImageHealth");
  if (!auth.ok) return auth.response;
  const { admin, actor } = auth;
  const query = new URL(request.url).searchParams;
  const offset = Number(query.get("offset") ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100_000)
    return NextResponse.json({ code: "invalid_input" }, { status: 400 });

  const unavailable = () =>
    NextResponse.json({ code: "image_health_unavailable" }, { status: 503 });
  try {
    const rate = await checkManagementRateLimit(
      admin,
      getClientIp(request),
      actor.user.id,
    );
    if (rate === "limited") return tooManyRequests();
    if (rate !== "ok") return unavailable();

    const checked = scan
      ? await scanCatalogImageBatch(
          admin,
          query.get("recheck") === "1",
          AbortSignal.timeout(24_000),
        )
      : 0;

    const report = await admin.rpc("catalog_image_health_report", {
      p_offset: offset,
    });
    if (report.error || !report.data) return unavailable();
    return NextResponse.json(
      { ...report.data, checked },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return unavailable();
  }
}

export function GET(request: Request) {
  return respond(request, false);
}

export function POST(request: Request) {
  return respond(request, true);
}

export async function DELETE(request: Request) {
  const auth = await withManagementAuth(request, "viewCatalogImageHealth");
  if (!auth.ok) return auth.response;
  const rate = await checkManagementRateLimit(
    auth.admin,
    getClientIp(request),
    auth.actor.user.id,
  );
  if (rate === "limited") return tooManyRequests();
  if (rate !== "ok")
    return NextResponse.json(
      { code: "image_health_unavailable" },
      { status: 503 },
    );

  const query = new URL(request.url).searchParams;
  const source = z
    .object({
      product_id: z.string().uuid(),
      source_key: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .safeParse({
      product_id: query.get("product_id"),
      source_key: query.get("source_key"),
    });
  if (!source.success)
    return NextResponse.json({ code: "invalid_input" }, { status: 400 });

  const client = await createServerSupabaseClient();
  const { error } = await client.rpc("catalog_clear_checked_legacy_image", {
    p_product_id: source.data.product_id,
    p_source_key: source.data.source_key,
  });
  if (error) {
    const status =
      error.code === "42501" ? 403 : error.code === "PT409" ? 409 : 503;
    return NextResponse.json(
      {
        code:
          status === 409 ? "legacy_image_changed" : "image_health_unavailable",
      },
      { status },
    );
  }

  revalidatePath("/[locale]", "page");
  revalidatePath("/[locale]/store/[category]", "page");
  revalidatePath("/[locale]/store/[category]/[slug]", "page");
  return NextResponse.json({ cleared: true });
}
