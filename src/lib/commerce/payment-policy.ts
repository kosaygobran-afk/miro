import "server-only";
import type { AppRole } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadCommerceRuntime } from "./config";
import {
  MAX_TEST_CARD_INSTALLMENTS,
  websiteTestMethods,
  type WebsitePaymentSelection,
  type WebsitePaymentSettings,
} from "./website-payment-settings";

const hostedMethods = websiteTestMethods;
export type HostedMethod = (typeof hostedMethods)[number];
export const MAX_CARD_INSTALLMENTS = 24;

export type PaymentCollection = {
  can_start: boolean;
  revision: number | null;
  methods: HostedMethod[];
  card_installments: number[];
  provider: "PayPlus" | "MIRO test" | null;
  test_mode: "mock" | "sandbox" | null;
  reason: "available" | "unavailable" | "closed";
};

type Runtime = ReturnType<typeof loadCommerceRuntime>;
type Admin = ReturnType<typeof createAdminClient>;
type Publication = NonNullable<WebsitePaymentSettings["publication"]> & {
  merchant_ref: string;
};

export async function readWebsitePaymentPublication(
  admin?: Admin,
): Promise<Publication | null> {
  try {
    const { data, error } = await (admin ?? createAdminClient())
      .from("website_payment_publication")
      .select(
        "revision,paused,requested_methods,max_card_installments,updated_at,merchant_ref",
      )
      .eq("singleton", true)
      .single();
    if (
      error ||
      !data ||
      !Number.isSafeInteger(data.revision) ||
      data.revision < 0 ||
      typeof data.paused !== "boolean" ||
      !Array.isArray(data.requested_methods) ||
      new Set(data.requested_methods).size !== data.requested_methods.length ||
      !data.requested_methods.every((method) =>
        websiteTestMethods.includes(method),
      ) ||
      (!data.paused && data.requested_methods.length === 0) ||
      !Number.isInteger(data.max_card_installments) ||
      data.max_card_installments < 1 ||
      data.max_card_installments > MAX_TEST_CARD_INSTALLMENTS ||
      (!data.requested_methods.includes("credit_card") &&
        data.max_card_installments !== 1) ||
      !(
        data.updated_at === null || Number.isFinite(Date.parse(data.updated_at))
      ) ||
      typeof data.merchant_ref !== "string" ||
      !/^[a-f0-9]{64}$/.test(data.merchant_ref)
    )
      return null;
    return data as Publication;
  } catch {
    // An unavailable settings read closes new website collection.
    return null;
  }
}
type CollectionContext = {
  channel: "website" | "pos";
  role: AppRole | null;
  closed?: boolean;
  // Undefined is a checkout before any reservation. Null is a legacy intent.
  intentMerchantRef?: string | null;
};

export function resolvePaymentPolicy(
  runtime: Runtime | null,
  { channel, role, closed, intentMerchantRef }: CollectionContext,
  publicCheckoutEnabled: boolean,
  publication: Publication | null = null,
): PaymentCollection {
  const bindingMismatch =
    channel === "website" &&
    intentMerchantRef !== undefined &&
    intentMerchantRef !== runtime?.merchantRef;
  const displayRuntime = bindingMismatch ? null : runtime;
  const provider = displayRuntime
    ? displayRuntime.provider === "mock"
      ? "MIRO test"
      : "PayPlus"
    : null;
  const test_mode =
    displayRuntime?.provider === "mock"
      ? "mock"
      : displayRuntime?.environment === "sandbox"
        ? "sandbox"
        : null;
  const unavailable: PaymentCollection = {
    can_start: false,
    revision: channel === "website" ? (publication?.revision ?? null) : null,
    methods: [],
    card_installments: [],
    provider,
    test_mode,
    reason: closed ? "closed" : "unavailable",
  };
  if (closed || bindingMismatch || !runtime) return unavailable;
  // The loopback mock is isolated by loadCommerceRuntime and has its own publication.
  if (
    channel === "website" &&
    (!publicCheckoutEnabled ||
      (role !== null && role !== "customer") ||
      runtime.provider !== "mock" ||
      runtime.environment !== "sandbox" ||
      !publication ||
      publication.paused ||
      publication.merchant_ref !== runtime.merchantRef)
  )
    return unavailable;

  const { capabilities, limits } = runtime.gateway;
  if (!limits.currencies.includes("ILS")) return unavailable;
  const methods = hostedMethods.filter(
    (method) =>
      limits.methods.includes(method) &&
      (channel === "pos" || publication?.requested_methods.includes(method)) &&
      capabilities[method === "credit_card" ? "hostedCard" : "bit"] ===
        "enabled",
  );
  if (methods.length === 0) return unavailable;

  const card_installments = methods.includes("credit_card") ? [1] : [];
  if (card_installments.length && capabilities.installments === "enabled") {
    const bounds = limits.installments;
    if (
      bounds?.method === "credit_card" &&
      Number.isSafeInteger(bounds.min) &&
      Number.isSafeInteger(bounds.max)
    ) {
      for (
        let count = Math.max(2, bounds.min);
        count <=
        Math.min(
          MAX_CARD_INSTALLMENTS,
          bounds.max,
          channel === "website"
            ? publication!.max_card_installments
            : MAX_CARD_INSTALLMENTS,
        );
        count++
      )
        card_installments.push(count);
    }
  }
  return {
    ...unavailable,
    can_start: true,
    methods,
    card_installments,
    reason: "available",
  };
}

