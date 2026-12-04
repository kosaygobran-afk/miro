#!/usr/bin/env node
/**
 * Read-only catalog quality report. It calls the service-role-only SQL
 * function and prints aggregate counts; it never changes products, media,
 * prices or stock. Run with `npm run audit:catalog`.
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error(
    "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (for example with --env-file=.env.local).",
  );
  process.exit(2);
}

const client = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { data, error } = await client.rpc("catalog_quality_report");
if (error) {
  console.error(`Catalog report failed: ${error.code ?? "unknown"}`);
  process.exit(1);
}
console.log(JSON.stringify(data, null, 2));

if (process.argv.includes("--fail-on-findings")) {
  const critical = [
    data?.products?.missing_name_he,
    data?.products?.missing_name_en,
    data?.products?.active_without_price,
    data?.variants?.negative_stock,
    data?.variants?.stock_ledger_drift,
    data?.categories?.subcategory_parent_mismatch,
  ].some((value) => Number(value) > 0);
  if (critical) process.exit(1);
}
