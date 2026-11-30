import type { ProductVariant } from "./product-data";

export type ProductIdentifiersProps = {
  sku?: string | null;
  barcode?: string | null;
  model?: string | null;
  locale: "he" | "en";
  compact?: boolean;
  className?: string;
};

/** Match the catalog's default available variant when no selection is supplied. */
export function getProductIdentifierVariant(
  variants: ProductVariant[],
): ProductVariant | null {
  return (
    variants.find((variant) => variant.isDefault && variant.stockQty > 0) ??
    variants.find((variant) => variant.stockQty > 0) ??
    variants.find((variant) => variant.isDefault) ??
    variants[0] ??
    null
  );
}

/** Display the supplied variant's actual identifiers without inventing codes. */
export function ProductIdentifiers({
  sku,
  barcode,
  model,
  locale,
  compact = false,
  className,
}: ProductIdentifiersProps) {
  const he = locale === "he";
  const normalizedBarcode = barcode?.trim();
  const internalCatalogCode = /^MIRO-REF-/i.test(normalizedBarcode ?? "");
  const identifiers = [
    { kind: "sku", label: he ? "מק״ט" : "SKU", value: sku?.trim() },
    {
      kind: "barcode",
      label: internalCatalogCode
        ? he
          ? "קוד קטלוג פנימי"
          : "Internal catalog code"
        : he
          ? "ברקוד"
          : "Barcode",
      value: normalizedBarcode,
    },
    { kind: "model", label: he ? "דגם" : "Model", value: model?.trim() },
  ].filter((identifier) => identifier.value);

  if (!identifiers.length) return null;

  return (
    <dl
      className={[
        "product-identifiers",
        compact && "product-identifiers--compact",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {identifiers.map(({ kind, label, value }) => (
        <div
          key={kind}
          className={`product-identifier product-identifier--${kind}`}
          data-product-identifier={kind}
        >
          <dt className="product-identifier-label">
            {kind === "barcode" ? (
              <svg
                className="product-identifier-mark"
                width="16"
                height="16"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path
                  d="M3 7V5a2 2 0 0 1 2-2h2m6 0h2a2 2 0 0 1 2 2v2m0 6v2a2 2 0 0 1-2 2h-2m-6 0H5a2 2 0 0 1-2-2v-2"
                  strokeWidth="1.25"
                />
                <path d="M6.5 7v6m4-6v6m3-6v6" strokeWidth="1.5" />
              </svg>
            ) : null}
            {label}
          </dt>
          <dd
            className="product-identifier-value"
            title={value}
            dir={kind === "model" ? "auto" : "ltr"}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
