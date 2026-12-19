import { NextResponse } from "next/server";
import { railItemSchema, railItemPatch, railMove } from "../_schemas";
import {
  withManagementAuth,
  errorResponse,
  mapPostgresError,
} from "@/app/api/management/_shared";
import { revalidatePath } from "next/cache";

async function revalidateStorefront() {
  revalidatePath("/he");
  revalidatePath("/en");
  revalidatePath("/he/store/[category]", "page");
  revalidatePath("/en/store/[category]", "page");
  revalidatePath("/he/store/[category]/[slug]", "page");
  revalidatePath("/en/store/[category]/[slug]", "page");
}

export async function GET(request: Request) {
  const auth = await withManagementAuth(request, "manageCatalog");
  if (!auth.ok) return auth.response;

  const { admin } = auth;
  const { data, error } = await admin
    .from("storefront_rail_items")
    .select(
      `
      *,
      products (
        id, slug, name_he, name_en, price, image_url, status
      )
    `,
    )
    .order("sort_order")
    .order("id");

  if (error) {
    return errorResponse("Unable to load storefront rail items");
  }

  return NextResponse.json({ railItems: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await withManagementAuth(request, "manageCatalog");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = railItemSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("Invalid input", 400, parsed.error.flatten());
  }

  const { admin, actor } = auth;
  const { data: railItem, error: railItemError } = await admin
    .from("storefront_rail_items")
    .insert({
      ...parsed.data,
      created_by: actor.user.id,
    })
    .select()
    .single();

  if (railItemError) {
    return mapPostgresError(railItemError);
  }

  await admin.from("audit_events").insert({
    action: "rail_item_created",
    user_id: actor.user.id,
    details: { rail_item_id: railItem.id, product_id: railItem.product_id },
    entity_type: "storefront_rail_item",
    entity_id: railItem.id,
  });

  await revalidateStorefront();

  return NextResponse.json({ railItem });
}

export async function PATCH(request: Request) {
  const auth = await withManagementAuth(request, "manageCatalog");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  if (body && typeof body === "object" && "order" in body) {
    const move = railMove.safeParse(body);
    if (!move.success) return errorResponse("Invalid move", 400);
    const { data, error } = await auth.admin.rpc("move_storefront_rail_item", {
      p_actor: auth.actor.user.id,
      p_order: move.data.order,
      p_first: move.data.first,
    });
    if (error?.code === "PT409")
      return errorResponse("Rail order changed", 409);
    if (error) return mapPostgresError(error);
    if (data !== true) return errorResponse("Move unconfirmed", 503);
    await revalidateStorefront();
    return NextResponse.json({ ok: true });
  }
  const parsed = railItemPatch.safeParse(body);
  if (!parsed.success) {
    return errorResponse("Invalid input", 400, parsed.error.flatten());
  }

  const { admin, actor } = auth;
  const { id, ...updateData } = parsed.data;

  const { data: railItem, error: railItemError } = await admin
    .from("storefront_rail_items")
    .update(updateData)
    .eq("id", id)
    .select()
    .single();

  if (railItemError) {
    return mapPostgresError(railItemError);
  }

  await admin.from("audit_events").insert({
    action: "rail_item_updated",
    user_id: actor.user.id,
    details: { rail_item_id: railItem.id, product_id: railItem.product_id },
    entity_type: "storefront_rail_item",
    entity_id: railItem.id,
  });

  await revalidateStorefront();

  return NextResponse.json({ railItem });
}

export async function DELETE(request: Request) {
  const auth = await withManagementAuth(request, "manageCatalog");
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return errorResponse("Rail item ID required", 400);
  }

  const { admin, actor } = auth;

  // Get the rail item first for audit
  const { data: existing } = await admin
    .from("storefront_rail_items")
    .select("product_id")
    .eq("id", id)
    .single();

  const { error: deleteError } = await admin
    .from("storefront_rail_items")
    .delete()
    .eq("id", id);

  if (deleteError) {
    return mapPostgresError(deleteError);
  }

  await admin.from("audit_events").insert({
    action: "rail_item_deleted",
    user_id: actor.user.id,
    details: { rail_item_id: id, product_id: existing?.product_id },
    entity_type: "storefront_rail_item",
    entity_id: id,
  });

  await revalidateStorefront();

  return NextResponse.json({ ok: true });
}
