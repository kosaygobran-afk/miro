export const CART_VARIANT_BATCH_SIZE = 60;

export type CartVariantIdentity = [productId: string, variantId: string];

export type CartVariantDetails = {
  productId: string;
  variantId: string;
  sku: string | null;
  barcode: string | null;
  colorHe: string | null;
  colorEn: string | null;
  isDefault: boolean;
};

export function cartVariantKey(productId: string, variantId: string) {
  return `${productId.toLowerCase()}:${variantId.toLowerCase()}`;
}
