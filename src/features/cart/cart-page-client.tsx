"use client";

import { useRef } from "react";
import { useAnimationSettings } from "@/components/motion/animation-provider";
import { RevealImage as Image } from "@/components/ui/reveal-image";
import { CartSkeleton } from "./cart-skeleton";
import { ShoppingCount } from "./shopping-count";
import Link from "@/components/motion/motion-link";
import {
  ArrowRight,
  Minus,
  Plus,
  ReceiptText,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { useCart } from "@/features/cart/cart-context";
import { cartCopy } from "@/features/cart/cart-copy";
import { ProductIdentifiers } from "@/features/catalog/product-identifiers";
import { WishlistButton } from "@/features/wishlist/wishlist-button";
import { withLocale } from "@/lib/i18n";
import { isAllowedProductImageSource } from "@/lib/catalog/product-image-source";
import { ShoppingEmptyState, ShoppingPageHeading } from "./shopping-page";
import { cartVariantKey } from "./cart-variant-details";
import { useCartVariantDetails } from "./use-cart-variant-details";
import {
  cartLineId,
  cartUnitTotal,
  checkoutCartLines,
  MAX_CHECKOUT_LINES,
  formatCartPrice as formatPrice,
} from "./cart-items";

export function CartPageClient({ locale }: { locale: "he" | "en" }) {
  const {
    items,
    itemCount,
    subtotal,
    hydrated,
    syncIssue,
    updateQuantity,
    removeItem,
  } = useCart();
  const copy = cartCopy[locale];
  const enhanced = useAnimationSettings().appearanceVersion === "2";
  const heading = useRef<HTMLHeadingElement>(null);
  const variantDetails = useCartVariantDetails(items, hydrated);
  const lineLimitExceeded =
    checkoutCartLines(items).length > MAX_CHECKOUT_LINES;

  if (!hydrated) {
    return syncIssue ? null : <CartSkeleton locale={locale} />;
  }

  return (
    <div className="sf-cart-page sf-cart-page--cart">
      <div className="miro-container sf-shopping-container">
        <ShoppingPageHeading
          locale={locale}
          page="cart"
          title={copy.cartTitle}
          itemCount={itemCount}
          headingRef={heading}
        />

        {items.length === 0 ? (
          <ShoppingEmptyState
            locale={locale}
            page="cart"
            title={copy.emptyTitle}
          >
            {copy.emptyText}
          </ShoppingEmptyState>
        ) : (
          <div className="sf-cart-layout">
            <section className="sf-cart-items" aria-label={copy.cartTitle}>
              {items.map((item, index) => {
                const key = cartLineId(item);
                const titleId = `cart-product-${index}`;
                const details = item.variantId
                  ? variantDetails.get(
                      cartVariantKey(item.productId, item.variantId),
                    )
                  : undefined;
                const variantLabel =
                  details &&
                  (locale === "he"
                    ? details.colorHe?.trim() || details.colorEn?.trim()
                    : details.colorEn?.trim() || details.colorHe?.trim());
                const productHref = withLocale(
                  locale,
                  `store/${item.category}/${item.slug}`,
                );
                const removeLine = () => {
                  removeItem(item.productId, item.variantId, key);
                  heading.current?.focus();
                };
                return (
                  <article className="sf-cart-item" key={key}>
                    <Link
                      href={productHref}
                      className="sf-cart-item-media"
                      aria-label={`${locale === "he" ? "פרטי מוצר" : "Product details"}: ${item.name}`}
                    >
                      {isAllowedProductImageSource(item.imageUrl) ? (
                        <Image
                          src={item.imageUrl}
                          loading={index < 3 ? "eager" : "lazy"}
                          alt=""
                          fill
                          sizes="(max-width: 520px) 72px, 104px"
                          className="sf-cart-item-image"
                          unoptimized={item.imageUrl
                            .toLowerCase()
                            .includes(".svg")}
                        />
                      ) : (
                        <ShoppingBag size={28} aria-hidden="true" />
                      )}
                    </Link>
                    <div className="sf-cart-item-copy">
                      <h2 id={titleId}>
                        <Link href={productHref}>
                          <bdi>{item.name}</bdi>
                        </Link>
                      </h2>
                      <p className="sf-cart-unit-price">
                        <bdi>{formatPrice(item.unitPrice, locale, "—")}</bdi>
                        <span>{copy.unitPrice}</span>
                      </p>
                      {details ? (
                        <div className="sf-cart-configuration">
                          <p className="sf-cart-variant">
                            <span>{copy.variant}</span>
                            <bdi>
                              {variantLabel ||
                                (details.isDefault
                                  ? copy.defaultVariant
                                  : copy.selectedVariant)}
                            </bdi>
                          </p>
                          <ProductIdentifiers
                            locale={locale}
                            compact
                            sku={details.sku}
                            barcode={details.barcode}
                            className="sf-cart-identifiers"
                          />
                        </div>
                      ) : null}
                      {!!item.optionalOffers?.length && (
                        <ul className="sf-cart-optional-offers">
                          {item.optionalOffers.map((offer) => (
                            <li key={offer.id}>
                              <Link
                                href={withLocale(
                                  locale,
                                  `store/${offer.category}/${offer.slug}`,
                                )}
                              >
                                <bdi>{offer.label || offer.name}</bdi>
                              </Link>
                              <span dir="ltr">
                                <bdi>
                                  {formatPrice(offer.unitPrice, locale, "—")}
                                </bdi>
                                {" × "}
                                {item.quantity}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="sf-cart-item-footer">
                      <div className="sf-cart-item-controls">
                        <div
                          className="sf-cart-stepper"
                          role="group"
                          aria-label={copy.quantity}
                          aria-describedby={titleId}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (item.quantity === 1) {
                                removeLine();
                                return;
                              }
                              updateQuantity(
                                item.productId,
                                item.variantId,
                                item.quantity - 1,
                                key,
                              );
                            }}
                            aria-label={copy.decreaseQuantity}
                          >
                            <Minus size={16} aria-hidden="true" />
                          </button>
                          <output aria-live="polite">
                            <ShoppingCount value={item.quantity} />
                          </output>
                          <button
                            type="button"
                            onClick={() =>
                              updateQuantity(
                                item.productId,
                                item.variantId,
                                item.quantity + 1,
                                key,
                              )
                            }
                            aria-label={copy.increaseQuantity}
                          >
                            <Plus size={16} aria-hidden="true" />
                          </button>
                        </div>
                        {enhanced ? (
                          <WishlistButton
                            productId={item.productId}
                            locale={locale}
                            descriptionId={titleId}
                            iconOnly
                          />
                        ) : null}
                        <button
                          type="button"
                          className="sf-cart-remove"
                          aria-describedby={titleId}
                          onClick={removeLine}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                          {copy.remove}
                        </button>
                      </div>
                      <div className="sf-cart-item-total">
                        <span>{copy.lineTotal}</span>
                        <strong className="sf-cart-line-total">
                          <bdi>
                            {formatPrice(
                              cartUnitTotal(item) * item.quantity,
                              locale,
                              "—",
                            )}
                          </bdi>
                        </strong>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>

            <aside
              className="sf-cart-summary"
              aria-labelledby="cart-summary-title"
            >
              <h2 id="cart-summary-title">
                <ReceiptText size={20} aria-hidden="true" />
                {copy.summary}
              </h2>
              <div>
                <span>{copy.subtotal}</span>
                <strong>
                  <bdi>{formatPrice(subtotal, locale, "—")}</bdi>
                </strong>
              </div>
              <p>{copy.estimateNote}</p>
              {lineLimitExceeded ? (
                <>
                  <p className="sf-cart-limit-note" role="status">
                    {copy.tooManyLines}
                  </p>
                  <button
                    type="button"
                    className="miro-button miro-button-primary"
                    disabled
                  >
                    {copy.checkout}
                  </button>
                </>
              ) : (
                <Link
                  href={withLocale(locale, "checkout")}
                  className="miro-button miro-button-primary"
                >
                  {copy.checkout}
                  <ArrowRight
                    className="sf-shopping-arrow"
                    size={18}
                    aria-hidden="true"
                  />
                </Link>
              )}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
