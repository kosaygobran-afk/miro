import "server-only";
import type { AppRole } from "@/lib/roles";
import { loadCommerceRuntime } from "./config";

const hostedMethods = ["credit_card", "bit"] as const;
export type HostedMethod = (typeof hostedMethods)[number];
export const MAX_CARD_INSTALLMENTS = 24;

export type PaymentCollection = {
  can_start: boolean;
  methods: HostedMethod[];
  card_installments: number[];
  provider: "PayPlus" | "MIRO test" | null;
  test_mode: "mock" | "sandbox" | null;
  reason: "available" | "unavailable" | "closed";
};

type Runtime = ReturnType<typeof loadCommerceRuntime>;
type CollectionContext = {
  channel: "website" | "pos";
  role: AppRole | null;
  closed?: boolean;
};

export function resolvePaymentPolicy(
  runtime: Runtime | null,
  { channel, role, closed }: CollectionContext,
  publicCheckoutEnabled: boolean,
): PaymentCollection {
  const provider = runtime
    ? runtime.provider === "mock"
      ? "MIRO test"
      : "PayPlus"
    : null;
  const test_mode =
    runtime?.provider === "mock"
      ? "mock"
      : runtime?.environment === "sandbox"
        ? "sandbox"
        : null;
  const unavailable: PaymentCollection = {
    can_start: false,
    methods: [],
    card_installments: [],
    provider,
    test_mode,
    reason: closed ? "closed" : "unavailable",
  };
  if (closed || !runtime) return unavailable;
  // The loopback mock is isolated by loadCommerceRuntime. Website use of a
  // merchant runtime awaits a bound publication and channel verification.
  if (
    channel === "website" &&
    (!publicCheckoutEnabled ||
      (role !== null && role !== "customer") ||
      runtime.provider !== "mock" ||
      runtime.environment !== "sandbox")
  )
    return unavailable;

  const { capabilities, limits } = runtime.gateway;
  if (!limits.currencies.includes("ILS")) return unavailable;
  const methods = hostedMethods.filter(
    (method) =>
      limits.methods.includes(method) &&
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
        count <= Math.min(MAX_CARD_INSTALLMENTS, bounds.max);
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

export function getPaymentPolicy(
  context: CollectionContext,
  env: NodeJS.ProcessEnv = process.env,
): PaymentCollection {
  let runtime: Runtime | null = null;
  try {
    runtime = loadCommerceRuntime(env);
  } catch {
    // Status and request checkout stay available when configuration is absent.
  }
  return resolvePaymentPolicy(
    runtime,
    context,
    env.COMMERCE_PUBLIC_CHECKOUT_ENABLED === "true",
  );
}
