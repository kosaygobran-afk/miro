"use client";

import { useEffect, useState } from "react";
import type { CartItem } from "./cart-items";
import {
  CART_VARIANT_BATCH_SIZE,
  cartVariantKey,
  type CartVariantDetails,
  type CartVariantIdentity,
} from "./cart-variant-details";

const catalogId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

export function useCartVariantDetails(items: CartItem[], enabled: boolean) {
  const [details, setDetails] = useState(
    () => new Map<string, CartVariantDetails>(),
  );
  const identities = new Set<string>();
  if (enabled) {
    for (const { productId, variantId } of items) {
      if (variantId && catalogId.test(productId) && catalogId.test(variantId)) {
        identities.add(cartVariantKey(productId, variantId));
      }
    }
  }
  // Only selection identities invalidate the lookup. Quantity changes stay local.
  const key = [...identities].sort().join(",");

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(12_000),
    ]);
    const pairs = key
      .split(",")
      .map((identity) => identity.split(":") as CartVariantIdentity);
    const batches: CartVariantIdentity[][] = [];
    for (
      let start = 0;
      start < pairs.length;
      start += CART_VARIANT_BATCH_SIZE
    ) {
      batches.push(pairs.slice(start, start + CART_VARIANT_BATCH_SIZE));
    }

    void Promise.all(
      batches.map(async (batch) => {
        try {
          const response = await fetch("/api/catalog/cart-variants", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(batch),
            signal,
          });
          if (!response.ok) return [];
          const { variants } = (await response.json()) as {
            variants: CartVariantDetails[];
          };
          return Array.isArray(variants) ? variants : [];
        } catch {
          return [];
        }
      }),
    ).then((variants) => {
      if (!controller.signal.aborted) {
        setDetails(
          new Map(
            variants
              .flat()
              .map((variant) => [
                cartVariantKey(variant.productId, variant.variantId),
                variant,
              ]),
          ),
        );
      }
    });
    return () => controller.abort();
  }, [key]);

  return details;
}