function configuredRuntime(env: NodeJS.ProcessEnv): Runtime | null {
  try {
    return loadCommerceRuntime(env);
  } catch {
    return null;
  }
}

export async function getPaymentPolicy(
  context: CollectionContext,
  admin?: Admin,
): Promise<PaymentCollection> {
  const runtime = configuredRuntime(process.env);
  const enabled = process.env.COMMERCE_PUBLIC_CHECKOUT_ENABLED === "true";
  const publication =
    context.channel === "website" &&
    !context.closed &&
    enabled &&
    runtime?.provider === "mock"
      ? await readWebsitePaymentPublication(admin)
      : null;
  return resolvePaymentPolicy(runtime, context, enabled, publication);
}

export async function getWebsitePaymentSettings(
  admin: Admin,
): Promise<WebsitePaymentSettings> {
  const runtime = configuredRuntime(process.env);
  const publication = await readWebsitePaymentPublication(admin);
  const enabled = process.env.COMMERCE_PUBLIC_CHECKOUT_ENABLED === "true";
  const bound =
    runtime?.provider === "mock" &&
    runtime.environment === "sandbox" &&
    publication?.merchant_ref === runtime.merchantRef;
  const potential = resolvePaymentPolicy(
    bound ? runtime : null,
    { channel: "pos", role: null },
    true,
  );
  const effective = resolvePaymentPolicy(
    runtime,
    { channel: "website", role: null },
    enabled,
    publication,
  );
  const blocker = !publication
    ? "settings_unavailable"
    : !runtime
      ? "runtime_unavailable"
      : !bound
        ? "merchant_verification_required"
        : !enabled
          ? "server_checkout_disabled"
          : !potential.can_start
            ? "method_unavailable"
            : !effective.can_start
              ? "publication_paused"
              : null;
  return {
    publication: publication && {
      revision: publication.revision,
      paused: publication.paused,
      requested_methods: publication.requested_methods,
      max_card_installments: publication.max_card_installments,
      updated_at: publication.updated_at,
    },
    effective_methods: effective.methods,
    available_methods: potential.methods,
    card_installments: effective.card_installments,
    max_available_card_installments: potential.card_installments.at(-1) ?? 1,
    provider: effective.provider,
    environment: effective.test_mode ? "sandbox" : null,
    blocker,
    checked_at: new Date().toISOString(),
  };
}

export function canPublishWebsitePaymentSelection(
  settings: WebsitePaymentSettings,
  selection: WebsitePaymentSelection,
): boolean {
  if (selection.paused) {
    // Pause remains available after a runtime or merchant configuration failure.
    const current = settings.publication;
    return Boolean(
      current &&
      current.requested_methods.join() === selection.requested_methods.join() &&
      current.max_card_installments === selection.max_card_installments,
    );
  }
  return (
    (settings.blocker === null || settings.blocker === "publication_paused") &&
    selection.requested_methods.every((method) =>
      settings.available_methods.includes(method),
    ) &&
    selection.max_card_installments <= settings.max_available_card_installments
  );
}
