import { hasSameOrigin } from "@/lib/request-origin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readAuthContext } from "@/lib/auth";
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
import { storeGuestCapability } from "@/lib/commerce/checkout-service";
import { checkoutItemsDto } from "@/lib/commerce/checkout-dto";
import { loadCommerceRuntime } from "@/lib/commerce/config";
import { getPaymentPolicy } from "@/lib/commerce/payment-policy";

export async function POST(request: Request) {
  try {
    if (!hasSameOrigin(request)) throw new CommerceError("forbidden", 403);
    const parsed = createPublicIntentSchema.safeParse(
      await readCommerceJson(request),
    );
    if (!parsed.success) throw new CommerceError("invalid_input");
    const client = await createServerSupabaseClient();
    const { kind, actor } = await readAuthContext(client);
    if (kind === "unavailable")
      throw new CommerceError("commerce_unavailable", 503);
    if (actor && (actor.status !== "active" || actor.role !== "customer"))
      throw new CommerceError("forbidden", 403);
    const { locale, expected_owner, expected_policy_revision, ...payload } =
      parsed.data;
    if (
      expected_owner !== undefined &&
      expected_owner !== (actor?.user.id ?? null)
    )
      throw new CommerceError("checkout_account_changed", 409);
    const admin = createAdminClient();
    const policy = await getPaymentPolicy(
      { channel: "website", role: actor?.role ?? null },
      admin,
    );
    if (!policy.can_start)
      throw new CommerceError("online_checkout_unavailable", 503);
    if (expected_policy_revision !== policy.revision)
      throw new CommerceError("checkout_review_required", 409);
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
    const hasOffers = payload.items.some((item) => item.offer_id !== undefined);
    const result = await admin.rpc("commerce_create_website_intent", {
      p_actor_id: actor?.user.id ?? null,
      p_optional_offers: hasOffers,
      p_policy_revision: expected_policy_revision,
      p_merchant_ref: loadCommerceRuntime().merchantRef,
      p_payload: {
        ...payload,
        items: hasOffers
          ? payload.items
          : payload.items.map((item) => ({
              variant_id: item.variant_id,
              quantity: item.quantity,
            })),
        channel: "website",
      },
    });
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
