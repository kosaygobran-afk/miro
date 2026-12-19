import { cache } from "react";
import { z } from "zod";
import { createPublicServerClient } from "@/lib/supabase/public-server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  cachePublicPresentation,
  PUBLIC_STORE_NAVIGATION_TAG,
} from "@/lib/public-presentation-cache";
import type {
  Product,
  ProductVariant,
  ProductImage,
  PromoBadge,
} from "@/features/catalog/product-data";
import type {
  InventoryDefaults,
  TrackingMode,
  OutOfStockPolicy,
  ResolvedOutOfStockPolicy,
} from "@/features/catalog/inventory-types";
import { resolvePrice, type PublicPromotion } from "@/lib/catalog/pricing";
import { getCategoryKeyFromSlug } from "@/lib/catalog/routes";

export type StoreCategory = {
  id: string;
  key: string;
  label: string;
  href: string;
  imageUrl: string | null;
  parentId?: string | null;
};

const navigationCategoriesSchema = z.array(
  z.object({
    slug: z.string(),
    name_he: z.string(),
    name_en: z.string(),
  }),
);

type NavigationCategory = z.infer<typeof navigationCategoriesSchema>[number];

// Public bilingual labels are safe to reuse across requests while an outage
// prevents revalidation. Products, stock and prices are never kept here.
let lastKnownNavigation: NavigationCategory[] | null = null;

// Only public bilingual labels are shared. The live catalog below still uses
// request-only reads, including its category visibility, prices and stock.
const readStoreNavigationCategories = cachePublicPresentation(
  PUBLIC_STORE_NAVIGATION_TAG,
  async () => {
    const { data, error } = await createPublicServerClient()
      .from("categories")
      .select("slug, name_he, name_en")
      .eq("is_active", true)
      .is("parent_id", null)
      .order("sort_order", { ascending: true });
    if (error) throw error;
    return navigationCategoriesSchema.parse(data);
  },
);

function mapNavigationCategories(
  locale: "he" | "en",
  categories: NavigationCategory[],
): Array<Pick<StoreCategory, "key" | "label">> {
  return categories.map((category) => ({
    key: getCategoryKeyFromSlug(category.slug),
    label: mapCategoryLabel(locale, category),
  }));
}

/** Small public projection for the global Store menu. */
export const getStoreNavigationCategories = cache(
  async (
    locale: "he" | "en",
  ): Promise<Array<Pick<StoreCategory, "key" | "label">>> => {
    try {
      const categories = await readStoreNavigationCategories();
      lastKnownNavigation = categories;
      return mapNavigationCategories(locale, categories);
    } catch {
      // Keeping the failed loader throwing means Next never persists a
      // fallback; serving the last known-good labels keeps the menu usable.
      return lastKnownNavigation
        ? mapNavigationCategories(locale, lastKnownNavigation)
        : [];
    }
  },
);

export type StoreCatalog = {
  categories: StoreCategory[];
  subcategories?: StoreCategory[];
  products: Product[];
  error?: "unavailable";
};

const CATALOG_TIMEOUT_MS = 12_000;
const STOREFRONT_VAT_TIMEOUT_MS = 2_000;

function unavailableCatalog(): StoreCatalog {
  // An upstream outage is an expected availability state, not a render error.
  // Keep raw database/transport details out of the browser's RSC console.
  console.warn("Supabase catalog unavailable; retry the catalog.");
  return { categories: [], products: [], error: "unavailable" };
}

export type UserRole = "customer" | "worker" | "admin" | "ceo" | null;

export type StoreViewer = {
  role: UserRole;
  savedProductIds: string[];
};

