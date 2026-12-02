"use client";

import { memo } from "react";
import { ProductCard, type Product } from "@/features/catalog/product-card";

export const ProductGrid = memo(function ProductGrid({
  products,
  actionLabel,
  emptyLabel = "No store items found.",
  locale = "en",
  savedProductIds = [],
  eagerProductIds,
  mediaSizes,
  visibleCount = products.length,
  revealedFrom = null,
  onPendingImageSettled,
}: {
  products: Product[];
  actionLabel?: string;
  emptyLabel?: string;
  locale?: "he" | "en";
  savedProductIds?: string[];
  eagerProductIds?: string[];
  mediaSizes?: string;
  visibleCount?: number;
  revealedFrom?: number | null;
  onPendingImageSettled?: (id: string) => void;
}) {
  if (!products.length) return <p className="sf-empty">{emptyLabel}</p>;
  return (
    <div className="sf-catalog-grid">
      {products.map((product, index) => (
        <ProductCard
          key={product.id}
          product={product}
          actionLabel={actionLabel}
          locale={locale}
          isSaved={savedProductIds.includes(product.id)}
          eager={index < 4 || eagerProductIds?.includes(product.id)}
          mediaSizes={mediaSizes}
          catalogBatch={
            index >= visibleCount
              ? "pending"
              : revealedFrom !== null && index >= revealedFrom
                ? "revealed"
                : undefined
          }
          onPendingImageSettled={onPendingImageSettled}
        />
      ))}
    </div>
  );
});
