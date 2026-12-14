import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";
import { checkProductImage } from "./product-image-health";

type ClaimedImage = {
  source_key: string;
  source_url: string;
  lease_id: string;
};

export async function scanCatalogImageBatch(
  admin: ReturnType<typeof createAdminClient>,
  recheck: boolean,
  signal: AbortSignal,
): Promise<number> {
  const claim = await admin
    .rpc("catalog_image_health_claim", { p_recheck: recheck })
    .abortSignal(signal);
  if (claim.error || !Array.isArray(claim.data))
    throw new Error("Could not claim catalog image checks");
  const images = claim.data as ClaimedImage[];
  for (let index = 0; index < images.length; index += 4) {
    signal.throwIfAborted();
    const updates = await Promise.all(
      images.slice(index, index + 4).map(async (image) => {
        const result = await checkProductImage(image.source_url);
        return admin
          .from("catalog_image_health_checks")
          .update({
            ...result,
            checked_at: new Date().toISOString(),
            lease_id: null,
            lease_until: null,
          })
          .eq("source_key", image.source_key)
          .eq("lease_id", image.lease_id)
          .abortSignal(signal);
      }),
    );
    if (updates.some((update) => update.error))
      throw new Error("Could not save catalog image checks");
  }
  return images.length;
}