export async function getInventoryDefaults(
  signal: AbortSignal,
): Promise<InventoryDefaults> {
  try {
    const { data, error } = await createPublicServerClient()
      .rpc("get_public_inventory_defaults")
      .abortSignal(signal);
    if (error || !data) {
      return {
        low_stock_threshold: 3,
        out_of_stock_policy: "keep_visible_contact",
      };
    }
    const value = data as Record<string, unknown>;
    return {
      low_stock_threshold:
        typeof value.low_stock_threshold === "number"
          ? Math.max(0, Math.floor(value.low_stock_threshold))
          : 3,
      out_of_stock_policy:
        typeof value.out_of_stock_policy === "string" &&
        [
          "keep_visible_contact",
          "keep_visible_restock",
          "hide_from_public",
        ].includes(value.out_of_stock_policy)
          ? (value.out_of_stock_policy as ResolvedOutOfStockPolicy)
          : "keep_visible_contact",
    };
  } catch {
    return {
      low_stock_threshold: 3,
      out_of_stock_policy: "keep_visible_contact",
    };
  }
}

export function resolveOutOfStockPolicy(
  policy: OutOfStockPolicy,
  defaults: InventoryDefaults,
): ResolvedOutOfStockPolicy {
  if (policy === "inherit") return defaults.out_of_stock_policy;
  return policy as ResolvedOutOfStockPolicy;
}

function computeStockState(
  stockQty: number,
  lowStockThreshold: number,
): "in_stock" | "low" | "out" {
  if (stockQty <= 0) return "out";
  if (lowStockThreshold > 0 && stockQty <= lowStockThreshold) return "low";
  return "in_stock";
}

export function shouldHideFromPublic(
  policy: ResolvedOutOfStockPolicy,
  stockQty: number,
): boolean {
  return policy === "hide_from_public" && stockQty <= 0;
}

// Keep the role read available before the saved-products read settles. Both
// promises belong to this render's verified actor and never enter a shared cache.
const getStoreViewerRead = cache(async () => {
  const empty: StoreViewer = { role: null, savedProductIds: [] };
  const emptyRead = () => ({
    role: Promise.resolve<UserRole>(null),
    viewer: Promise.resolve(empty),
  });
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return emptyRead();

    const role = Promise.resolve(
      supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle(),
    ).then((result): UserRole => {
      const rawRole = result.data?.role;
      return rawRole && ["customer", "worker", "admin", "ceo"].includes(rawRole)
        ? rawRole
        : null;
    });
    const viewer = Promise.all([
      role,
      supabase
        .from("saved_products")
        .select("product_id")
        .eq("user_id", user.id),
    ])
      .then(([role, savedResult]): StoreViewer => ({
        role,
        savedProductIds: (savedResult.data ?? []).map((row) => row.product_id),
      }))
      .catch(() => empty);

    return { role, viewer };
  } catch {
    return emptyRead();
  }
});

export const getStoreViewer = cache(async (): Promise<StoreViewer> => {
  return (await getStoreViewerRead()).viewer;
});

function normalizePrice(
  value: number | string | null | undefined,
): number | null {
  if (value === null || value === undefined) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
}

function mapCategoryLabel(
  locale: "he" | "en",
  rawCategory: { slug: string; name_he: string; name_en: string },
) {
  return locale === "he" ? rawCategory.name_he : rawCategory.name_en;
}

function getProductIcon(categoryKey: string) {
  const iconMap: Record<string, string> = {
    cameras: "camera",
    servers: "server",
    routers: "router",
    cables: "cable",
    accessories: "wrench",
    networkGear: "wifi",
    alarms: "siren",
    intercom: "key",
  };

  return iconMap[categoryKey] ?? "shieldCheck";
}

function onSchedule(
  row: {
    scheduled_from?: string | null;
    scheduled_until?: string | null;
  },
  now: number,
) {
  return (
    (row.scheduled_from == null || Date.parse(row.scheduled_from) <= now) &&
    (row.scheduled_until == null || Date.parse(row.scheduled_until) >= now)
  );
}

const promotionColumns =
  "id, product_id, promotion_type, value, compare_at_price, is_active, scheduled_from, scheduled_until";
