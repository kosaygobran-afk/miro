import "server-only";

import { stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { isAllowedProductImageSource } from "./product-image-source";
import { probePublicProductImage } from "../remote-product-image";

export type ProductImageOutcome =
  | "ok"
  | "missing"
  | "access_denied"
  | "invalid_image"
  | "source_not_allowed"
  | "upstream_error"
  | "unreachable";

const retiredReferences = new Set([
  "https://img.fruugo.com/product/4/88/1764580884_max.jpg",
  "https://www.aliexpress.com/item/1005006996881165.html",
]);

export async function checkProductImage(
  source: string,
): Promise<{ outcome: ProductImageOutcome; http_status: number | null }> {
  // Keep a precise diagnostic for known unusable references that the
  // storefront and optimizer already exclude.
  const retired = retiredReferences.has(source.split(/[?#]/, 1)[0]);
  const allowed = isAllowedProductImageSource(source);
  if (!allowed && !retired)
    return { outcome: "source_not_allowed", http_status: null };

  if (source.startsWith("/")) {
    try {
      const root = resolve(process.cwd(), "public");
      const path = resolve(
        root,
        `.${decodeURIComponent(new URL(source, "https://local.invalid").pathname)}`,
      );
      if (
        !path.startsWith(root + sep) ||
        !/\.(?:jpe?g|png|webp|avif|svg|gif|ico)$/i.test(path)
      )
        return { outcome: "source_not_allowed", http_status: null };
      const file = await stat(path);
      return {
        outcome: file.isFile() && file.size > 0 ? "ok" : "invalid_image",
        http_status: null,
      };
    } catch (error) {
      return {
        outcome:
          (error as NodeJS.ErrnoException).code === "ENOENT"
            ? "missing"
            : "unreachable",
        http_status: null,
      };
    }
  }

  const result = await probePublicProductImage(source);
  if (!result) return { outcome: "unreachable", http_status: null };
  const { status: http_status, image } = result;
  if (image)
    return { outcome: allowed ? "ok" : "source_not_allowed", http_status };
  if (http_status === 404 || http_status === 410)
    return { outcome: "missing", http_status };
  if (http_status === 401 || http_status === 403)
    return { outcome: "access_denied", http_status };
  return {
    outcome: http_status === 200 ? "invalid_image" : "upstream_error",
    http_status,
  };
}
