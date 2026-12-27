"use client";
import {
  useAnimationFeature,
  useAnimationSettings,
} from "@/components/motion/animation-provider";
import { useRailInteraction } from "@/components/motion/use-rail-interaction";
import {
  ProductIdentifiers,
  getProductIdentifierVariant,
} from "./product-identifiers";

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { OverflowLabel } from "./overflow-label";
import { ProductCard } from "./product-card";
import { ProductMedia } from "./product-media";
import { AddToCartButton } from "@/features/cart/add-to-cart-button";
import { useStoreDesign } from "@/features/store-design/design-context";
import Link from "@/components/motion/motion-link";
import { ArrowDown, ArrowUpRight, Eye, Pause, Play } from "lucide-react";
import { storeCopy } from "@/features/catalog/store-copy";
import type { Product } from "@/features/catalog/product-data";
import {
  formatPrice,
  getDiscountPercent,
  priceBeforeVat,
} from "@/lib/catalog/pricing";
import { isAllowedProductImageSource } from "@/lib/catalog/product-image-source";
import { StickerCluster } from "@/features/catalog/product-promo-badge";
import { ProductHoverPreview } from "@/features/catalog/product-hover-preview";
import { PRODUCT_PREVIEW_HOVER_ENABLED } from "@/features/catalog/product-preview-triggers";
import { usePreviewHoverDismissal } from "./use-preview-hover-dismissal";
import { usePreviewLongPress } from "./use-preview-long-press";

interface ProductMovingRailProps {
  featuredProducts: Product[];
  eagerProductIds: string[];
  locale: "he" | "en";
  className?: string;
}

