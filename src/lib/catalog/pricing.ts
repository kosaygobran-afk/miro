import type { ProductVariant } from "@/features/catalog/product-data";
import { percentageAmount, toAgorot } from "../commerce/money";

export function priceBeforeVat(
  gross: number | null,
  vatRate: number | undefined,
): number | null {
  if (gross === null || vatRate === undefined) return null;
  return Math.round((gross / (1 + vatRate / 100)) * 100) / 100;
}

export type PricingInputs = {
  /** Base product price (from product.price) */
  basePrice: number | null;
  /** Product variants */
  variants: ProductVariant[];
  /** Currently selected variant ID (optional) */
  selectedVariantId: string | null;
  /** Default variant ID (if known, otherwise computed) */
  defaultVariantId: string | null;
  /** Role-based price override (e.g., from product_prices table) */
  roleOverride: number | null;
  /** Explicit variant override for testing/simulation */
  variantOverride: number | null;
  /** Public promotion (percent or fixed discount) - optional */
  publicPromotion?: PublicPromotion | null;
};

export type PublicPromotion = {
  type: "percent" | "fixed" | "final_price";
  value: number;
  compareAtPrice: number | null;
};

export type PricingResult = {
  /** The effective price to display */
  effectivePrice: number | null;
  /** The variant that determines the effective price (or null if base) */
  pricingVariant: ProductVariant | null;
  /** Whether a role override was applied */
  hasRoleOverride: boolean;
  /** Whether a variant override was applied */
  hasVariantOverride: boolean;
  /** Whether the effective price comes from a variant (vs base product) */
  isVariantPrice: boolean;
  /** Public promotion applied (if any) */
  publicPromotion: PublicPromotion | null;
  /** The compare-at price for display (strikethrough) */
  compareAtPrice: number | null;
};

/**
 * Normalize a price value to a valid number or null.
 * Accepts number, string, null, undefined.
 * Returns null for non-positive or non-finite values.
 */
export function normalizePrice(
  value: number | string | null | undefined,
): number | null {
  if (value === null || value === undefined) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
}

/**
 * Return a display-safe whole-number discount percentage.
 * Invalid, non-discount, and implausibly large discounts are not surfaced.
 */
export function getDiscountPercent(
  compareAtPrice: number | null,
  effectivePrice: number | null,
): number | null {
  if (
    compareAtPrice === null ||
    effectivePrice === null ||
    compareAtPrice <= 0 ||
    effectivePrice < 0 ||
    compareAtPrice <= effectivePrice
  ) {
    return null;
  }

  const percent = Math.round(
    ((compareAtPrice - effectivePrice) / compareAtPrice) * 100,
  );
  return percent > 0 && percent <= 95 ? percent : null;
}

/**
 * Find the default variant from a list of variants.
 * Priority: explicit defaultVariantId > isDefault flag > first variant with price > first variant
 */
export function getDefaultVariant(
  variants: ProductVariant[],
  defaultVariantId: string | null,
): ProductVariant | null {
  if (defaultVariantId) {
    const explicit = variants.find((v) => v.id === defaultVariantId);
    if (explicit) return explicit;
  }
  return (
    variants.find((v) => v.isDefault) ??
    variants.find((v) => v.price !== null) ??
    variants[0] ??
    null
  );
}

/**
 * Centralized pricing resolver.
 * Computes the effective display price based on explicit inputs.
 *
 * Priority order (highest to lowest):
 * 1. variantOverride (explicit test/simulation override)
 * 2. Selected variant's price, or default variant only without a selection
 * 3. roleOverride (role-based product fallback from product_prices)
 * 4. No sibling/default price fallback when a variant is selected
 * 5. Base product price
 *
 * After the base effective price is determined, public promotions are applied:
 * - percent: effectivePrice = basePrice * (1 - value/100)
 * - fixed: effectivePrice = basePrice - value
 * - final_price: effectivePrice = value
 *
 * @param inputs - Explicit pricing inputs
 * @returns PricingResult with effective price and metadata
 */
export function resolvePrice(inputs: PricingInputs): PricingResult {
  const {
    basePrice,
    variants,
    selectedVariantId,
    defaultVariantId,
    roleOverride,
    variantOverride,
    publicPromotion,
  } = inputs;

  // 1. Explicit variant override (for testing/simulation)
  if (variantOverride !== null) {
    const baseResult = {
      effectivePrice: variantOverride,
      pricingVariant: null,
      hasRoleOverride: false,
      hasVariantOverride: true,
      isVariantPrice: true,
      publicPromotion: null,
      compareAtPrice: null,
    };
    return applyPublicPromotion(baseResult, publicPromotion);
  }

  // Explicit selection never inherits the price of a different/default sibling.
  const pricingVariant = selectedVariantId
    ? (variants.find((variant) => variant.id === selectedVariantId) ?? null)
    : getDefaultVariant(variants, defaultVariantId);
  if (pricingVariant?.price !== null && pricingVariant?.price !== undefined) {
    return applyPublicPromotion(
      {
        effectivePrice: pricingVariant.price,
        pricingVariant,
        hasRoleOverride: false,
        hasVariantOverride: false,
        isVariantPrice: true,
        publicPromotion: null,
        compareAtPrice: null,
      },
      publicPromotion,
    );
  }

  if (roleOverride !== null) {
    return applyPublicPromotion(
      {
        effectivePrice: roleOverride,
        pricingVariant,
        hasRoleOverride: true,
        hasVariantOverride: false,
        isVariantPrice: false,
        publicPromotion: null,
        compareAtPrice: null,
      },
      publicPromotion,
    );
  }

  // 5. Base product price
  const baseResult = {
    effectivePrice: basePrice,
    pricingVariant: null,
    hasRoleOverride: false,
    hasVariantOverride: false,
    isVariantPrice: false,
    publicPromotion: null,
    compareAtPrice: null,
  };
  return applyPublicPromotion(baseResult, publicPromotion);
}

