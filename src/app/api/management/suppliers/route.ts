import { NextResponse } from "next/server";
import { z } from "zod";
import {
  withManagementAuth,
  errorResponse,
  mapPostgresError,
} from "@/app/api/management/_shared";

const supplierSchema = z.object({
  id: z.string().uuid().optional(),
  company_name: z.string().min(1).max(255),
  contact_person: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().or(z.literal("")).nullable().optional(),
  notes: z.string().optional().nullable(),
  default_lead_time_days: z.number().int().nonnegative().nullable().optional(),
  currency: z.string().default("ILS"),
  is_active: z.boolean().default(true),
});

export async function GET(request: Request) {
  const auth = await withManagementAuth(request, "manageCatalog");
  if (!auth.ok) return auth.response;

  const { admin } = auth;
  const { data, error } = await admin
    .from("suppliers")
    .select("*")
    .order("company_name");

  if (error) {
    return mapPostgresError(error);
  }

  return NextResponse.json({ suppliers: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await withManagementAuth(request, "manageCatalog");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = supplierSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("Invalid input", 400, parsed.error.flatten());
  }

  const { admin, actor } = auth;
  const { data: supplier, error } = await admin
    .from("suppliers")
    .insert(parsed.data)
    .select()
    .single();

  if (error) {
    return mapPostgresError(error);
  }

  await admin.from("audit_events").insert({
    action: "supplier_created",
    user_id: actor.user.id,
    details: { supplier_id: supplier.id, company_name: supplier.company_name },
    entity_type: "supplier",
    entity_id: supplier.id,
  });

  return NextResponse.json({ supplier });
}

export async function PATCH(request: Request) {
  const auth = await withManagementAuth(request, "manageCatalog");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = supplierSchema
    .partial()
    .extend({
      id: z.string().uuid(),
      currency: z.string().optional(),
      is_active: z.boolean().optional(),
    })
    .refine(({ id, ...changes }) => !!id && Object.keys(changes).length > 0)
    .safeParse(body);
  if (!parsed.success) {
    return errorResponse("Invalid input", 400, parsed.error.flatten());
  }

  const { admin, actor } = auth;
  const { id, ...updateData } = parsed.data;

  const { data: supplier, error } = await admin
    .from("suppliers")
    .update(updateData)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return mapPostgresError(error);
  }

  await admin.from("audit_events").insert({
    action: "supplier_updated",
    user_id: actor.user.id,
    details: { supplier_id: supplier.id, company_name: supplier.company_name },
    entity_type: "supplier",
    entity_id: supplier.id,
  });

  return NextResponse.json({ supplier });
}

export async function DELETE(request: Request) {
  const auth = await withManagementAuth(request, "manageCatalog");
  if (!auth.ok) return auth.response;

  const id = z
    .string()
    .uuid()
    .safeParse(new URL(request.url).searchParams.get("id"));
  if (!id.success) return errorResponse("Supplier ID required", 400);
  const { data: deactivated, error } = await auth.admin.rpc(
    "remove_managed_supplier",
    {
      p_id: id.data,
      p_actor: auth.actor.user.id,
    },
  );
  if (error?.code === "P0002") return errorResponse("Supplier not found", 404);
  if (error) return mapPostgresError(error);
  if (typeof deactivated !== "boolean")
    return errorResponse("Supplier removal unconfirmed", 503);
  return NextResponse.json({ ok: true, deactivated });
}
