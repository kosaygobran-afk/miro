import { NextResponse } from "next/server";
import { commerceReadiness } from "@/lib/commerce/config";
import { createPublicServerClient } from "@/lib/supabase/public-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Unauthenticated liveness/readiness surface for schedulers and monitoring.
// Boolean status only: no configuration values, credentials, row data or stack
// traces. The database ping reuses the public store_catalog_version read
// grant, so no privileged access is involved and an RLS-outage is detectable.
export async function GET() {
  let database = false;
  try {
    const client = createPublicServerClient();
    const { data, error } = await client
      .from("store_catalog_version")
      .select("version")
      .limit(1);
    database = !error && data?.length === 1;
  } catch {
    // Missing/invalid Supabase configuration reports as unavailable below.
  }
  const commerce = commerceReadiness();
  return NextResponse.json(
    {
      ok: database,
      database,
      commerce: {
        configured: commerce.configured,
        official_issuance_enabled: commerce.official_issuance_enabled,
      },
    },
    {
      status: database ? 200 : 503,
      headers: {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
