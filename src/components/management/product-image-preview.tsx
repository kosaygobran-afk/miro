"use client";

import { useState, type ReactNode } from "react";
import { RevealImage } from "@/components/ui/reveal-image";
import { isAllowedProductImageSource } from "@/lib/catalog/product-image-source";

export function ProductImagePreview({
  src,
  alt,
  sizes,
  className,
  fallback,
}: {
  src: string | null | undefined;
  alt: string;
  sizes: string;
  className?: string;
  fallback: ReactNode;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!isAllowedProductImageSource(src) || failedSrc === src) return fallback;

  return (
    <RevealImage
      src={src}
      alt={alt}
      sizes={sizes}
      className={className}
      fill
      unoptimized={src.split(/[?#]/, 1)[0].toLowerCase().endsWith(".svg")}
      onError={() => setFailedSrc(src)}
    />
  );
}