function currentPromotions(
  rows: Array<{
    product_id: string;
    promotion_type: string;
    value: number | string;
    compare_at_price: number | string | null;
    is_active: boolean;
    scheduled_from: string | null;
    scheduled_until: string | null;
  }>,
  now: number,
) {
  // Build promotion map by product_id
  const promotionsByProduct = new Map<string, PublicPromotion | null>();
  for (const promo of rows) {
    if (
      promo.is_active &&
      onSchedule(promo, now) &&
      ["percent", "fixed", "final_price"].includes(promo.promotion_type)
    ) {
      promotionsByProduct.set(promo.product_id, {
        type: promo.promotion_type as PublicPromotion["type"],
        value: Number(promo.value),
        compareAtPrice:
          promo.compare_at_price !== null
            ? Number(promo.compare_at_price)
            : null,
      });
    }
  }

  return promotionsByProduct;
}

// React.cache only deduplicates this work during one server render. It never
// shares cookie-bound catalogue rows or role pricing between visitors.
const getCatalogRows = cache(async (anonymous: boolean) => {
  const supabase = anonymous
    ? createPublicServerClient()
    : await createServerSupabaseClient();
  // The SDK already retries safe reads. Share one deadline across attempts
  // and projections so an outage cannot restart a 15s timeout on each retry.
  const signal = AbortSignal.timeout(CATALOG_TIMEOUT_MS);
  const [
    categoriesResult,
    categoryIconsResult,
    productsResult,
    variantsResult,
    imagesResult,
    badgesResult,
    promotionsResult,
    railItemsResult,
    inventoryDefaults,
  ] = await Promise.all([
    supabase
      .from("categories")
      .select("id, slug, name_he, name_en, sort_order, parent_id")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .abortSignal(signal),
    // Storefront merchandising is deployed independently of the core
    // catalog. Keep this projection optional so an older database can still
    // serve products while the additive migration is being rolled out.
    supabase
      .from("categories")
      .select("id, icon_image_url")
      .abortSignal(signal),
    supabase
      .from("products")
      .select(
        "id, slug, category_id, subcategory_id, name_he, name_en, short_description_he, short_description_en, description_he, description_en, price, image_url, is_active, is_featured, brand, model_number, specifications, warranty_he, warranty_en, status, out_of_stock_policy, expected_restock_date, tracking_mode, seo_title_he, seo_title_en, seo_description_he, seo_description_en, sort_order, tags",
      )
      .eq("status", "active")
      .order("is_featured", { ascending: false })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false })
      .abortSignal(signal),
    supabase
      .from("product_variants")
      .select(
        "id, product_id, sku, barcode, color_he, color_en, color_hex, price_override, is_default, is_active, stock_qty, low_stock_threshold",
      )
      .eq("is_active", true)
      .abortSignal(signal),
    supabase
      .from("product_images")
      .select(
        "id, product_id, image_url, alt_he, alt_en, sort_order, variant_id",
      )
      .order("sort_order", { ascending: true })
      .abortSignal(signal),
    supabase
      .from("product_promo_badges")
      .select(
        "id, product_id, badge_type_id, priority, scheduled_from, scheduled_until, promo_badge_types(key, label_he, label_en, shape, tone, icon_name, is_active)",
      )
      .abortSignal(signal),
    supabase
      .from("product_public_promotions")
      .select(promotionColumns)
      .abortSignal(signal),
    supabase
      .from("storefront_rail_items")
      .select(
        "product_id, sort_order, is_active, scheduled_from, scheduled_until",
      )
      .order("sort_order", { ascending: true })
      .abortSignal(signal),
    getInventoryDefaults(signal),
  ]);

  return {
    categoriesResult,
    categoryIconsResult,
    productsResult,
    variantsResult,
    imagesResult,
    badgesResult,
    promotionsResult,
    railItemsResult,
    inventoryDefaults,
  };
});

const getRolePrices = cache(async (role: UserRole, anonymous: boolean) => {
  if (!role) return new Map<string, number>();
  const supabase = anonymous
    ? createPublicServerClient()
    : await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("product_prices")
    .select("product_id, price")
    .eq("role", role)
    .abortSignal(AbortSignal.timeout(CATALOG_TIMEOUT_MS));
  if (error) return null;
  return new Map<string, number>(
    (data ?? []).map((price) => [price.product_id, Number(price.price)]),
  );
});

