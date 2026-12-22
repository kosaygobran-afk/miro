"use client";

import { TableSkeleton } from "./ui/skeleton";
import { Pager } from "./pager";
import { useCollectionPage } from "./use-collection-page";

import { useDirectory } from "./use-directory";
import { CollectionSummary, DirectoryProgress } from "./ui/collection-summary";

import { ScrollRegion } from "./ui/scroll-region";

import { useState } from "react";
import { isAllowedProductImageSource } from "@/lib/catalog/product-image-source";
import { ProductImagePreview } from "./product-image-preview";
import Link from "@/components/motion/motion-link";
import {
  Plus,
  Edit,
  AlertCircle,
  Eye,
  EyeOff,
  Archive,
  RotateCcw,
  ImageIcon,
  Star,
} from "lucide-react";
import {
  ConfirmationDialog,
  PageHeader,
  Toolbar,
  OverflowText,
  IconAction,
  IconLink,
  ErrorState,
} from "./ui";
import { TextHint } from "./ui/icon-action";

type ProductVariant = {
  id: string;
  sku: string;
  price_override: number | null;
  is_default: boolean;
  is_active: boolean;
  stock_qty: number;
};

type Category = {
  id: string;
  slug: string;
  name_he: string;
  name_en: string;
  sort_order: number;
  is_active: boolean;
};

type ProductImage = {
  id: string;
  image_url: string;
  alt_he: string | null;
  alt_en: string | null;
  sort_order: number;
};

type Product = {
  id: string;
  slug: string;
  category_id: string | null;
  name_he: string;
  name_en: string;
  price: number | null;
  is_featured: boolean;
  updated_at: string;
  status: "draft" | "active" | "hidden" | "archived";
  product_variants: ProductVariant[];
  product_images: ProductImage[];
};

function statusLabel(status: string, he: boolean) {
  const labels: Record<string, { he: string; en: string }> = {
    draft: { he: "טיוטה", en: "Draft" },
    active: { he: "פעיל", en: "Active" },
    hidden: { he: "מוסתר", en: "Hidden" },
    archived: { he: "מאורכב", en: "Archived" },
  };
  const l = labels[status] ?? { he: status, en: status };
  return he ? l.he : l.en;
}

function statusBadgeClass(status: string) {
  const variants: Record<string, string> = {
    draft: "status-badge--suspended",
    active: "status-badge--active",
    hidden: "status-badge--suspended",
    archived: "status-badge--blocked",
  };
  return `status-badge ${variants[status] ?? "status-badge--suspended"}`;
}

async function readProducts(offset: number, signal: AbortSignal) {
  const response = await fetch(
    `/api/management/products?view=summary&limit=100&sort=sort_order&order=asc&page=${offset / 100 + 1}`,
    { cache: "no-store", signal },
  );
  if (!response.ok) throw new Error("Products unavailable");
  const { products, categories, totalCount } = await response.json();
  if (!Array.isArray(products) || !Array.isArray(categories))
    throw new Error("Products unavailable");
  return {
    rows: products as Product[],
    extra: categories as Category[],
    total: totalCount ?? products.length,
  };
}

