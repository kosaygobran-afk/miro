"use client";
import { RevealImage } from "@/components/ui/reveal-image";
import { useEffect, useState, type ReactNode } from "react";
import { ProductVisual } from "@/components/products/ProductVisual";
import { getProductVisualKind } from "./product-visual-kind";
import type { Product } from "./product-data";
import { isAllowedProductImageSource } from "@/lib/catalog/product-image-source";

export type ProductImageSubject = Pick<
  Product,
  "id" | "name" | "category" | "icon"
>;
export type ProductImageStatus = "loading" | "ready" | "unavailable";
/** A failed external image never leaves an empty product stage. */
export function ProductMedia({
  product,
  src,
  alt,
  sizes,
  loading = "lazy",
  className = "",
  onImageStatusChange,
  fallback,
  fetchPriority,
  priority,
}: {
  product: ProductImageSubject;
  src?: string;
  alt: string;
  sizes: string;
  loading?: "eager" | "lazy";
  className?: string;
  onImageStatusChange?: (status: ProductImageStatus) => void;
  fallback?: ReactNode;
  fetchPriority?: "high" | "low" | "auto";
  priority?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const safeSrc = isAllowedProductImageSource(src);
  const status: ProductImageStatus =
    !safeSrc || failedSrc === src
      ? "unavailable"
      : loadedSrc === src
        ? "ready"
        : "loading";
  useEffect(() => {
    onImageStatusChange?.(status);
  }, [status, onImageStatusChange]);
  useEffect(() => {
    // Eager media must settle even if the image request or decode stalls.
    // Lazy catalog images keep their normal loading policy.
    if (
      !safeSrc ||
      loading !== "eager" ||
      loadedSrc === src ||
      failedSrc === src
    )
      return;
    const timer = window.setTimeout(() => setFailedSrc(src), 8_000);
    return () => window.clearTimeout(timer);
  }, [src, safeSrc, loading, loadedSrc, failedSrc]);
  return safeSrc && failedSrc !== src ? (
    <span className="sf-product-image-fit">
      <RevealImage
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        loading={loading}
        fetchPriority={fetchPriority}
        priority={priority}
        className={className}
        unoptimized={src.split(/[?#]/, 1)[0].toLowerCase().endsWith(".svg")}
        onDecoded={() => setLoadedSrc(src)}
        onError={() => setFailedSrc(src)}
      />
    </span>
  ) : (
    (fallback ?? <ProductVisual kind={getProductVisualKind(product)} />)
  );
}