const getStorefrontVatRate = cache(async (): Promise<number | null> => {
  try {
    const { data, error } = await createPublicServerClient()
      .rpc("get_public_storefront_vat_rate")
      .abortSignal(AbortSignal.timeout(STOREFRONT_VAT_TIMEOUT_MS));
    return !error && typeof data === "number" && data >= 0 && data < 100
      ? data
      : null;
  } catch {
    return null;
  }
});

/** Add today's VAT rate only where the storefront displays net prices. */
export async function getStoreCatalogForDisplay(
  locale: "he" | "en",
  role: UserRole,
  anonymous = false,
): Promise<StoreCatalog> {
  const [catalog, vatRate] = await Promise.all([
    getStoreCatalog(locale, role, anonymous),
    getStorefrontVatRate(),
  ]);
  return vatRate === null
    ? catalog
    : {
        ...catalog,
        products: catalog.products.map((product) => ({ ...product, vatRate })),
      };
}

/** Start independent catalog reads while the request's viewer is resolved. */
export const getStorePageData = cache(async (locale: "he" | "en") => {
  // This is request-only React deduplication. Keep cookie-bound rows, live
  // stock and role pricing outside persistent/shared caches. Role-independent
  // public reads start immediately and are reused by the catalog pipeline;
  // role pricing starts as soon as the viewer role resolves instead of
  // waiting for the slower saved-products read. Handle an early preload
  // rejection here; getStoreCatalog still reports the read failure.
  void getCatalogRows(false).catch(() => undefined);
  void getStorefrontVatRate();
  const viewerRead = await getStoreViewerRead();
  const role = await viewerRead.role;
  // Reused by getStoreCatalog through React.cache; keep rejections local.
  const rolePrices = getRolePrices(role, false);
  void rolePrices.catch(() => undefined);
  const viewer = await viewerRead.viewer;
  const catalog = await getStoreCatalogForDisplay(locale, viewer.role);
  return { viewer, catalog };
});