function subscribeToReducedMotion(callback: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

/** Version 2 uses the canonical card in both rails and grids. */
export function RailProduct({
  product,
  locale,
  isDuplicate = false,
  copyIndex = isDuplicate ? 1 : 0,
  priority = false,
  eager = false,
  onPreviewChange,
}: {
  product: Product;
  locale: "he" | "en";
  isDuplicate?: boolean;
  copyIndex?: number;
  priority?: boolean;
  eager?: boolean;
  onPreviewChange: (id: string, open: boolean) => void;
}) {
  const enhanced = useAnimationSettings().appearanceVersion === "2";
  const onVisibilityChange = useCallback(
    (open: boolean) =>
      onPreviewChange(
        `${product.id}:${isDuplicate ? `copy-${copyIndex}` : "original"}`,
        open,
      ),
    [product.id, isDuplicate, copyIndex, onPreviewChange],
  );
  return enhanced ? (
    <ProductCard
      product={product}
      locale={locale}
      variant="rail"
      isDuplicate={isDuplicate}
      priority={priority}
      eager={eager}
      onPreviewVisibilityChange={onVisibilityChange}
    />
  ) : (
    <LegacyRailProduct
      product={product}
      locale={locale}
      isDuplicate={isDuplicate}
      copyIndex={copyIndex}
      priority={priority}
      eager={eager}
      onPreviewChange={onPreviewChange}
    />
  );
}

function LegacyRailProduct({
  product,
  locale,
  isDuplicate = false,
  copyIndex = isDuplicate ? 1 : 0,
  priority = false,
  eager = false,
  onPreviewChange,
}: {
  product: Product;
  locale: "he" | "en";
  isDuplicate?: boolean;
  copyIndex?: number;
  priority?: boolean;
  eager?: boolean;
  onPreviewChange: (id: string, open: boolean) => void;
}) {
  const enhancedBadges = useAnimationSettings().appearanceVersion === "2";
  const [showPreview, setShowPreview] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const sourceRef = useRef<HTMLAnchorElement | null>(null);
  const actionsRef = useRef<HTMLDivElement | null>(null);
  const [openedExplicitly, setOpenedExplicitly] = useState(false);
  const { canHover, dismissHover, clearDismissal, trackPointer } =
    usePreviewHoverDismissal(sourceRef);
  const openExplicitly = useCallback(() => {
    clearDismissal();
    setOpenedExplicitly(true);
    setShowPreview(true);
  }, [clearDismissal]);
  const longPress = usePreviewLongPress(sourceRef, openExplicitly);
  const closePreview = useCallback(
    (explicit: boolean) => {
      dismissHover(explicit);
      setShowPreview(false);
    },
    [dismissHover],
  );
  const keepPreviewOpen = useCallback(() => setShowPreview(true), []);
  const onVisibilityChange = useCallback(
    (open: boolean) =>
      onPreviewChange(
        `${product.id}:${isDuplicate ? `copy-${copyIndex}` : "original"}`,
        open,
      ),
    [product.id, isDuplicate, copyIndex, onPreviewChange],
  );

  const previewButtonRef = useRef<HTMLButtonElement | null>(null);
  const copy = storeCopy[locale];
  const primaryImage = product.images[0] ?? null;
  const identifierVariant = getProductIdentifierVariant(product.variants);
  const effectivePrice = product.priceIls;
  const netPrice = priceBeforeVat(effectivePrice, product.vatRate);
  const compareAtPrice = product.compareAtPrice ?? null;
  const discountPercent = getDiscountPercent(compareAtPrice, effectivePrice);
  const formattedPrice = formatPrice(
    effectivePrice,
    locale,
    copy.priceUnpublished,
  );
  const altText =
    locale === "he"
      ? (primaryImage?.altHe ?? product.name)
      : (primaryImage?.altEn ?? product.name);
  const openOnHover = (event: React.PointerEvent<HTMLElement>) => {
    if (!PRODUCT_PREVIEW_HOVER_ENABLED) return;
    if (event.pointerType !== "mouse") return;
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (!canHover()) return;
    if (showPreview) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches)
      return;
    setOpenedExplicitly(false);
    setShowPreview(true);
  };

  return (
    <div
      ref={cardRef}
      className="sf-moving-rail-card-shell"
      data-preview-intent={showPreview || undefined}
      data-preview-pressing={longPress.isPressing || undefined}
      onPointerMoveCapture={trackPointer}
      onPointerOutCapture={trackPointer}
    >
      <ProductHoverPreview
        product={product}
        locale={locale}
        isOpen={showPreview}
        onClose={closePreview}
        onKeepOpen={keepPreviewOpen}
        onVisibilityChange={onVisibilityChange}
        triggerRef={cardRef}
        hoverSourceRef={sourceRef}
        actionsRef={actionsRef}
        focusOnOpen={openedExplicitly}
        returnFocusRef={previewButtonRef}
      />
      <Link
        ref={sourceRef}
        href={`/${locale}/store/${product.category}/${product.slug}`}
        className="sf-moving-rail-card"
        data-preview-source="true"
        aria-label={`${product.name}, ${formattedPrice}`}
        tabIndex={isDuplicate ? -1 : undefined}
        prefetch={false}
        dir={locale === "he" ? "rtl" : "ltr"}
        onPointerDown={longPress.onPointerDown}
        onContextMenu={longPress.onContextMenu}
        onPointerEnter={openOnHover}
        onPointerMove={openOnHover}
        onPointerLeave={(event) => {
          if (event.pointerType !== "mouse") return;
          if (!event.currentTarget.contains(event.target as Node)) return;
          if (
            event.relatedTarget instanceof Element &&
            event.relatedTarget.closest(".sf-hover-preview")
          )
            return;
          clearDismissal();
          if (window.matchMedia("(hover: hover) and (pointer: fine)").matches)
            setShowPreview(false);
        }}
        onFocusCapture={(event) => {
          // Focus inside the body portal is managed by the preview itself.
          if (!event.currentTarget.contains(event.target as Node)) return;
          if (
            !(event.target instanceof Element) ||
            !event.target.matches(":focus-visible")
          )
            return;
          if (!isDuplicate) {
            setOpenedExplicitly(false);
            setShowPreview(true);
          }
        }}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.target as Node)) return;
          const nextTarget = event.relatedTarget;
          const movedIntoPreview =
            nextTarget instanceof Element &&
            nextTarget.closest(".sf-hover-preview") !== null;
          if (!event.currentTarget.contains(nextTarget) && !movedIntoPreview) {
            setShowPreview(false);
          }
        }}
      >
        {enhancedBadges &&
        product.promoBadges &&
        product.promoBadges.length > 0 ? (
          <StickerCluster
            badges={product.promoBadges}
            locale={locale}
            maxVisible={2}
          />
        ) : null}
        <div className="sf-moving-rail-media" data-product-section="image">
          <ProductMedia
            product={product}
            src={primaryImage?.url}
            alt={altText}
            sizes="(max-width: 600px) 11.5rem, 14.5rem"
            loading={priority || eager ? "eager" : undefined}
            fetchPriority={priority ? "high" : undefined}
            priority={priority}
            className="sf-moving-rail-image"
          />
          {!enhancedBadges &&
          product.promoBadges &&
          product.promoBadges.length > 0 ? (
            <StickerCluster
              badges={product.promoBadges}
              locale={locale}
              maxVisible={2}
            />
          ) : null}
          <span className="sf-moving-rail-open" aria-hidden="true">
            <ArrowUpRight size={15} />
          </span>
        </div>
        <div className="sf-moving-rail-content">
          <div
            className="sf-moving-rail-summary"
            data-product-section="details"
          >
            <p className="sf-moving-rail-category" dir="auto">
              {product.categoryLabel ?? product.category}
            </p>
            <h3 className="sf-moving-rail-title" dir="auto">
              <OverflowLabel>{product.name}</OverflowLabel>
            </h3>
            <ProductIdentifiers
              sku={identifierVariant?.sku}
              barcode={identifierVariant?.barcode}
              locale={locale}
              compact
            />
          </div>
          <div className="sf-moving-rail-price" data-product-section="pricing">
            <div className="sf-price-display__amount">
              <strong dir="auto">{formattedPrice}</strong>
              {effectivePrice !== null && (
                <small>{locale === "he" ? "כולל מע״מ" : "incl. VAT"}</small>
              )}
              {netPrice !== null && (
                <small dir="auto">
                  {formatPrice(netPrice, locale, copy.priceUnpublished)}{" "}
                  {locale === "he" ? "ללא מע״מ" : "excl. VAT"}
                </small>
              )}
            </div>
            {discountPercent !== null && compareAtPrice ? (
              <>
                <span className="sf-moving-rail-compare-at" dir="auto">
                  {formatPrice(compareAtPrice, locale, copy.priceUnpublished)}
                </span>
                <span className="sf-moving-rail-discount">
                  -{discountPercent}%
                </span>
              </>
            ) : null}
            {effectivePrice === null ? <span>{copy.demoPrice}</span> : null}
          </div>
        </div>
      </Link>
      <div
        ref={actionsRef}
        className="sf-moving-rail-actions"
        data-product-section="actions"
        onPointerEnter={() => {
          longPress.cancel();
          setShowPreview(false);
        }}
        onFocusCapture={() => {
          longPress.cancel();
          setShowPreview(false);
        }}
      >
        <Link
          href={`/${locale}/store/${product.category}/${product.slug}`}
          className="sf-moving-rail-details-link"
          aria-label={`${copy.details}: ${product.name}`}
          tabIndex={isDuplicate ? -1 : undefined}
          prefetch={false}
        >
          {copy.details}
          <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
        {!isDuplicate &&
        effectivePrice !== null &&
        product.stockState !== "out" ? (
          <div className="sf-moving-rail-cart">
            <AddToCartButton
              compact
              locale={locale}
              item={{
                productId: product.id,
                variantId:
                  (
                    product.variants.find(
                      (v) => v.isDefault && v.stockQty > 0,
                    ) ?? product.variants.find((v) => v.stockQty > 0)
                  )?.id ?? null,
                slug: product.slug,
                category: product.category,
                name: product.name,
                imageUrl: primaryImage?.url ?? null,
                unitPrice: effectivePrice,
              }}
            />
          </div>
        ) : null}
        {!isDuplicate ? (
          <button
            ref={previewButtonRef}
            type="button"
            className="sf-moving-rail-preview-button"
            aria-label={`${locale === "he" ? "תצוגה מקדימה" : "Quick preview"}: ${product.name}`}
            aria-haspopup="dialog"
            aria-expanded={showPreview}
            onClick={openExplicitly}
          >
            <Eye size={15} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function ProductMovingRail({
  featuredProducts,
  eagerProductIds,
  locale,
  className = "",
}: ProductMovingRailProps) {
  const isRtl = locale === "he";
  const { products: motion } = useStoreDesign();
  const [previews, setPreviews] = useState<string[]>([]);
  const onPreviewChange = useCallback(
    (id: string, open: boolean) =>
      setPreviews((current) =>
        open
          ? current.includes(id)
            ? current
            : [...current, id]
          : current.includes(id)
            ? current.filter((key) => key !== id)
            : current,
      ),
    [],
  );
  const firstImageIndex = featuredProducts.findIndex((product) =>
    isAllowedProductImageSource(product.images[0]?.url),
  );
  const prefersReducedMotion = usePrefersReducedMotion();
  const ambientMotion = useAnimationFeature("ambientMotion");
  const enhanced = useAnimationSettings().appearanceVersion === "2";
  const shouldAnimate =
    ambientMotion && !prefersReducedMotion && featuredProducts.length > 0;
  const viewportRef = useRef<HTMLDivElement>(null);
  const { interactionPaused, stopGlide } = useRailInteraction(viewportRef, {
    available: featuredProducts.length > 0,
    productRail: true,
    loop: shouldAnimate ? "sf-rail-scroll" : undefined,
    reverse: isRtl,
    previewOpen: previews.length > 0,
  });
  const trackRef = useRef<HTMLDivElement | null>(null);
  const segmentRef = useRef<HTMLDivElement | null>(null);
  const [copyCount, setCopyCount] = useState(1);
  const [manualPaused, setManualPaused] = useState(false);
  const isPaused = manualPaused || interactionPaused;

  const updateAnimationMetrics = useCallback(() => {
    const track = trackRef.current;
    const segment = segmentRef.current;
    const viewport = viewportRef.current;
    if (!track || !segment || !viewport) return;
    const gap = Number.parseFloat(getComputedStyle(track).columnGap) || 0;
    const shift = segment.getBoundingClientRect().width + gap;
    if (shift <= 0) return;
    const duration = shift / motion.pixelsPerSecond;
    const previousShift = Math.abs(
      parseFloat(track.style.getPropertyValue("--sf-rail-shift")),
    );
    const previousDuration =
      parseFloat(track.style.getPropertyValue("--sf-rail-duration")) * 1000;
    const changed =
      previousShift !== shift || previousDuration !== duration * 1000;
    const animation =
      changed && previousShift > 0 && previousDuration > 0
        ? track
            .getAnimations()
            .find(
              (entry) =>
                entry instanceof CSSAnimation &&
                entry.animationName === "sf-rail-scroll",
            )
        : undefined;
    const offset = animation
      ? ((Number(animation.currentTime ?? 0) % previousDuration) *
          previousShift) /
        previousDuration
      : 0;
    track.style.setProperty("--sf-rail-shift", `${isRtl ? shift : -shift}px`);
    track.style.setProperty("--sf-rail-duration", `${duration}s`);
    if (animation) {
      // Resolve the new duration before seeking to the previous visual offset.
      track.getAnimations();
      animation.currentTime =
        ((offset % shift) / motion.pixelsPerSecond) * 1000;
    }
    // Keep the viewport covered even when the selected products form a short group.
    const copies = Math.max(1, Math.ceil(viewport.clientWidth / shift));
    setCopyCount((previous) => (previous === copies ? previous : copies));
  }, [isRtl, motion.pixelsPerSecond]);

  useLayoutEffect(() => {
    if (!shouldAnimate) return;
    const viewport = viewportRef.current;
    const segment = segmentRef.current;
    if (!viewport || !segment) return;
    const observer = new ResizeObserver(updateAnimationMetrics);
    observer.observe(viewport);
    observer.observe(segment);
    updateAnimationMetrics();
    return () => observer.disconnect();
  }, [shouldAnimate, updateAnimationMetrics]);

  if (featuredProducts.length === 0) return null;

  const eyebrow = isRtl ? "בחירת MIRO" : "MIRO SELECTION";
  const title = isRtl ? "מוצרים שכדאי להכיר" : "Products worth knowing";
  const description = isRtl
    ? "מוצרים נבחרים, רבי־מכר ומבצעים עדכניים — בתנועה רגועה שאפשר לעצור בכל רגע."
    : "Selected products, best sellers and current offers in a calm rail you can pause at any time.";
  const pauseLabel = isRtl ? "עצירת פס המוצרים" : "Pause product rail";
  const playLabel = isRtl ? "הפעלת פס המוצרים" : "Play product rail";
  const shortSelection =
    enhanced && !shouldAnimate && featuredProducts.length <= 3;

  const renderSegment = (index: number) => (
    <div
      key={index}
      ref={index === 0 ? segmentRef : undefined}
      className="sf-moving-rail-segment"
      aria-hidden={index > 0 || undefined}
    >
      {featuredProducts.map((product, itemIndex) => {
        const eager = eagerProductIds.includes(product.id);
        const priority = index === 0 && eager && itemIndex === firstImageIndex;
        return (
          <div key={product.id} className="sf-moving-rail-item" role="listitem">
            <RailProduct
              product={product}
              locale={locale}
              isDuplicate={index > 0}
              copyIndex={index}
              priority={priority}
              eager={eager}
              onPreviewChange={onPreviewChange}
            />
          </div>
        );
      })}
    </div>
  );

  return (
    <section
      className={`sf-moving-rail-section ${className}`}
      data-short-selection={shortSelection || undefined}
      aria-labelledby="featured-products-title"
      dir={isRtl ? "rtl" : "ltr"}
    >
      <div className="miro-container">
        <div className="sf-moving-rail-header">
          <div>
            <p className="sf-eyebrow">{eyebrow}</p>
            <h2 id="featured-products-title">{title}</h2>
            <p className="sf-moving-rail-description">
              {enhanced
                ? isRtl
                  ? "מוצרים נבחרים, רבי־מכר ומבצעים עדכניים."
                  : "Selected products, best sellers and current offers."
                : description}
            </p>
            {shortSelection && (
              <a className="sf-selection-browse" href="#store-items">
                {storeCopy[locale].all}
                <ArrowDown size={17} aria-hidden="true" />
              </a>
            )}
          </div>
          {shouldAnimate ? (
            <button
              type="button"
              className="sf-moving-rail-toggle"
              onClick={() => {
                stopGlide();
                setManualPaused((paused) => !paused);
              }}
              aria-label={manualPaused ? playLabel : pauseLabel}
              aria-pressed={manualPaused}
            >
              {manualPaused ? (
                <Play size={15} aria-hidden="true" />
              ) : (
                <Pause size={15} aria-hidden="true" />
              )}
              <span>{manualPaused ? playLabel : pauseLabel}</span>
            </button>
          ) : null}
        </div>

        <div
          ref={viewportRef}
          className="sf-moving-rail-viewport"
          role="group"
          aria-labelledby="featured-products-title"
          tabIndex={0}
          data-paused={isPaused || undefined}
          data-static={!shouldAnimate || undefined}
        >
          <div
            ref={trackRef}
            className="sf-moving-rail-track"
            role="list"
            aria-label={title}
          >
            {renderSegment(0)}
            {shouldAnimate
              ? Array.from({ length: copyCount }, (_, index) =>
                  renderSegment(index + 1),
                )
              : null}
          </div>
        </div>
      </div>
    </section>
  );
}
