import { NextResponse } from "next/server";
import { z } from "zod";
import {
  withManagementAuth,
  errorResponse,
} from "@/app/api/management/_shared";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export const SERVICE_VISUAL_KINDS = [
  "camera_dome",
  "camera_bullet",
  "camera_ptz",
  "alarm",
  "intercom",
  "router",
  "network_switch",
  "cable",
  "lock",
  "server",
  "generic_security",
  "uploaded_image",
  "uploaded_svg",
] as const;

// Content sections are app-owned; keep the shape loosely validated (JSON
// object) — the RPC enforces "must be a JSON object".
const serviceSchema = z
  .object({
    slug: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Invalid slug"),
    name_he: z.string().trim().min(1).max(255),
    name_en: z.string().trim().min(1).max(255),
    short_description_he: z.string().max(1000).optional().nullable(),
    short_description_en: z.string().max(1000).optional().nullable(),
    description_he: z.string().max(20000).optional().nullable(),
    description_en: z.string().max(20000).optional().nullable(),
    visual_kind: z.enum(SERVICE_VISUAL_KINDS).optional(),
    image_url: z.string().trim().max(2000).optional().nullable(),
    sort_order: z.int32().optional(),
    is_active: z.boolean().optional(),
    seo_title_he: z.string().max(255).optional().nullable(),
    seo_title_en: z.string().max(255).optional().nullable(),
    seo_description_he: z.string().max(1000).optional().nullable(),
    seo_description_en: z.string().max(1000).optional().nullable(),
    content: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

const patchSchema = serviceSchema.partial().extend({ id: z.string().uuid() });
const reorderSchema = z
  .object({
    updates: z
      .array(
        z.object({ id: z.string().uuid(), sort_order: z.int32() }).strict(),
      )
      .min(1)
      .max(1000),
  })
  .strict();

async function revalidateServices() {
  revalidatePath("/he/services");
  revalidatePath("/en/services");
  revalidatePath("/he/services/[slug]", "page");
  revalidatePath("/en/services/[slug]", "page");
}

const serviceValidationMessages = new Set([
  "Service payload must be a JSON object",
  "Invalid service id",
  "Slug is required",
  "Invalid slug",
  "Invalid visual kind",
  "Content must be a JSON object",
  "Invalid sort order",
  "Hebrew and English names are required",
]);

function mapRpcError(rpcError: {
  code?: string;
  message?: string;
}): NextResponse {
  console.error("Service write failed:", rpcError.code, rpcError.message);
  if (rpcError.code === "42501") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (rpcError.code === "23505") {
    return NextResponse.json(
      { error: "duplicate_slug", code: "duplicate_slug" },
      { status: 409 },
    );
  }
  if (rpcError.code === "22023") {
    const message = rpcError.message ?? "";
    if (message.includes("Service not found")) {
      return NextResponse.json({ error: "Service not found" }, { status: 404 });
    }
    return NextResponse.json(
      {
        error: serviceValidationMessages.has(message)
          ? message
          : "Invalid input",
        code: "invalid_input",
      },
      { status: 400 },
    );
  }
  return NextResponse.json({ error: "Operation failed" }, { status: 500 });
}

export async function GET(request: Request) {
  const auth = await withManagementAuth(request, "manageCatalog");
  if (!auth.ok) return auth.response;

  const { admin } = auth;
  const { data, error: servicesError } = await admin
    .from("services")
    .select("*")
    .order("sort_order")
    .order("slug");

  if (servicesError) {
    return errorResponse("Unable to load services");
  }

  // Full rows: this GET shapes serve the public Services pages in wave 4 too.
  return NextResponse.json({ services: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await withManagementAuth(request, "manageCatalog");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = serviceSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("Invalid input", 400, parsed.error.flatten());
  }

  return saveService(parsed.data);
}

async function saveService(
  payload: z.infer<typeof serviceSchema> | z.infer<typeof patchSchema>,
  deactivate = false,
) {
  const client = await createServerSupabaseClient();
  const { data: service, error } = await client.rpc("save_managed_service", {
    p_service: payload,
  });
  if (error) return mapRpcError(error);
  if (!service?.id) return errorResponse("Service save unconfirmed", 503);
  await revalidateServices();
  return NextResponse.json(
    deactivate ? { ok: true, deactivated: true } : { service },
  );
}

export async function PATCH(request: Request) {
  const auth = await withManagementAuth(request, "manageCatalog");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const reorder = reorderSchema.safeParse(body);
  if (reorder.success) {
    const client = await createServerSupabaseClient();
    const { error } = await client.rpc("reorder_managed_services", {
      p_updates: reorder.data.updates,
    });
    if (error) return mapRpcError(error);
    await revalidateServices();
    return NextResponse.json({ ok: true });
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success)
    return errorResponse("Invalid input", 400, parsed.error.flatten());
  return saveService(parsed.data);
}

export async function DELETE(request: Request) {
  const auth = await withManagementAuth(request, "manageCatalog");
  if (!auth.ok) return auth.response;
  const id = z
    .string()
    .uuid()
    .safeParse(new URL(request.url).searchParams.get("id"));
  if (!id.success) return errorResponse("Service ID required", 400);
  return saveService({ id: id.data, is_active: false }, true);
}
