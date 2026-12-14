import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { scanCatalogImageBatch } from "@/lib/catalog/catalog-image-scan";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const presented = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  const headers = { "Cache-Control": "private, no-store" };
  if (
    !secret ||
    secret.length < 32 ||
    presented.length !== expected.length ||
    !timingSafeEqual(presented, expected)
  )
    return NextResponse.json(
      { code: "unauthorized" },
      { status: 401, headers },
    );

  try {
    const admin = createAdminClient();
    const signal = AbortSignal.timeout(53_000);
    const startUntil = Date.now() + 33_000;
    let checked = 0;
    for (let index = 0; index < 20 && Date.now() < startUntil; index++) {
      const batch = await scanCatalogImageBatch(admin, false, signal);
      checked += batch;
      if (batch === 0) break;
    }
    return NextResponse.json({ checked }, { headers });
  } catch {
    return NextResponse.json(
      { code: "image_health_unavailable" },
      { status: 503, headers },
    );
  }
}