export async function getStoreCatalog(
  locale: "he" | "en",
  role: UserRole = null,
  anonymous = false,
): Promise<StoreCatalog> {
  try {
    const [rows, rolePrices] = await Promise.all([
      getCatalogRows(anonymous),
      getRolePrices(role, anonymous),
    ]);
    const {
      categoriesResult,
      categoryIconsResult,
      productsResult,
      variantsResult,
      imagesResult,
      badgesResult,
      promotionsResult,
      railItemsResult,
      inventoryDefaults,
    } = rows;

    if (
      !rolePrices ||
      categoriesResult.error ||
      productsResult.error ||
      variantsResult.error ||
      imagesResult.error
    ) {
      return unavailableCatalog();
    }

    const variantsByProduct = new Map<string, ProductVariant[]>();
    for (const variant of variantsResult.data ?? []) {
      const list = variantsByProduct.get(variant.product_id) ?? [];
      list.push({
        id: variant.id,
        sku: variant.sku,
        barcode: variant.barcode ?? null,
        colorHe: variant.color_he ?? "",
        colorEn: variant.color_en ?? "",
        colorHex: variant.color_hex ?? "#cccccc",
        price:
          variant.price_override !== null &&
          variant.price_override !== undefined
            ? Number(variant.price_override)
            : null,
        stockQty: variant.stock_qty ?? 0,
        lowStockThreshold: variant.low_stock_threshold ?? 0,
        isDefault: variant.is_default ?? false,
      });
      variantsByProduct.set(variant.product_id, list);
    }

    const imagesByProduct = new Map<string, ProductImage[]>();
    for (const image of imagesResult.data ?? []) {
      const list = imagesByProduct.get(image.product_id) ?? [];
      list.push({
        id: image.id,
        url: image.image_url,
        altHe: image.alt_he ?? undefined,
        altEn: image.alt_en ?? undefined,
        sortOrder: image.sort_order ?? 0,
        variantId: image.variant_id ?? null,
      });
      imagesByProduct.set(image.product_id, list);
    }

    // Build badge map by product_id
    const badgesByProduct = new Map<string, PromoBadge[]>();
    const now = Date.now();
    for (const badge of badgesResult.data ?? []) {
      type BadgeType = {
        key: string;
        label_he: string;
        label_en: string;
        shape: "tag" | "burst" | "ticket" | "ribbon" | "hex";
        tone: "sale" | "best" | "new" | "hot" | "limited";
        icon_name: string | null;
        is_active: boolean;
      };
      const embedded = badge.promo_badge_types as unknown as
        BadgeType | BadgeType[] | null;
      const bt = Array.isArray(embedded) ? embedded[0] : embedded;

      if (bt && bt.is_active && onSchedule(badge, now)) {
        const list = badgesByProduct.get(badge.product_id) ?? [];
        list.push({
          id: badge.id,
          key: bt.key,
          label: locale === "he" ? bt.label_he : bt.label_en,
          shape: bt.shape,
          tone: bt.tone,
          iconName: bt.icon_name,
        });
        badgesByProduct.set(badge.product_id, list);
      }
    }
    // Resolve priorities once instead of scanning all badges per comparison.
    const badgePriorityById = new Map(
      (badgesResult.data ?? []).map((badge) => [badge.id, badge.priority ?? 0]),
    );
    for (const badges of badgesByProduct.values()) {
      badges.sort(
        (a, b) =>
          (badgePriorityById.get(b.id) ?? 0) -
          (badgePriorityById.get(a.id) ?? 0),
      );
    }

    const promotionsByProduct = currentPromotions(
      promotionsResult.data ?? [],
      now,
    );

    const categoryIconById = new Map(
      (categoryIconsResult.error ? [] : (categoryIconsResult.data ?? [])).map(
        (category) => [category.id, category.icon_image_url],
      ),
    );
    const categories: StoreCategory[] = (categoriesResult.data ?? [])
      .filter((category) => !category.parent_id)
      .map((category) => {
        const key = getCategoryKeyFromSlug(category.slug as string);
        return {
          id: category.id as string,
          key,
          label: mapCategoryLabel(
            locale,
            category as { slug: string; name_he: string; name_en: string },
          ),
          href: `/store/${key}`,
          imageUrl: categoryIconById.get(category.id) ?? null,
          parentId: null,
        };
      });

    const rootsById = new Map(
      categories.map((category) => [category.id, category]),
    );
    const subcategories: StoreCategory[] = (categoriesResult.data ?? [])
      .filter(
        (category) => category.parent_id && rootsById.has(category.parent_id),
      )
      .map((category) => ({
        id: category.id as string,
        key: category.slug as string,
        label: mapCategoryLabel(locale, category),
        href: `${rootsById.get(category.parent_id)!.href}?subcategory=${encodeURIComponent(category.slug)}`,
        imageUrl: categoryIconById.get(category.id) ?? null,
        parentId: category.parent_id as string,
      }));
    const childrenById = new Map(
      subcategories.map((category) => [category.id, category]),
    );

    const categoryMap = new Map(
      (categoriesResult.data ?? []).map((c) => [c.id, c.slug]),
    );
    const categoryLabelByKey = new Map<string, string>();
    for (const category of categories) {
      if (!categoryLabelByKey.has(category.key)) {
        categoryLabelByKey.set(category.key, category.label);
      }
    }
    const railOrderByProduct = new Map(
      (railItemsResult.data ?? [])
        .filter((item) => item.is_active !== false && onSchedule(item, now))
        .map((item) => [item.product_id, item.sort_order ?? 0]),
    );
    const managedRailAvailable = !railItemsResult.error;

    const products = (productsResult.data ?? [])
      .filter((product) => {
        if (!rootsById.has(product.category_id)) return false;
        if (
          product.subcategory_id &&
          childrenById.get(product.subcategory_id)?.parentId !==
            product.category_id
        ) {
          return false;
        }
        const productVariants = variantsByProduct.get(product.id) ?? [];
        const stockQty = productVariants.reduce(
          (sum, v) => sum + v.stockQty,
          0,
        );
        const rawPolicy = (product.out_of_stock_policy ??
          "inherit") as OutOfStockPolicy;
        const resolvedPolicy = resolveOutOfStockPolicy(
          rawPolicy,
          inventoryDefaults,
        );
        return !shouldHideFromPublic(resolvedPolicy, stockQty);
      })
      .map((product) => {
        const productVariants = variantsByProduct.get(product.id) ?? [];
        const productImages = imagesByProduct.get(product.id) ?? [];
        const legacyImageUrl = product.image_url?.trim() || null;
        const resolvedImages = [...productImages];
        if (
          legacyImageUrl &&
          !resolvedImages.some((image) => image.url === legacyImageUrl)
        ) {
          resolvedImages.push({
            id: `${product.id}-legacy-main`,
            url: legacyImageUrl,
            altHe: undefined,
            altEn: undefined,
            sortOrder:
              resolvedImages.length > 0
                ? Math.max(...resolvedImages.map((image) => image.sortOrder)) +
                  1
                : 0,
          });
        }
        const productPrice = normalizePrice(product.price);
        const stockQty = productVariants.reduce(
          (sum, v) => sum + v.stockQty,
          0,
        );
        const maxThreshold = Math.max(
          0,
          ...productVariants.map((v) => v.lowStockThreshold ?? 0),
        );
        const stockState = computeStockState(stockQty, maxThreshold);
        // categorySlug holds the real category slug (e.g. "security-cameras");
        // canonical href keys live on product.category.
        const categorySlug = categoryMap.get(product.category_id) ?? "cameras";
        const categoryKey = getCategoryKeyFromSlug(categorySlug);

        // Resolve inventory settings server-side
        const rawPolicy = (product.out_of_stock_policy ??
          "inherit") as OutOfStockPolicy;
        const trackingMode = (product.tracking_mode ?? "none") as TrackingMode;
        const resolvedPolicy = resolveOutOfStockPolicy(
          rawPolicy,
          inventoryDefaults,
        );

        // Get role price if available
        const rolePrice = rolePrices.get(product.id);

        // Resolve pricing with public promotion
        const publicPromotion = promotionsByProduct.get(product.id) ?? null;
        const defaultVariant =
          productVariants.find((v) => v.isDefault && v.stockQty > 0) ??
          productVariants.find((v) => v.stockQty > 0) ??
          productVariants.find((v) => v.isDefault) ??
          productVariants[0];
        const defaultVariantId = defaultVariant?.id ?? null;

        const pricingResult = resolvePrice({
          basePrice: productPrice,
          variants: productVariants,
          selectedVariantId: null,
          defaultVariantId,
          roleOverride: rolePrice ?? null,
          variantOverride: null,
          publicPromotion,
        });

        const finalPrice = pricingResult.effectivePrice;
        const compareAtPrice = pricingResult.compareAtPrice;
        const hasPublicPromotion = pricingResult.publicPromotion !== null;

        // Get promo badges for this product
        const promoBadges = badgesByProduct.get(product.id) ?? [];

        return {
          id: product.id as string,
          name:
            locale === "he"
              ? (product.name_he ?? product.name_en ?? "Product")
              : (product.name_en ?? product.name_he ?? "Product"),
          alternateName:
            (locale === "he" ? product.name_en : product.name_he) ?? undefined,
          description:
            locale === "he"
              ? (product.short_description_he ??
                product.description_he ??
                product.short_description_en ??
                product.description_en ??
                "")
              : (product.short_description_en ??
                product.description_en ??
                product.short_description_he ??
                product.description_he ??
                ""),
          shortDescription:
            locale === "he"
              ? (product.short_description_he ??
                product.short_description_en ??
                undefined)
              : (product.short_description_en ??
                product.short_description_he ??
                undefined),
          priceIls: finalPrice,
          basePriceIls: productPrice,
          category: categoryKey,
          categorySlug: categorySlug,
          categoryLabel: categoryLabelByKey.get(categoryKey),
          subcategoryId: product.subcategory_id ?? undefined,
          subcategorySlug: childrenById.get(product.subcategory_id)?.key,
          subcategoryLabel: childrenById.get(product.subcategory_id)?.label,
          badge: product.is_featured
            ? locale === "he"
              ? "קולקציה"
              : "Collection"
            : undefined,
          icon: getProductIcon(categoryKey),
          isFeatured: Boolean(product.is_featured),
          railSortOrder:
            railOrderByProduct.get(product.id) ??
            (!managedRailAvailable && product.is_featured
              ? (product.sort_order ?? 0)
              : null),
          rolePrice: rolePrice,
          variants: productVariants,
          stockQty,
          availabilityUnconfirmed:
            stockQty === 0 &&
            finalPrice === null &&
            (product.tags ?? []).includes("catalog-reference"),
          stockState,
          outOfStockPolicy: resolvedPolicy, // Resolved, no "inherit"
          rawOutOfStockPolicy: rawPolicy, // Original value for admin reference
          trackingMode, // Expose tracking mode
          expectedRestockDate: product.expected_restock_date ?? null,
          slug: product.slug ?? product.id,
          brand: product.brand ?? undefined,
          modelNumber: product.model_number ?? undefined,
          specifications: product.specifications ?? undefined,
          warranty:
            locale === "he"
              ? (product.warranty_he ?? product.warranty_en ?? undefined)
              : (product.warranty_en ?? product.warranty_he ?? undefined),
          images: resolvedImages,
          seoTitle:
            locale === "he"
              ? (product.seo_title_he ?? product.seo_title_en ?? undefined)
              : (product.seo_title_en ?? product.seo_title_he ?? undefined),
          seoDescription:
            locale === "he"
              ? (product.seo_description_he ??
                product.seo_description_en ??
                undefined)
              : (product.seo_description_en ??
                product.seo_description_he ??
                undefined),
          promoBadges,
          publicPromotion: hasPublicPromotion ? publicPromotion : null,
          compareAtPrice,
        };
      });

    return { categories, subcategories, products };
  } catch (error) {
    // Preserve diagnostics for unexpected mapping/programming failures.
    // PostgREST normally returns transport failures above as error values.
    const name = (error as Error | null)?.name;
    const transportFailure =
      name === "AbortError" ||
      name === "TimeoutError" ||
      (name === "TypeError" && /fetch failed/i.test((error as Error).message));
    if (!transportFailure) console.error("Unexpected catalog failure.", error);
    return unavailableCatalog();
  }
}

