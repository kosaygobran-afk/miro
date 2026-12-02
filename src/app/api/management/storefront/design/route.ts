import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { PUBLIC_STOREFRONT_DESIGN_TAG } from "@/lib/public-presentation-cache";
import { z } from "zod";
import {
  withManagementAuth,
  errorResponse,
  mapPostgresError,
} from "@/app/api/management/_shared";
import {
  DEFAULT_RAIL_IDLE_SECONDS,
  storefrontDesignSchema,
} from "@/lib/storefront-design";
import { createServerSupabaseClient } from "@/lib/supabase/server";
export async function GET(request: Request) {
  const auth = await withManagementAuth(request, "manageCatalog");
  if (!auth.ok) return auth.response;
  const { data, error } = await auth.admin
    .from("business_settings")
    .select()
    .eq("key", "storefront_design")
    .maybeSingle();
  if (error) return mapPostgresError(error);
  const parsed = storefrontDesignSchema.safeParse(
    data
      ? {
          ...data.value,
          railIdleSeconds:
            data.rail_idle_seconds_precise ??
            data.rail_idle_seconds ??
            DEFAULT_RAIL_IDLE_SECONDS,
          brands: {
            ...data.value?.brands,
            darkLogoBackground: data.dark_logo_background ?? "theme",
          },
        }
      : undefined,
  );
  if (!parsed.success)
    return errorResponse(
      "Store design configuration is unavailable. Apply the storefront design migration.",
      503,
    );
  return NextResponse.json({
    design: parsed.data,
    revision: data!.updated_at,
    editable: auth.actor.role === "ceo",
  });
}
export async function PUT(request: Request) {
  const auth = await withManagementAuth(request, "manageSettings");
  if (!auth.ok) return auth.response;
  const parsed = z
    .object({
      design: storefrontDesignSchema,
      revision: z.string().datetime({ offset: true }),
    })
    .strict()
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return errorResponse(
      "Invalid design configuration",
      400,
      parsed.error.flatten(),
    );
  const client = await createServerSupabaseClient();
  const {
    railIdleSeconds,
    brands: brandSettings,
    ...design
  } = parsed.data.design;
  const { darkLogoBackground, ...brands } = brandSettings;
  const args = {
    p_value: { ...design, brands },
    p_revision: parsed.data.revision,
  };
  const railArgs = {
    ...args,
    p_dark_logo_background: darkLogoBackground ?? null,
    p_rail_idle_seconds: railIdleSeconds,
  };
  let result = null;
  if (railIdleSeconds !== undefined) {
    result = await client.rpc(
      "update_storefront_design_with_fractional_rail_settings",
      railArgs,
    );
    if (result.error?.code === "PGRST202" && Number.isInteger(railIdleSeconds))
      result = await client.rpc(
        "update_storefront_design_with_rail_settings",
        railArgs,
      );
  }
  if (
    result?.error?.code === "PGRST202" &&
    railIdleSeconds !== DEFAULT_RAIL_IDLE_SECONDS
  )
    return errorResponse(
      "Apply the rail idle delay migration before publishing this option.",
      503,
    );
  if (!result || result.error?.code === "PGRST202") {
    result = darkLogoBackground
      ? await client.rpc("update_storefront_design_with_brand_background", {
          ...args,
          p_dark_logo_background: darkLogoBackground,
        })
      : await client.rpc("update_storefront_design", args);
  }
  if (darkLogoBackground && result.error?.code === "PGRST202") {
    if (darkLogoBackground === "white")
      return errorResponse(
        "Apply the brand logo background migration before publishing this option.",
        503,
      );
    result = await client.rpc("update_storefront_design", args);
  }
  const { data, error } = result;
  if (error?.code === "PT409" || error?.code === "40001")
    return errorResponse(
      "Someone else changed this design. Reload before saving.",
      409,
    );
  if (error) return mapPostgresError(error);
  revalidateTag(PUBLIC_STOREFRONT_DESIGN_TAG, { expire: 0 });
  revalidatePath("/he", "layout");
  revalidatePath("/en", "layout");
  return NextResponse.json({ design: parsed.data.design, revision: data });
}
