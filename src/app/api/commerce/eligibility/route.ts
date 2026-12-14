import { z } from "zod";
import { getAuthContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPaymentPolicy } from "@/lib/commerce/payment-policy";
import { hasSameOrigin } from "@/lib/request-origin";
import {
  checkoutOfferContextFields,
  validateCheckoutOfferContext,
} from "@/lib/commerce/validation";
import { getStoreCatalog } from "@/lib/store-data";
import {
  resolveCartOptionalOffers,
  OptionalOfferCartChanged,
} from "@/lib/catalog/product-options-cart-server";
import {
  checkManagementRateLimit,
  getClientIp,
} from "@/app/api/management/_shared";
import {
  CommerceError,
  commerceFailure,
  commerceJson,
  readCommerceJson,
  checkRpcError,
} from "@/lib/commerce/http";
const inputSchema = z
  .object({
    locale: z.enum(["he", "en"]).default("he"),
    items: z
      .array(
        z
          .object({
            product_id: z.string().uuid(),
            variant_id: z.string().uuid().nullable(),
            quantity: z.number().int().min(1).max(99),
            ...checkoutOfferContextFields,
          })
          .strict()
          .superRefine(validateCheckoutOfferContext),
      )
      .min(1)
      .max(100),
  })
  .strict();
export async function POST(request: Request) {
  try {
    if (!hasSameOrigin(request)) throw new CommerceError("forbidden", 403);
    const parsed = inputSchema.safeParse(await readCommerceJson(request));
    if (!parsed.success) throw new CommerceError("invalid_input");
    const actor = await getAuthContext();
    if (actor && actor.status !== "active")
      return commerceJson({ eligible: false });
    const role = actor?.role ?? null;
    const policy = await getPaymentPolicy({
      channel: "website",
      role,
    });
    if (!policy.can_start) return commerceJson({ eligible: false });
    const admin = createAdminClient();
    const rate = await checkManagementRateLimit(
      admin,
      getClientIp(request),
      actor?.user.id,
    );
    if (rate !== "ok")
      throw new CommerceError(
        rate === "limited" ? "rate_limited" : "commerce_unavailable",
        rate === "limited" ? 429 : 503,
      );
    const result = await admin
      .from("products")
      .select(
        "id,status,sales_channel,product_variants(id,is_default,is_active)",
      )
      .in("id", [...new Set(parsed.data.items.map((item) => item.product_id))]);
    checkRpcError(result.error);
    const hasOffers = parsed.data.items.some(
      (item) => item.offer_id !== undefined,
    );
    if (hasOffers) {
      const catalog = await getStoreCatalog(parsed.data.locale, role);
      if (catalog.error) throw new CommerceError("commerce_unavailable", 503);
      try {
        await resolveCartOptionalOffers(
          parsed.data.items,
          catalog.products,
          parsed.data.locale,
        );
      } catch (error) {
        if (error instanceof OptionalOfferCartChanged)
          return commerceJson({ eligible: false });
        throw error;
      }
    }
    const items = [];
    for (const item of parsed.data.items) {
      const product = result.data?.find(
        (candidate) => candidate.id === item.product_id,
      );
      if (
        !product ||
        product.status !== "active" ||
        !["online_checkout", "pos_and_online"].includes(product.sales_channel)
      )
        return commerceJson({ eligible: false });
      const variants = product.product_variants.filter(
        (variant) => variant.is_active,
      );
      const variant = item.variant_id
        ? variants.find((candidate) => candidate.id === item.variant_id)
        : variants.find((candidate) => candidate.is_default);
      if (!variant) return commerceJson({ eligible: false });
      items.push({
        variant_id: variant.id,
        quantity: item.quantity,
        ...(hasOffers
          ? {
              line_id: item.line_id,
              ...(item.offer_id
                ? {
                    offer_id: item.offer_id,
                    parent_line_id: item.parent_line_id,
                    offer_revision: item.offer_revision,
                  }
                : {}),
            }
          : {}),
      });
    }
    const priced = await admin.rpc("commerce_website_items_quoteable", {
      p_items: items,
      p_customer_id: actor?.user.id ?? null,
    });
    checkRpcError(priced.error);
    if (priced.data !== true) return commerceJson({ eligible: false });
    // Advisory only: intent RPC locks and rechecks price/channel/stock atomically.
    return commerceJson({
      eligible: true,
      items,
      policy_revision: policy.revision,
    });
  } catch (error) {
    return commerceFailure(error, "checkout_eligibility");
  }
}
