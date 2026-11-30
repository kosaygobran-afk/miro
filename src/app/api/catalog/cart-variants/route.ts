import { z } from "zod";
import {
  CART_VARIANT_BATCH_SIZE,
  type CartVariantDetails,
} from "@/features/cart/cart-variant-details";
import type { OutOfStockPolicy } from "@/features/catalog/inventory-types";
import { commerceJson, readCommerceJson } from "@/lib/commerce/http";
import { hasSameOrigin } from "@/lib/request-origin";
import {
  getInventoryDefaults,
  resolveOutOfStockPolicy,
  shouldHideFromPublic,
} from "@/lib/store-data";
import { createPublicServerClient } from "@/lib/supabase/public-server";

const schema = z
  .array(z.tuple([z.guid(), z.guid()]))
  .min(1)
  .max(CART_VARIANT_BATCH_SIZE);

type ProductRow = {
  id: string;
  subcategory_id: string | null;
  out_of_stock_policy: OutOfStockPolicy | null;
  root: { id: string };
  child: { parent_id: string } | null;
  stock: { stock_qty: number | null }[];
  variants: {
    id: string;
    sku: string | null;
    barcode: string | null;
    color_he: string | null;
    color_en: string | null;
    is_default: boolean | null;
  }[];
};

const columns = `
  id, subcategory_id, out_of_stock_policy,
  root:categories!products_category_id_fkey!inner(id),
  child:categories!products_subcategory_id_fkey(parent_id),
  stock:product_variants(stock_qty),
  variants:product_variants!inner(id,sku,barcode,color_he,color_en,is_default)
`;

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) return commerceJson(null, 403);
  const parsed = schema.safeParse(
    await readCommerceJson(request).catch(() => null),
  );
  if (!parsed.success) return commerceJson(null, 400);

  const variantsByProduct = new Map<string, Set<string>>();
  for (const [rawProductId, rawVariantId] of parsed.data) {
    const productId = rawProductId.toLowerCase();
    const variants = variantsByProduct.get(productId) ?? new Set<string>();
    variants.add(rawVariantId.toLowerCase());
    variantsByProduct.set(productId, variants);
  }

  try {
    const signal = AbortSignal.timeout(6000);
    const [result, defaults] = await Promise.all([
      createPublicServerClient()
        .from("products")
        .select(columns)
        .in("id", [...variantsByProduct.keys()])
        .in("variants.id", [
          ...new Set(
            parsed.data.map(([, variantId]) => variantId.toLowerCase()),
          ),
        ])
        .eq("status", "active")
        .eq("root.is_active", true)
        .is("root.parent_id", null)
        .eq("child.is_active", true)
        .or("subcategory_id.is.null,child.not.is.null")
        .eq("stock.is_active", true)
        .eq("variants.is_active", true)
        .abortSignal(signal)
        .overrideTypes<ProductRow[], { merge: false }>(),
      getInventoryDefaults(signal),
    ]);
    if (result.error) return commerceJson(null, 503);

    const variants: CartVariantDetails[] = [];
    for (const row of result.data) {
      if (row.subcategory_id && row.child?.parent_id !== row.root.id) continue;
      const stockQty = row.stock.reduce(
        (total, variant) => total + (variant.stock_qty ?? 0),
        0,
      );
      const policy = resolveOutOfStockPolicy(
        row.out_of_stock_policy ?? "inherit",
        defaults,
      );
      if (shouldHideFromPublic(policy, stockQty)) continue;
      const requested = variantsByProduct.get(row.id);
      for (const variant of row.variants) {
        if (!requested?.has(variant.id)) continue;
        variants.push({
          productId: row.id,
          variantId: variant.id,
          sku: variant.sku,
          barcode: variant.barcode,
          colorHe: variant.color_he,
          colorEn: variant.color_en,
          isDefault: variant.is_default ?? false,
        });
      }
    }
    return commerceJson({ variants });
  } catch {
    return commerceJson(null, 503);
  }
}
