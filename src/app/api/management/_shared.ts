import { hasAllowedManagementOrigin } from "@/lib/request-origin";
import { getAuthContext, type AuthContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { can, type Capability } from "@/lib/permissions";
import { NextResponse } from "next/server";
import { getTrustedClientIp } from "@/lib/trusted-ingress";

export type ManagementAuthResult =
  | {
      ok: true;
      actor: AuthContext;
      admin: ReturnType<typeof createAdminClient>;
    }
  | { ok: false; response: NextResponse };

export async function withManagementAuth(
  request: Request,
  capability: Capability,
): Promise<ManagementAuthResult> {
  if (!hasAllowedManagementOrigin(request)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  const actor = await getAuthContext();
  if (!actor || actor.status !== "active") {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  if (!can(actor.role, capability)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  try {
    const admin = createAdminClient();
    return { ok: true, actor, admin };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Management data is unavailable. Please contact the project administrator.",
          code: "management_configuration",
        },
        { status: 503 },
      ),
    };
  }
}

export function errorResponse(
  message: string,
  status: number = 500,
  details?: unknown,
): NextResponse {
  return NextResponse.json(
    details ? { error: message, details } : { error: message },
    { status },
  );
}

/** 429 carries a machine-readable backoff hint for the 1-minute limiter window. */
export function tooManyRequests(): NextResponse {
  return NextResponse.json(
    { error: "Too many requests", code: "rate_limited" },
    { status: 429, headers: { "Retry-After": "60" } },
  );
}

export class ManagementBodyTooLargeError extends Error {
  constructor() {
    super("Management request body is too large.");
    this.name = "ManagementBodyTooLargeError";
  }
}

/** Enforce upload limits while streaming so chunked requests cannot bypass them. */
export async function readBoundedManagementBody(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const declaredLength = request.headers.get("content-length");
  if (
    declaredLength &&
    (!/^\d+$/.test(declaredLength) || Number(declaredLength) > maxBytes)
  )
    throw new ManagementBodyTooLargeError();
  if (!request.body) return new Uint8Array(new ArrayBuffer(0));

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ManagementBodyTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(new ArrayBuffer(size));
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export function mapPostgresError(error: {
  code?: string;
  message?: string;
}): NextResponse {
  const code = error.code;
  if (code === "23505") {
    const msg = error.message ?? "";
    if (msg.includes("product_variants_sku_unique") || msg.includes("sku")) {
      return NextResponse.json({ error: "duplicate_sku" }, { status: 409 });
    }
    if (
      msg.includes("product_variants_barcode_unique") ||
      msg.includes("barcode")
    ) {
      return NextResponse.json({ error: "duplicate_barcode" }, { status: 409 });
    }
    if (msg.includes("product_variants_default_uniq")) {
      return NextResponse.json(
        { error: "duplicate_default_variant" },
        { status: 409 },
      );
    }
    if (msg.includes("suppliers") && msg.includes("company_name")) {
      return NextResponse.json(
        { error: "duplicate_supplier" },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: "Duplicate value" }, { status: 409 });
  }
  if (code === "42501") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (code === "22023") {
    return NextResponse.json(
      { error: "Invalid input", code: "invalid_input" },
      { status: 400 },
    );
  }
  if (code === "23503") {
    return NextResponse.json(
      { error: "Referenced entity not found", code: "referenced_entity" },
      { status: 400 },
    );
  }
  console.error("Management API database error:", error.code, error.message);
  return NextResponse.json({ error: "Operation failed" }, { status: 500 });
}

// Check-constraint violations (23514) from the catalog price contract:
// raw constraint names stay server-side, clients get a safe business message.
export function mapPriceConstraintError(error: {
  code?: string;
  message?: string;
}): NextResponse {
  const message = error.message ?? "";
  console.error("Price constraint violation:", error.code, message);
  if (message.includes("compare_at")) {
    return NextResponse.json(
      { error: "Compare-at price must be greater than the sale price" },
      { status: 400 },
    );
  }
  return NextResponse.json(
    { error: "Price must be greater than 0" },
    { status: 400 },
  );
}

// Per-IP rate limiting for management endpoints (tiered: 60/min, 300/hour)
export async function checkManagementRateLimit(
  admin: ReturnType<typeof createAdminClient>,
  ip: string,
  actorId?: string,
): Promise<"ok" | "limited" | "error"> {
  const buckets = actorId
    ? [
        {
          key: `mgmt:read:actor:1m:${actorId}`,
          limit: 60,
          window: "1 minute",
        },
        {
          key: `mgmt:read:actor:1h:${actorId}`,
          limit: 300,
          window: "1 hour",
        },
      ]
    : [
        { key: `mgmt:read:ip:1m:${ip}`, limit: 60, window: "1 minute" },
        { key: `mgmt:read:ip:1h:${ip}`, limit: 300, window: "1 hour" },
      ];
  // The independent windows both apply to every attempt. Checking them in one
  // wave avoids an extra database round trip before each management read.
  const results = await Promise.all(
    buckets.map((bucket) =>
      admin.rpc("check_rate_limit", {
        p_key: bucket.key,
        p_limit: bucket.limit,
        p_window: bucket.window,
      }),
    ),
  );
  for (const { data: allowed, error } of results) {
    if (error) {
      console.error("check_rate_limit failed:", error.code, error.message);
      return "error";
    }
    if (allowed !== true) return "limited";
  }
  return "ok";
}

export function getClientIp(request: Request): string {
  return getTrustedClientIp(request);
}
