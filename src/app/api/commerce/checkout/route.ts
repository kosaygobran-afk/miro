import { hasSameOrigin } from "@/lib/request-origin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthContext } from "@/lib/auth";
import {
  checkManagementRateLimit,
  getClientIp,
} from "@/app/api/management/_shared";
import { createPublicIntentSchema } from "@/lib/commerce/validation";
import {
  CommerceError,
  commerceFailure,
  commerceJson,
  checkRpcError,
  readCommerceJson,
} from "@/lib/commerce/http";
import {
  canUseWorkerMockCheckout,
  storeGuestCapability,
} from "@/lib/commerce/checkout-service";
import { checkoutItemsDto } from "@/lib/commerce/checkout-dto";

export async function POST(request: Request) {
  try {
    if (process.env.COMMERCE_PUBLIC_CHECKOUT_ENABLED !== "true")
      throw new CommerceError("online_checkout_unavailable", 503);
    if (!hasSameOrigin(request)) throw new CommerceError("forbidden", 403);
    const parsed = createPublicIntentSchema.safeParse(
      await readCommerceJson(request),
    );
    if (!parsed.success) throw new CommerceError("invalid_input");
    const client = await createServerSupabaseClient();
    const actor = await getAuthContext(client);
    const mockWorker =
      actor?.role === "worker" &&
      actor.status === "active" &&
      canUseWorkerMockCheckout(request);
    if (
      actor &&
      (actor.status !== "active" || (actor.role !== "customer" && !mockWorker))
    )
      throw new CommerceError("forbidden", 403);
    const admin = createAdminClient();
    const rate = await checkManagementRateLimit(
      admin,
      getClientIp(request),
      actor?.user?.id,
    );
    if (rate !== "ok")
      throw new CommerceError(
        rate === "limited" ? "rate_limited" : "commerce_unavailable",
        rate === "limited" ? 429 : 503,
      );
    const { locale, ...payload } = parsed.data;
    const hasOffers = payload.items.some((item) => item.offer_id !== undefined);
    const websitePayload = {
      ...payload,
      items: hasOffers
        ? payload.items
        : payload.items.map(({ variant_id, quantity }) => ({
            variant_id,
            quantity,
          })),
      channel: "website",
    };
    const result =
      mockWorker && actor
        ? await admin.rpc("commerce_create_mock_worker_intent", {
            p_payload: websitePayload,
            p_actor_id: actor.user.id,
          })
        : await (actor ? client : admin).rpc(
            hasOffers
              ? actor
                ? "commerce_create_optional_offers_intent"
                : "commerce_create_guest_optional_offers_intent"
              : actor
                ? "commerce_create_intent"
                : "commerce_create_guest_intent",
            { p_payload: websitePayload },
          );
    checkRpcError(result.error);
    if (!result.data?.intent?.id)
      throw new CommerceError("commerce_unavailable", 503);
    if (!actor) {
      if (!result.data.guest_capability)
        throw new CommerceError("checkout_access_recovery_required", 409);
      await storeGuestCapability(
        result.data.intent.id,
        result.data.guest_capability,
      );
    }
    return commerceJson({
      intent: result.data.intent,
      items: checkoutItemsDto(result.data.items),
      next_url: `/${locale}/pay/${result.data.intent.id}`,
      replayed: result.data.replayed,
    });
  } catch (error) {
    return commerceFailure(error, "public_checkout");
  }
}