function applyPublicPromotion(
  baseResult: PricingResult,
  promotion: PublicPromotion | null | undefined,
): PricingResult {
  // Normalize undefined to null
  const promo = promotion ?? null;
  if (baseResult.effectivePrice === null || baseResult.effectivePrice <= 0) {
    return {
      ...baseResult,
      effectivePrice: null,
      publicPromotion: promo,
      compareAtPrice: null,
    };
  }
  if (!promo) return baseResult;

  const basePrice = baseResult.effectivePrice;
  let finalPrice: number;
  try {
    const baseAgorot = toAgorot(basePrice);
    const promotionValue = toAgorot(promo.value);
    const finalAgorot =
      promo.type === "percent"
        ? percentageAmount(baseAgorot, Math.max(0, 10_000 - promotionValue))
        : promo.type === "final_price"
          ? promotionValue
          : Math.max(0, baseAgorot - promotionValue);
    finalPrice = finalAgorot / 100;
  } catch {
    return { ...baseResult, publicPromotion: null, compareAtPrice: null };
  }
  const compareAtPrice = promo.compareAtPrice ?? basePrice;

  // Match website_catalog_price_agorot: zero is unavailable. Keep the rule
  // available for other variants even if this one has no visible discount.
  if (finalPrice <= 0 || finalPrice >= basePrice) {
    return {
      ...baseResult,
      effectivePrice: finalPrice > 0 ? finalPrice : null,
      publicPromotion: promo,
      compareAtPrice: null,
    };
  }

  return {
    ...baseResult,
    effectivePrice: finalPrice,
    publicPromotion: promo,
    compareAtPrice,
  };
}

/**
 * Stock state computation.
 * Determines if a product is in_stock, low, or out based on total stock and thresholds.
 */
export type StockInputs = {
  totalStockQty: number;
  variants: ProductVariant[];
};

export type StockState = "in_stock" | "low" | "out";

export function computeStockState(inputs: StockInputs): StockState {
  const { totalStockQty, variants } = inputs;

  if (totalStockQty <= 0) return "out";

  const maxThreshold = Math.max(
    0,
    ...variants.map((v) => v.lowStockThreshold ?? 0),
  );
  if (maxThreshold > 0 && totalStockQty <= maxThreshold) return "low";

  return "in_stock";
}

/**
 * Determine if a product should be hidden from public view.
 */
export function shouldHideFromPublic(
  policy:
    | "inherit"
    | "keep_visible_contact"
    | "keep_visible_restock"
    | "hide_from_public",
  totalStockQty: number,
): boolean {
  return policy === "hide_from_public" && totalStockQty <= 0;
}

/**
 * Format price for display using ILS currency.
 */
export function formatPrice(
  price: number | null,
  locale: "he" | "en",
  priceUnpublishedLabel: string,
): string {
  if (price === null || price === undefined) return priceUnpublishedLabel;
  return new Intl.NumberFormat(locale === "he" ? "he-IL" : "en-IL", {
    style: "currency",
    currency: "ILS",
    minimumFractionDigits: Number.isInteger(price) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(price);
}

/**
 * Get stock badge configuration for display.
 */
export type StockBadgeConfig = {
  type: "in_stock" | "low" | "out" | "restock" | "contact";
  label: string;
  restockDate?: string | null;
};

export function getStockBadgeConfig(
  stockState: StockState,
  policy:
    | "inherit"
    | "keep_visible_contact"
    | "keep_visible_restock"
    | "hide_from_public",
  expectedRestockDate: string | null,
  locale: "he" | "en",
  copy: {
    lowStock: string;
    outOfStockContact: string;
    outOfStockRestock: string;
    expectedRestock: string;
  },
): StockBadgeConfig | null {
  if (stockState === "out") {
    if (policy === "keep_visible_restock" && expectedRestockDate) {
      return {
        type: "restock",
        label: `${copy.outOfStockRestock} ${copy.expectedRestock}: ${expectedRestockDate}`,
        restockDate: expectedRestockDate,
      };
    }
    if (policy === "keep_visible_contact") {
      return {
        type: "contact",
        label: copy.outOfStockContact,
      };
    }
    return {
      type: "out",
      label: locale === "he" ? "אזל מהמלאי" : "Out of stock",
    };
  }
  if (stockState === "low") {
    return {
      type: "low",
      label: copy.lowStock,
    };
  }
  return null;
}
