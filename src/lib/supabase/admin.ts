import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseFetch, supabaseFetchFast } from "./fetch";

let adminClient: SupabaseClient | null = null;
let fastAdminClient: SupabaseClient | null = null;

function createPrivateClient(fetcher: typeof fetch): SupabaseClient {
  const privateKey = process.env.SUPABASE_SECRET_KEY;
  if (!privateKey) {
    throw new Error("A Supabase private server key is not configured.");
  }

  if (!/^(sb_secret_|eyJ)/.test(privateKey)) {
    throw new Error("The Supabase server key has an invalid format.");
  }

  if (
    privateKey.startsWith("sb_publishable_") ||
    privateKey === process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    privateKey === process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    throw new Error(
      "The Supabase server key must be private, not a public API key.",
    );
  }

  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, privateKey, {
    global: { fetch: fetcher },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function createAdminClient(signal?: AbortSignal): SupabaseClient {
  // Storage uploads have no per-call abort option in this SDK. An operation
  // scoped client adds its deadline through the same shared transport.
  if (signal)
    return createPrivateClient((input, init) => {
      const requestSignal =
        init?.signal ?? (input instanceof Request ? input.signal : undefined);
      return supabaseFetch(input, {
        ...init,
        signal: requestSignal
          ? AbortSignal.any([signal, requestSignal])
          : signal,
      });
    });
  if (adminClient) return adminClient;
  adminClient = createPrivateClient(supabaseFetch);
  return adminClient;
}

/** Fast service-role client for non-critical analytics and limiter reads. */
export function createFastAdminClient(): SupabaseClient {
  if (fastAdminClient) return fastAdminClient;
  fastAdminClient = createPrivateClient(supabaseFetchFast);
  return fastAdminClient;
}

export function getAdminClient(): SupabaseClient {
  if (!adminClient) {
    return createAdminClient();
  }
  return adminClient;
}
