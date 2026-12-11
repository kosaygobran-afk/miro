import "server-only";
import {
  renderTransactionalEmail,
  type RenderedEmail,
  type TransactionalEmail,
} from "./templates";

export interface EmailMessage extends RenderedEmail {
  to: string;
  eventKey?: string;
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
  const sent = new Map<string, string>();
  let sequence = 0;
  const transport: EmailTransport = {
    provider: "mock",
    async send(message) {
      if (!message.to.includes("@"))
        throw new Error("A valid recipient address is required");
      const key = message.eventKey;
      const prior = key && sent.get(key);
      if (prior) return { id: prior };
      const id = `mock-email-${++sequence}`;
      messages.push({ ...message });
      if (messages.length > 100) messages.shift();
      if (key) {
        sent.set(key, id);
        if (sent.size > 100) sent.delete(sent.keys().next().value!);
      }
      return { id };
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
  const runtime = globalThis as typeof globalThis & {
    miroMockEmail?: ReturnType<typeof createMockEmailTransport>;
  };
  return (runtime.miroMockEmail ??= createMockEmailTransport());
}

export function mockEmailEnabled(env: NodeJS.ProcessEnv = process.env) {
  return (
    env.NODE_ENV !== "production" &&
    env.EMAIL_DELIVERY_ENABLED === "true" &&
    env.EMAIL_PROVIDER === "mock"
  );
}

/** Capture a synthetic event after its application operation succeeds. */
export async function deliverMockEmail(
  to: string,
  email: TransactionalEmail,
  eventKey?: string,
  env: NodeJS.ProcessEnv = process.env,
) {
  if (!mockEmailEnabled(env) || !/^[^\s@]+@[^\s@]+\.(test|invalid)$/i.test(to))
    return null;
  try {
    return await loadEmailTransport(env).transport.send({
      to,
      ...renderTransactionalEmail(email),
      eventKey,
    });
  } catch {
    // Mock capture is independent of the result already recorded by the app.
    return null;
  }
}