export function ProductManagement({
  locale,
  initialStatus = "",
}: {
  locale: "he" | "en";
  initialStatus?: string;
}) {
  const he = locale === "he";
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("default");
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const {
    rows: products,
    extra: categories = [],
    total,
    loading,
    busy,
    error: loadError,
    refresh: loadData,
    loadMore,
  } = useDirectory(locale, readProducts);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const pendingDeleteProduct = products.find(
    (product) => product.id === pendingDeleteId,
  );

  async function handleStatusChange(
    productId: string,
    newStatus: "draft" | "active" | "hidden" | "archived",
  ) {
    if (saving || busy) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/management/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: productId, status: newStatus }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        if (err.code === "publish_incomplete") {
          setError(
            he
              ? `לא ניתן לפרסם: ${err.details}. אנא השלם את השדות החסרים בעורך המוצר.`
              : `Cannot publish: ${err.details}. Complete the missing fields in the product editor.`,
          );
          return;
        }
        throw new Error(err.error || "Failed to update status");
      }

      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : he
            ? "שגיאה בעדכון סטטוס"
            : "Status update failed",
      );
    } finally {
      setSaving(false);
    }
  }

  async function archiveProduct(id: string) {
    if (saving || busy) return;
    setSaving(true);
    setPendingDeleteId(null);
    setError("");
    try {
      const response = await fetch(`/api/management/products?id=${id}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Failed to archive");
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : he
            ? "שגיאה בהעברה לארכיון"
            : "Archive failed",
      );
    } finally {
      setSaving(false);
    }
  }

  const getCategoryName = (categoryId: string | null) => {
    if (!categoryId) return he ? "ללא קטגוריה" : "No category";
    const cat = categories.find((c) => c.id === categoryId);
    return cat ? (he ? cat.name_he : cat.name_en) : categoryId;
  };

  const getDefaultVariant = (product: Product) => {
    return (
      product.product_variants.find((v) => v.is_default) ??
      product.product_variants[0]
    );
  };

  const getEffectivePrice = (product: Product) => {
    const defaultVariant = getDefaultVariant(product);
    if (
      defaultVariant?.price_override !== null &&
      defaultVariant?.price_override !== undefined
    ) {
      return defaultVariant.price_override;
    }
    return product.price;
  };

  const getTotalStock = (product: Product) => {
    return product.product_variants
      .filter((v) => v.is_active)
      .reduce((sum, v) => sum + v.stock_qty, 0);
  };

  const getPrimaryImage = (product: Product) =>
    [...(product.product_images ?? [])]
      .sort((first, second) => first.sort_order - second.sort_order)
      .find((image) => isAllowedProductImageSource(image.image_url));

  const formatDate = (date: string) =>
    new Intl.DateTimeFormat(he ? "he-IL" : "en-IL", {
      dateStyle: "medium",
      timeZone: "Asia/Jerusalem",
    }).format(new Date(date));

  const formatPrice = (price: number | null | undefined) => {
    if (price === null || price === undefined)
      return he ? "לא פורסם" : "Unpublished";
    return new Intl.NumberFormat(he ? "he-IL" : "en-IL", {
      style: "currency",
      currency: "ILS",
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(price);
  };

  const filteredProducts = products.filter(
    (product) =>
      (!statusFilter || product.status === statusFilter) &&
      (!search.trim() ||
        `${product.name_en} ${product.name_he} ${product.slug} ${product.product_variants.map((variant) => variant.sku).join(" ")}`
          .toLowerCase()
          .includes(search.trim().toLowerCase())),
  );
  // Sort the loaded matches before slicing pages. Filtering made a fresh array.
  if (sort === "name") {
    const collator = new Intl.Collator(locale, { numeric: true });
    filteredProducts.sort((a, b) =>
      he
        ? collator.compare(a.name_he, b.name_he)
        : collator.compare(a.name_en, b.name_en),
    );
  } else if (sort === "updated") {
    filteredProducts.sort(
      (a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at),
    );
  } else if (sort === "stock") {
    filteredProducts.sort((a, b) => getTotalStock(a) - getTotalStock(b));
  }
  const { visibleItems: visibleProducts, pager } = useCollectionPage(
    filteredProducts,
    `${search}:${statusFilter}:${sort}`,
  );

  const columns = he
    ? [
        "תמונה",
        "מוצר ומק״ט",
        "קטגוריה",
        "מחיר אפקטיבי",
        "מלאי כולל",
        "סטטוס",
        "עודכן",
        "פעולות",
      ]
    : [
        "Image",
        "Product and SKU",
        "Category",
        "Effective price",
        "Total stock",
        "Status",
        "Updated",
        "Actions",
      ];
  const widths = ["9%", "20%", "13%", "11%", "8%", "11%", "10%", "18%"];
  if (loading) {
    return (
      <TableSkeleton
        columns={columns}
        columnWidths={widths}
        minWidth="56rem"
        leadingImage
        label={he ? "טוען נתונים…" : "Loading data…"}
      />
    );
  }

  if (loadError && products.length === 0) {
    return (
      <ErrorState
        title={he ? "לא ניתן לטעון מוצרים" : "Unable to load products"}
        description={loadError}
        retryLabel={he ? "נסה שוב" : "Retry"}
        onRetry={() => {
          void loadData();
        }}
      />
    );
  }

  return (
    <div className="mgmt-products-page">
      <PageHeader
        title={he ? "ניהול מוצרים" : "Products"}
        subtitle={
          he
            ? "ניהול הקטלוג, המחירים ותצוגת המוצרים."
            : "Manage the catalog, prices and product visibility."
        }
        actions={
          <Link
            href={`/${locale}/admin/products/new`}
            className="miro-button miro-button-primary"
          >
            <Plus className="me-2 h-4 w-4" />
            {he ? "הוסף מוצר" : "Add product"}
          </Link>
        }
      />

      {loadError && (
        <ErrorState
          title={loadError}
          onRetry={loadData}
          retryLabel={he ? "רענון" : "Refresh"}
        />
      )}
      {error && (
        <div
          role="alert"
          className="miro-card border-destructive/50 bg-destructive/5 p-4"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-destructive" />
            <span className="text-destructive">{error}</span>
          </div>
        </div>
      )}

      <CollectionSummary
        kind="products"
        items={[
          {
            label: he ? "מוצרים שנטענו" : "Loaded products",
            value: products.length,
          },
          {
            label: he ? "פעילים" : "Active",
            value: products.filter((product) => product.status === "active")
              .length,
          },
          {
            label: he ? "טיוטות" : "Drafts",
            value: products.filter((product) => product.status === "draft")
              .length,
          },
          {
            label: he ? "בארכיון" : "Archived",
            value: products.filter((product) => product.status === "archived")
              .length,
          },
        ]}
      />
      <DirectoryProgress
        locale={locale}
        loaded={products.length}
        total={total}
        busy={busy || saving}
        onLoadMore={loadMore}
      />
      <div className="mgmt-records">
        <Toolbar
          actions={
            search || statusFilter ? (
              <button
                type="button"
                className="mgmt-button mgmt-button--ghost"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("");
                }}
              >
                {he ? "איפוס מסננים" : "Reset filters"}
              </button>
            ) : null
          }
          searchValue={search}
          onSearchChange={setSearch}
          searchLabel={he ? "חיפוש מוצרים" : "Search products"}
          searchPlaceholder={
            he
              ? "חיפוש לפי שם מוצר, כתובת או SKU…"
              : "Search by product name, slug or SKU…"
          }
        >
          <label className="mgmt-filter-field">
            <span>{he ? "סטטוס" : "Status"}</span>
            <select
              className="miro-input"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">{he ? "כל הסטטוסים" : "All statuses"}</option>
              {(["draft", "active", "hidden", "archived"] as const).map(
                (status) => (
                  <option key={status} value={status}>
                    {statusLabel(status, he)}
                  </option>
                ),
              )}
            </select>
          </label>
          <label className="mgmt-filter-field">
            <span>{he ? "מיון" : "Sort by"}</span>
            <select
              className="miro-input"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="default">
                {he ? "סדר הקטלוג" : "Catalog order"}
              </option>
              <option value="updated">
                {he ? "עדכון אחרון" : "Recently updated"}
              </option>
              <option value="name">{he ? "שם המוצר" : "Product name"}</option>
              <option value="stock">
                {he ? "מלאי מהנמוך לגבוה" : "Lowest stock"}
              </option>
            </select>
          </label>
        </Toolbar>
        <ScrollRegion
          className="overflow-x-auto mgmt-products-table"
          label={he ? "טבלת ניהול מוצרים" : "Product management table"}
        >
          <table className="min-w-full text-sm">
            <caption className="sr-only">
              {he ? "טבלת ניהול מוצרים" : "Product management table"}
            </caption>
            <colgroup>
              {widths.map((width, index) => (
                <col key={index} style={{ width }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {columns.map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="motion-content-reveal">
              {visibleProducts.map((product) => {
                const defaultVariant = getDefaultVariant(product);
                const effectivePrice = getEffectivePrice(product);
                const totalStock = getTotalStock(product);
                const primaryImage = getPrimaryImage(product);
                const imageCount = product.product_images?.length ?? 0;
                const unavailableImage = he
                  ? "התמונה אינה זמינה"
                  : "Image unavailable";
                return (
                  <tr
                    key={product.id}
                    className="border-b border-border-subtle hover:bg-surface-muted/50"
                  >
                    <td className="p-4">
                      {imageCount > 0 ? (
                        <div className="relative h-14 w-14 overflow-hidden rounded-xl border border-border-subtle bg-surface-muted shadow-sm">
                          <ProductImagePreview
                            src={primaryImage?.image_url}
                            alt={
                              (he
                                ? primaryImage?.alt_he
                                : primaryImage?.alt_en) ??
                              (he ? product.name_he : product.name_en)
                            }
                            className="object-cover"
                            sizes="56px"
                            fallback={
                              <span
                                className="absolute inset-0 flex items-center justify-center text-muted-foreground"
                                title={unavailableImage}
                              >
                                <ImageIcon
                                  className="h-5 w-5"
                                  aria-hidden="true"
                                />
                                <span className="sr-only">
                                  {unavailableImage}
                                </span>
                              </span>
                            }
                          />
                          <span
                            className="product-management__image-count"
                            aria-label={
                              he
                                ? `${imageCount} תמונות`
                                : `${imageCount} images`
                            }
                          >
                            <ImageIcon aria-hidden="true" />
                            {imageCount}
                          </span>
                        </div>
                      ) : (
                        <span
                          className="inline-flex h-14 w-14 items-center justify-center rounded-xl border border-dashed border-border-subtle bg-surface-muted text-muted-foreground"
                          title={he ? "אין תמונה" : "No image"}
                        >
                          <ImageIcon className="h-5 w-5" aria-hidden="true" />
                          <span className="sr-only">
                            {he ? "אין תמונה" : "No image"}
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="product-management__identity">
                        <TextHint
                          text={he ? product.name_he : product.name_en}
                          dir={he ? "rtl" : "ltr"}
                          detail={`${he ? product.name_en : product.name_he}\n${product.slug}`}
                        />
                        <span className="product-management__sku">
                          {product.is_featured && (
                            <span
                              className="product-management__featured"
                              title={he ? "מומלץ" : "Featured"}
                            >
                              <Star size={13} fill="currentColor" aria-hidden />
                              <span className="sr-only">
                                {he ? "מומלץ" : "Featured"}
                              </span>
                            </span>
                          )}
                          <OverflowText
                            text={defaultVariant?.sku ?? "—"}
                            dir="ltr"
                          />
                        </span>
                      </div>
                    </td>
                    <td className="p-4">
                      <OverflowText
                        text={getCategoryName(product.category_id)}
                      />
                    </td>
                    <td className="p-4">
                      {product.price === null ? (
                        <span className="status-badge status-badge--suspended">
                          {he ? "לא פורסם" : "Unpublished"}
                        </span>
                      ) : (
                        <span className="font-medium">
                          {formatPrice(effectivePrice)}
                        </span>
                      )}
                    </td>
                    <td className="p-4">
                      <strong className="tabular-nums">{totalStock}</strong>
                    </td>
                    <td className="p-4">
                      <span className={statusBadgeClass(product.status)}>
                        {statusLabel(product.status, he)}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-xs text-muted-foreground">
                        <time dateTime={product.updated_at}>
                          {formatDate(product.updated_at)}
                        </time>
                      </span>
                    </td>
                    <td className="p-4">
                      <div
                        className="product-management__actions"
                        role="group"
                        aria-label={he ? "פעולות מוצר" : "Product actions"}
                      >
                        <IconLink
                          href={`/${locale}/admin/products/${product.id}`}
                          label={he ? "עריכה" : "Edit"}
                        >
                          <Edit aria-hidden="true" />
                        </IconLink>
                        {product.status === "active" ? (
                          <>
                            <IconAction
                              onClick={() =>
                                void handleStatusChange(product.id, "hidden")
                              }
                              disabled={saving || busy}
                              label={he ? "הסתר" : "Hide"}
                            >
                              <EyeOff aria-hidden="true" />
                            </IconAction>
                            <IconAction
                              onClick={() =>
                                void handleStatusChange(product.id, "archived")
                              }
                              disabled={saving || busy}
                              tone="danger"
                              label={he ? "ארכב" : "Archive"}
                            >
                              <Archive aria-hidden="true" />
                            </IconAction>
                          </>
                        ) : product.status === "hidden" ? (
                          <>
                            <IconAction
                              onClick={() =>
                                void handleStatusChange(product.id, "active")
                              }
                              disabled={saving || busy}
                              label={he ? "פרסם" : "Publish"}
                            >
                              <Eye aria-hidden="true" />
                            </IconAction>
                            <IconAction
                              onClick={() =>
                                void handleStatusChange(product.id, "archived")
                              }
                              disabled={saving || busy}
                              tone="danger"
                              label={he ? "ארכב" : "Archive"}
                            >
                              <Archive aria-hidden="true" />
                            </IconAction>
                          </>
                        ) : product.status === "draft" ? (
                          <IconAction
                            onClick={() =>
                              void handleStatusChange(product.id, "active")
                            }
                            disabled={saving || busy}
                            label={he ? "פרסם" : "Publish"}
                          >
                            <Eye aria-hidden="true" />
                          </IconAction>
                        ) : (
                          <IconAction
                            onClick={() =>
                              void handleStatusChange(product.id, "draft")
                            }
                            disabled={saving || busy}
                            label={he ? "שחזר לטיוטה" : "Restore to draft"}
                          >
                            <RotateCcw aria-hidden="true" />
                          </IconAction>
                        )}
                        {product.status === "draft" && (
                          <IconAction
                            onClick={() => setPendingDeleteId(product.id)}
                            tone="danger"
                            label={he ? "ארכב טיוטה" : "Archive draft"}
                          >
                            <Archive aria-hidden="true" />
                          </IconAction>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollRegion>
        {filteredProducts.length === 0 && (
          <div className="p-12 text-center text-muted-foreground">
            {search || statusFilter
              ? he
                ? "אין מוצרים התואמים למסננים"
                : "No products match these filters"
              : he
                ? "אין מוצרים עדיין. לחץ על 'הוסף מוצר' כדי להתחיל."
                : "No products yet. Click 'Add product' to get started."}
          </div>
        )}
        <Pager {...pager} locale={locale} busy={loading || saving} />
      </div>

      <ConfirmationDialog
        open={pendingDeleteId !== null}
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={() => {
          if (pendingDeleteId) void archiveProduct(pendingDeleteId);
        }}
        title={he ? "להעביר את המוצר לארכיון?" : "Archive product?"}
        description={
          pendingDeleteProduct
            ? he
              ? `${pendingDeleteProduct.name_he} יוסר מהחנות, וניתן יהיה לשחזר אותו לטיוטה.`
              : `${pendingDeleteProduct.name_en} will be removed from the store and can be restored to a draft.`
            : he
              ? "ניתן לשחזר את המוצר לטיוטה בהמשך."
              : "You can restore the product to a draft later."
        }
        confirmLabel={he ? "העבר לארכיון" : "Archive product"}
        cancelLabel={he ? "ביטול" : "Cancel"}
        tone="danger"
      />
    </div>
  );
}
