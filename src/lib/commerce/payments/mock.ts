import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  assertAmountMinor,
  ProviderProtocolError,
  unconfiguredCapabilities,
  type PaymentCapabilities,
  type PaymentGateway,
  type PaymentLimits,
  type PaymentState,
  type RefundSnapshot,
} from "./index";

/**
 * Deterministic provider used only by local tests and sandbox rehearsals.
 * It performs no network I/O, never collects money and is rejected in
 * production by the runtime loader.
 */
export interface MockPaymentOptions {
  webhookSecret: string;
}

export function mockCapabilities(): PaymentCapabilities {
  const capabilities = unconfiguredCapabilities();
  return {
    ...capabilities,
    hostedCard: "enabled",
    bit: "enabled",
    installments: "enabled",
    partialRefund: "enabled",
  };
}

export function mockLimits(): PaymentLimits {
  return {
    currencies: ["ILS"],
    methods: ["credit_card", "bit"],
    installments: { method: "credit_card", min: 2, max: 12 },
    hostedSessionCancellation: "enabled",
  };
}

type MockPaymentState = Extract<
  PaymentState,
  "pending" | "authorized" | "captured" | "declined" | "cancelled"
>;

const transitions: Record<MockPaymentState, readonly MockPaymentState[]> = {
  pending: ["pending", "authorized", "captured", "declined", "cancelled"],
  authorized: ["authorized", "captured", "cancelled"],
  captured: ["captured"],
  declined: ["declined"],
  cancelled: ["cancelled"],
};

function isMockPaymentState(value: unknown): value is MockPaymentState {
  return typeof value === "string" && Object.hasOwn(transitions, value);
}

export function createMockPaymentGateway({
  webhookSecret,
}: MockPaymentOptions): PaymentGateway {
  const sessions = new Map<
    string,
    {
      amountMinor: number;
      method: string;
      installments?: number;
      hostedUrl: string;
      state: MockPaymentState;
    }
  >();
  const refunds = new Map<
    string,
    RefundSnapshot & { transactionId: string; refundId: string }
  >();

  const gateway: PaymentGateway = {
    provider: "mock",
    capabilities: mockCapabilities(),
    limits: mockLimits(),

    async createHostedSession(input) {
      assertAmountMinor(input.amountMinor);
      if (input.currency !== "ILS")
        throw new ProviderProtocolError("Mock provider supports ILS only");
      if (input.method !== "credit_card" && input.method !== "bit")
        throw new ProviderProtocolError("Unsupported mock payment method");
      if (
        input.installments !== undefined &&
        (input.method !== "credit_card" ||
          !Number.isInteger(input.installments) ||
          input.installments < 2 ||
          input.installments > 12)
      )
        throw new ProviderProtocolError("Unsupported mock installments");
      const existing = sessions.get(input.attemptId);
      if (
        existing &&
        (existing.amountMinor !== input.amountMinor ||
          existing.method !== input.method ||
          existing.installments !== input.installments ||
          existing.hostedUrl !== input.successUrl)
      )
        throw new ProviderProtocolError("Mock session details conflict");
      if (!existing)
        sessions.set(input.attemptId, {
          amountMinor: input.amountMinor,
          method: input.method,
          installments: input.installments,
          hostedUrl: input.successUrl,
          state: "pending",
        });
      return {
        providerRequestId: `mock-request-${input.attemptId}`,
        hostedUrl: input.successUrl,
      };
    },

    async queryPayment(input) {
      const attemptId =
        input.attemptReference ??
        (input.providerRequestId?.startsWith("mock-request-")
          ? input.providerRequestId.slice("mock-request-".length)
          : input.providerTransactionId?.startsWith("mock-txn-")
            ? input.providerTransactionId.slice("mock-txn-".length)
            : null);
      const session = attemptId && sessions.get(attemptId);
      if (!attemptId || !session) {
        return {
          state: "unknown",
          transactionKind: "unknown",
          amountMinor: null,
          currency: null,
          transactionId: null,
          attemptReference: null,
          merchantReference: null,
        };
      }
      return {
        state: session.state,
        transactionKind:
          session.state === "authorized" ? "authorization" : "charge",
        amountMinor: session.amountMinor,
        currency: "ILS",
        transactionId: `mock-txn-${attemptId}`,
        attemptReference: attemptId,
        merchantReference: "mock-merchant",
      };
    },

    async cancelHostedSession(input) {
      if (!input.providerRequestId.startsWith("mock-request-"))
        return { state: "unknown" };
      const session = sessions.get(
        input.providerRequestId.slice("mock-request-".length),
      );
      if (!session || !transitions[session.state].includes("cancelled"))
        return { state: "unknown" };
      session.state = "cancelled";
      return { state: "disabled" };
    },

    verifyNotification(rawBody, headers) {
      const supplied = headers.get("x-mock-signature") ?? "";
      const expected = createHmac("sha256", webhookSecret)
        .update(rawBody)
        .digest("hex");
      const suppliedBytes = Buffer.from(supplied, "utf8");
      const expectedBytes = Buffer.from(expected, "utf8");
      if (
        suppliedBytes.length !== expectedBytes.length ||
        !timingSafeEqual(suppliedBytes, expectedBytes)
      )
        throw new ProviderProtocolError("Invalid mock signature");
      let body: unknown;
      try {
        body = JSON.parse(rawBody);
      } catch {
        throw new ProviderProtocolError("Invalid mock notification");
      }
      if (body === null || typeof body !== "object" || Array.isArray(body))
        throw new ProviderProtocolError("Invalid mock notification");
      const { attempt_reference: attemptId, state } = body as Record<
        string,
        unknown
      >;
      const session =
        typeof attemptId === "string" ? sessions.get(attemptId) : undefined;
      if (
        typeof attemptId !== "string" ||
        !session ||
        !isMockPaymentState(state) ||
        !transitions[session.state].includes(state)
      )
        throw new ProviderProtocolError("Invalid mock notification");
      session.state = state;
      return {
        providerRequestId: `mock-request-${attemptId}`,
        providerTransactionId: `mock-txn-${attemptId}`,
        attemptReference: attemptId,
        fingerprint: createHash("sha256").update(rawBody).digest("hex"),
      };
    },

    async refund(input) {
      assertAmountMinor(input.amountMinor);
      const existing = refunds.get(input.effectKey);
      if (existing) {
        if (
          existing.amountMinor !== input.amountMinor ||
          existing.transactionId !== input.transactionId
        )
          throw new ProviderProtocolError("Mock refund details conflict");
        return {
          state: "verified",
          providerTransactionId: existing.refundId,
          amountMinor: input.amountMinor,
        };
      }
      const refundId = `mock-refund-${createHash("sha256").update(input.effectKey).digest("hex")}`;
      refunds.set(input.effectKey, {
        state: "succeeded",
        transactionKind: "refund",
        amountMinor: input.amountMinor,
        currency: "ILS",
        refundId,
        requestReference: input.effectKey,
        merchantReference: "mock-merchant",
        transactionId: input.transactionId,
      });
      return {
        state: "verified",
        providerTransactionId: refundId,
        amountMinor: input.amountMinor,
      };
    },

    async queryRefund(input) {
      const snapshot = refunds.get(input.effectKey);
      if (snapshot) return snapshot;
      return {
        state: "unknown",
        transactionKind: "unknown",
        amountMinor: null,
        currency: null,
        refundId: null,
        requestReference: input.effectKey,
        merchantReference: null,
      };
    },
  };
  return gateway;
}
