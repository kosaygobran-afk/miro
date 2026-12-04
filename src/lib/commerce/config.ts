import "server-only";
import { createHash } from "node:crypto";
import { CommerceError } from "./http";
import { createMockPaymentGateway } from "./payments/mock";
import { createPayPlusGateway, loadPayPlusConfig } from "./payments/payplus";
import { unconfiguredCapabilities } from "./payments";

export type PaymentProviderId = "payplus" | "mock";

function selectedProvider(env: NodeJS.ProcessEnv): PaymentProviderId {
  const raw = (env.COMMERCE_PAYMENT_PROVIDER ?? "payplus").trim().toLowerCase();
  if (raw === "payplus" || raw === "mock") return raw;
  throw new CommerceError("payment_provider_not_configured", 503);
}

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
type MockRuntimeState = {
  origin: string;
  databaseUrl: string;
  webhookSecret: string;
  gateway: ReturnType<typeof createMockPaymentGateway>;
};
const localRuntime = globalThis as typeof globalThis & {
  miroMockPaymentRuntime?: MockRuntimeState;
};

function appOrigin(env: NodeJS.ProcessEnv, provider: PaymentProviderId) {
  try {
    const url = new URL(env.COMMERCE_APP_ORIGIN ?? "");
    if (
      (url.protocol === "https:" ||
        (provider === "mock" && url.protocol === "http:")) &&
      (provider !== "mock" || loopbackHosts.has(url.hostname)) &&
      !url.username &&
      !url.password &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash
    )
      return url.origin;
  } catch {
    // Invalid configuration is handled below.
  }
  throw new CommerceError("payment_configuration_invalid", 503);
}

function mockGateway(env: NodeJS.ProcessEnv, origin: string) {
  if (env.COMMERCE_MOCK_PAYMENTS_ENABLED !== "true")
    throw new CommerceError("payment_provider_not_configured", 503);
  const webhookSecret = env.COMMERCE_MOCK_WEBHOOK_SECRET;
  const databaseUrl = env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  let isLocalDatabase = false;
  try {
    const url = new URL(databaseUrl);
    isLocalDatabase =
      ["http:", "https:"].includes(url.protocol) &&
      loopbackHosts.has(url.hostname);
  } catch {
    // An invalid database URL cannot enable the local rehearsal.
  }
  if (!webhookSecret || webhookSecret.trim().length < 32 || !isLocalDatabase)
    throw new CommerceError("payment_configuration_invalid", 503);

  // Next can bundle each route independently. Share one local provider across
  // the start, notification and reconciliation handlers within this process.
  const existing = localRuntime.miroMockPaymentRuntime;
  if (
    existing?.origin === origin &&
    existing.databaseUrl === databaseUrl &&
    existing.webhookSecret === webhookSecret
  )
    return existing.gateway;

  const gateway = createMockPaymentGateway({ webhookSecret });
  localRuntime.miroMockPaymentRuntime = {
    origin,
    databaseUrl,
    webhookSecret,
    gateway,
  };
  return gateway;
}

/** Only server configuration enables collection. Business identity is separate. */
export function loadCommerceRuntime(env: NodeJS.ProcessEnv = process.env) {
  if (env.COMMERCE_GATEWAY_ENABLED !== "true")
    throw new CommerceError("payment_provider_not_configured", 503);
  const provider = selectedProvider(env);
  if (
    provider === "mock" &&
    (env.NODE_ENV === "production" || env.VERCEL === "1")
  )
    throw new CommerceError("mock_provider_not_allowed", 503);
  const origin = appOrigin(env, provider);

  if (provider === "mock") {
    const gateway = mockGateway(env, origin);
    const merchantRef = createHash("sha256")
      .update("mock:sandbox:mock-merchant")
      .digest("hex");
    return {
      gateway,
      provider,
      webhookPath: `/api/commerce/webhooks/${provider}`,
      environment: "sandbox" as const,
      merchantRef,
      providerMerchantId: "mock-merchant",
      origin,
    };
  }

  const config = loadPayPlusConfig(env);
  if (
    config.environment === "production" &&
    env.COMMERCE_PRODUCTION_APPROVED !== "true"
  )
    throw new CommerceError("production_collection_not_approved", 503);
  // The independent issuer is currently draft-only. A switch must never let
  // live customers pay before the approved document process is implemented.
  if (config.environment === "production")
    throw new CommerceError("document_process_not_ready", 503);
  const gateway = createPayPlusGateway({ config });
  const merchantRef = createHash("sha256")
    .update(`payplus:${config.environment}:${config.paymentPageUid}`)
    .digest("hex");
  return {
    gateway,
    provider,
    webhookPath: `/api/commerce/webhooks/${provider}`,
    environment: config.environment,
    merchantRef,
    providerMerchantId: config.paymentPageUid,
    origin,
  };
}

export type CommerceReadinessState = "ready" | "blocked" | "unverified";

export interface CommerceReadinessCheck {
  key: string;
  state: CommerceReadinessState;
}

function check(
  key: string,
  passed: boolean,
  state: CommerceReadinessState = "blocked",
): CommerceReadinessCheck {
  return { key, state: passed ? "ready" : state };
}

export function commerceReadiness(env: NodeJS.ProcessEnv = process.env) {
  let provider: PaymentProviderId | null = null;
  let validOrigin = false;
  try {
    provider = selectedProvider(env);
    appOrigin(env, provider);
    validOrigin = true;
  } catch {
    // The blocking runtime error is reported below.
  }
  const publicCheckoutEnabled = env.COMMERCE_PUBLIC_CHECKOUT_ENABLED === "true";
  const productionApproved = env.COMMERCE_PRODUCTION_APPROVED === "true";
  const checks: CommerceReadinessCheck[] = [
    check("gateway_enabled", env.COMMERCE_GATEWAY_ENABLED === "true"),
    check("app_origin", validOrigin),
    check("public_checkout_enabled", publicCheckoutEnabled),
    check("production_approved", productionApproved, "unverified"),
    check("fiscal_issuance_approved", false, "unverified"),
  ];
  try {
    const runtime = loadCommerceRuntime(env);
    return {
      provider: runtime.provider,
      environment: runtime.environment,
      configured: true,
      verification:
        runtime.provider === "mock"
          ? "mock_only"
          : "sandbox_verification_required",
      capabilities: runtime.gateway.capabilities,
      limits: runtime.gateway.limits,
      official_issuance_enabled: false,
      public_checkout_enabled: publicCheckoutEnabled,
      production_approved: productionApproved,
      fiscal_approved: false,
      checks: [...checks, check("provider_configuration", true)],
    };
  } catch (error) {
    const code =
      error instanceof CommerceError
        ? error.code
        : "payment_configuration_invalid";
    return {
      provider,
      environment: null,
      configured: false,
      verification: "not_configured",
      capabilities: unconfiguredCapabilities(),
      limits: null,
      official_issuance_enabled: false,
      public_checkout_enabled: publicCheckoutEnabled,
      production_approved: productionApproved,
      fiscal_approved: false,
      checks: [
        ...checks,
        { key: `blocked_${code}`, state: "blocked" as const },
      ],
    };
  }
}
