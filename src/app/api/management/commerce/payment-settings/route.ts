import { z } from "zod";
import { tooManyRequests } from "@/app/api/management/_shared";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  MAX_TEST_CARD_INSTALLMENTS,
  websiteTestMethods,
} from "@/lib/commerce/website-payment-settings";
import {
  canPublishWebsitePaymentSelection,
  getWebsitePaymentSettings,
} from "@/lib/commerce/payment-policy";
import {
  checkRpcError,
  commerceFailure,
  CommerceError,
  commerceJson,
  readCommerceJson,
  requireCommerceActor,
} from "@/lib/commerce/http";

const commandSchema = z
  .object({
    expected_revision: z.number().int().min(0).max(2_147_483_647),
    paused: z.boolean(),
    requested_methods: z
      .array(z.enum(websiteTestMethods))
      .max(websiteTestMethods.length),
    max_card_installments: z
      .number()
      .int()
      .min(1)
      .max(MAX_TEST_CARD_INSTALLMENTS),
  })
  .strict()
  .refine(
    (value) =>
      new Set(value.requested_methods).size ===
        value.requested_methods.length &&
      (value.paused || value.requested_methods.length > 0) &&
      (value.requested_methods.includes("credit_card") ||
        value.max_card_installments === 1),
  );

export async function GET(request: Request) {
  try {
    await requireCommerceActor(request, "viewCommerce");
    return commerceJson(await getWebsitePaymentSettings(createAdminClient()));
  } catch (error) {
    if (error instanceof CommerceError && error.code === "rate_limited")
      return tooManyRequests();
    return commerceFailure(error, "website_payment_settings_read");
  }
}

export async function POST(request: Request) {
  try {
    const { actor } = await requireCommerceActor(request, "manageIntegrations");
    const command = commandSchema.safeParse(await readCommerceJson(request));
    if (!command.success) throw new CommerceError("invalid_input");
    const admin = createAdminClient();
    const current = await getWebsitePaymentSettings(admin);
    if (!current.publication)
      throw new CommerceError("payment_settings_unavailable", 503);
    const { expected_revision, ...selection } = command.data;
    if (expected_revision !== current.publication.revision)
      throw new CommerceError("revision_conflict", 409);
    if (!canPublishWebsitePaymentSelection(current, selection))
      throw new CommerceError("payment_selection_unavailable", 409);
    const result = await admin.rpc("publish_test_website_payments", {
      p_actor_id: actor.user.id,
      p_expected_revision: expected_revision,
      p_paused: selection.paused,
      p_requested_methods: selection.requested_methods,
      p_max_card_installments: selection.max_card_installments,
    });
    checkRpcError(result.error);
    return commerceJson(await getWebsitePaymentSettings(admin));
  } catch (error) {
    if (error instanceof CommerceError && error.code === "rate_limited")
      return tooManyRequests();
    return commerceFailure(error, "website_payment_settings_publish");
  }
}
