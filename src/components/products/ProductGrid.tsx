"use client";

import { memo, useEffect, useRef } from "react";
import { lockHorizontalTouch } from "@/components/motion/lock-horizontal-touch";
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
  const gridRef = useRef<HTMLDivElement>(null);
  const hasProducts = products.length > 0;
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid || !hasProducts) return;
    const listeners = new AbortController();
    lockHorizontalTouch(
      grid,
      listeners.signal,
      (target) =>
        target instanceof Element &&
        !target.closest("[data-rail-viewport], input, textarea, select"),
    );
    return () => listeners.abort();
  }, [hasProducts]);

  if (!hasProducts) return <p className="sf-empty">{emptyLabel}</p>;
  return (
    <div ref={gridRef} className="sf-catalog-grid">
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
