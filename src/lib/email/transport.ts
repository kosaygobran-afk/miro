import "server-only";
import type { RenderedEmail } from "./templates";

export interface EmailMessage extends RenderedEmail {
  to: string;
}

export interface EmailTransport {
  readonly provider: "mock";
  send(message: EmailMessage): Promise<{ id: string }>;
}

/**
 * Deterministic local transport. It keeps messages in memory, never opens a
 * network connection and is rejected in production by the runtime loader.
 */
export function createMockEmailTransport() {
  const messages: EmailMessage[] = [];
  let sequence = 0;
  const transport: EmailTransport = {
    provider: "mock",
    async send(message) {
      if (!message.to.includes("@"))
        throw new Error("A valid recipient address is required");
      messages.push({ ...message });
      sequence += 1;
      return { id: `mock-email-${sequence}` };
    },
  };
  return { transport, messages };
}

/**
 * Email delivery stays disabled until the owner approves a real provider.
 * The mock is available only for local tests and never in production.
 */
export function loadEmailTransport(env: NodeJS.ProcessEnv = process.env) {
  if (env.EMAIL_DELIVERY_ENABLED !== "true")
    throw new Error("email_delivery_not_configured");
  if (env.EMAIL_PROVIDER !== "mock")
    throw new Error("email_provider_not_configured");
  if (env.NODE_ENV === "production")
    throw new Error("mock_email_provider_not_allowed");
  return createMockEmailTransport();
}