export type SavedProductItem = {
  productId: string;
  slug: string;
  savedAt: string;
  name: string;
  price: number | null;
  imageUrl: string | null;
  category: string;
  categoryLabel: string | undefined;
};

/**
 * Fetches saved products with canonical public-safe data (images from product_images,
 * effective public pricing, stock state). Latest ten saves for the account dashboard.
 * A failed read returns null so unavailable data never masquerades as an empty list.
 */
export async function getSavedProductsWithCanonicalData(
  locale: "he" | "en",
  userId: string,
  role: UserRole = null,
): Promise<SavedProductItem[] | null> {
  try {
    const supabase = await createServerSupabaseClient();

    const { data: savedProducts, error } = await supabase
      .from("saved_products")
      .select("product_id, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(10);

    if (error) return null;
    if (!savedProducts?.length) return [];

    const productIds = savedProducts.map((sp) => sp.product_id);

    const [
      productsResult,
      imagesResult,
      variantsResult,
      categoryResult,
      pricesResult,
      promotionsResult,
      defaults,
    ] = await Promise.all([
      supabase
        .from("products")
        .select(
          "id, slug, category_id, subcategory_id, name_he, name_en, price, image_url, out_of_stock_policy",
        )
        .in("id", productIds)
        .eq("status", "active"),
      supabase
        .from("product_images")
        .select("product_id, image_url, sort_order")
        .in("product_id", productIds)
        .order("sort_order", { ascending: true }),
      supabase
        .from("product_variants")
        .select("product_id, price_override, is_default, stock_qty")
        .in("product_id", productIds)
        .eq("is_active", true),
      supabase
        .from("categories")
        .select("id, slug, name_he, name_en, parent_id")
        .eq("is_active", true),
      role
        ? supabase
            .from("product_prices")
            .select("product_id, price")
            .eq("role", role)
            .in("product_id", productIds)
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from("product_public_promotions")
        .select(promotionColumns)
        .in("product_id", productIds),
      getInventoryDefaults(AbortSignal.timeout(CATALOG_TIMEOUT_MS)),
    ]);

    if (
      productsResult.error ||
      imagesResult.error ||
      variantsResult.error ||
      categoryResult.error ||
      pricesResult.error ||
      promotionsResult.error
    ) {
      return null;
    }

    const imagesByProduct = new Map<string, typeof imagesResult.data>();
    for (const img of imagesResult.data ?? []) {
      const list = imagesByProduct.get(img.product_id) ?? [];
      list.push(img);
      imagesByProduct.set(img.product_id, list);
    }

    const variantsByProduct = new Map<string, typeof variantsResult.data>();
    for (const variant of variantsResult.data ?? []) {
      const list = variantsByProduct.get(variant.product_id) ?? [];
      list.push(variant);
      variantsByProduct.set(variant.product_id, list);
    }

    const categoryMap = new Map(
      (categoryResult.data ?? []).map((c) => [c.id, c]),
    );
    const rolePrices = new Map<string, number>(
      (pricesResult.data ?? []).map((price) => [
        price.product_id,
        Number(price.price),
      ]),
    );
    const productsById = new Map(
      (productsResult.data ?? []).map((product) => [product.id, product]),
    );

    const promotions = currentPromotions(
      promotionsResult.data ?? [],
      Date.now(),
    );
    const result: SavedProductItem[] = [];

    for (const sp of savedProducts) {
      const product = productsById.get(sp.product_id);
      if (!product) continue;
      const category = categoryMap.get(product.category_id);
      if (
        !category ||
        category.parent_id ||
        (product.subcategory_id &&
          categoryMap.get(product.subcategory_id)?.parent_id !== category.id)
      )
        continue;

      const productImages = imagesByProduct.get(product.id) ?? [];
      const productVariants = variantsByProduct.get(product.id) ?? [];

      // Get primary image (lowest sort_order)
      const primaryImage = productImages[0] ?? null;

      // Compute effective price
      const defaultVariant =
        productVariants.find((v) => v.is_default && v.stock_qty > 0) ??
        productVariants.find((v) => v.stock_qty > 0) ??
        productVariants.find((v) => v.is_default) ??
        productVariants[0] ??
        null;
      const variantPrice =
        defaultVariant?.price_override !== null &&
        defaultVariant?.price_override !== undefined
          ? Number(defaultVariant.price_override)
          : null;
      const { effectivePrice } = resolvePrice({
        basePrice: normalizePrice(product.price),
        variants: [],
        selectedVariantId: null,
        defaultVariantId: null,
        variantOverride: variantPrice,
        roleOverride: rolePrices.get(product.id) ?? null,
        publicPromotion: promotions.get(product.id),
      });

      const stockQty = productVariants.reduce(
        (sum, v) => sum + (v.stock_qty ?? 0),
        0,
      );
      const policy = resolveOutOfStockPolicy(
        product.out_of_stock_policy ?? "inherit",
        defaults,
      );

      // Skip if should be hidden from public
      if (shouldHideFromPublic(policy, stockQty)) {
        continue;
      }

      const categorySlug = category.slug;
      const categoryKey = getCategoryKeyFromSlug(categorySlug);
      const categoryLabel =
        (locale === "he" ? category.name_he : category.name_en) ?? categorySlug;

      result.push({
        productId: product.id,
        slug: product.slug,
        savedAt: sp.created_at,
        name:
          locale === "he"
            ? (product.name_he ?? product.name_en ?? "")
            : (product.name_en ?? product.name_he ?? ""),
        price: effectivePrice,
        imageUrl: primaryImage?.image_url ?? product.image_url ?? null,
        category: categoryKey,
        categoryLabel,
      });
    }

    return result;
  } catch (error) {
    console.error("Failed to fetch saved products with canonical data.", error);
    return null;
  }
}
