"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ZoomIn, ZoomOut } from "lucide-react";
import { ProductGalleryMedia } from "./product-gallery-media";
import {
  ProductMedia,
  type ProductImageSubject,
  type ProductImageStatus,
} from "./product-media";

const MIN_ZOOM = 1.25;
const MAX_ZOOM = 5;
const ZOOM_STEP = 0.25;
const IMAGE_SIZES = "(max-width: 380px) 600px, 800px";

/** A movable circular lens; pointer motion only updates local CSS variables. */
export function ProductImageMagnifier({
  product,
  src,
  imageKey,
  alt,
  locale,
  active,
  counter,
  sizes = IMAGE_SIZES,
  imageClassName = "sf-hover-preview-image",
  fallback,
  annotation,
  fetchPriority,
  priority,
  escapeScope = "document",
  togglePortalTarget,
}: {
  product: ProductImageSubject;
  src?: string;
  imageKey?: string;
  alt: string;
  locale: "he" | "en";
  active: boolean;
  counter?: ReactNode;
  sizes?: string;
  imageClassName?: string;
  fallback?: ReactNode;
  annotation?: ReactNode;
  fetchPriority?: "high" | "low" | "auto";
  priority?: boolean;
  escapeScope?: "document" | "local";
  /**
   * Optional toolbar slot. The storefront card preview moves its toggle next to
   * the close button, while the detail page keeps it in the image tools row.
   */
  togglePortalTarget?: HTMLElement | null;
}) {
  const he = locale === "he";
  const mediaKey = `${product.id}:${imageKey ?? ""}:${src ?? ""}`;
  const initialImageState = {
    key: mediaKey,
    status: (src ? "loading" : "unavailable") as ProductImageStatus,
    enabled: false,
    zoom: 2,
  };
  const [imageState, setImageState] = useState(initialImageState);
  // Reset image-specific state without replacing the stage, toolbar or portal.
  if (imageState.key !== mediaKey) setImageState(initialImageState);
  const currentImage =
    imageState.key === mediaKey ? imageState : initialImageState;
  const { enabled, zoom, status } = currentImage;
  const ready = status === "ready";
  const zoomRef = useRef(2);
  const stageRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  const pointRef = useRef({ x: 50, y: 50 });
  const stageId = useId();
  const helpId = useId();
  const rangeId = useId();
  const zoomed = enabled && ready && active;
  const toggleLabel = zoomed
    ? he
      ? "כיבוי זכוכית המגדלת"
      : "Turn off magnifier"
    : he
      ? "הגדלת התמונה"
      : "Magnify image";
  const formattedZoom = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2,
  }).format(zoom);

  const updateLens = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const size = Math.min(144, width * 0.6, height * 0.85);
    const radius = size / 2;
    const x = (pointRef.current.x / 100) * width;
    const y = (pointRef.current.y / 100) * height;
    const centerX = Math.max(radius + 2, Math.min(width - radius - 2, x));
    const centerY = Math.max(radius + 2, Math.min(height - radius - 2, y));
    const variables = {
      "--magnifier-x": `${pointRef.current.x}%`,
      "--magnifier-y": `${pointRef.current.y}%`,
      "--magnifier-scale": String(zoomRef.current),
      "--magnifier-size": `${size}px`,
      "--magnifier-left": `${centerX - radius}px`,
      "--magnifier-top": `${centerY - radius}px`,
      "--magnifier-stage-width": `${width}px`,
      "--magnifier-stage-height": `${height}px`,
      "--magnifier-view-left": `${radius - x * zoomRef.current}px`,
      "--magnifier-view-top": `${radius - y * zoomRef.current}px`,
    };
    for (const [name, value] of Object.entries(variables))
      stage.style.setProperty(name, value);
  }, []);

  useLayoutEffect(() => {
    zoomRef.current = 2;
    pointRef.current = { x: 50, y: 50 };
    updateLens();
  }, [mediaKey, updateLens]);

  const handleImageStatusChange = useCallback(
    (nextStatus: ProductImageStatus) => {
      setImageState((current) =>
        current.key === mediaKey && current.status !== nextStatus
          ? { ...current, status: nextStatus }
          : current,
      );
    },
    [mediaKey],
  );

  const changeZoom = useCallback(
    (value: number) => {
      const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value));
      zoomRef.current = next;
      setImageState((current) =>
        current.key === mediaKey ? { ...current, zoom: next } : current,
      );
      updateLens();
    },
    [mediaKey, updateLens],
  );

  const moveTo = (x: number, y: number) => {
    const point = {
      x: Math.max(0, Math.min(100, x)),
      y: Math.max(0, Math.min(100, y)),
    };
    pointRef.current = point;
    updateLens();
  };

  const magnifierToggle =
    src && status !== "unavailable" ? (
      <button
        ref={buttonRef}
        type="button"
        className="sf-image-magnifier-toggle"
        aria-label={toggleLabel}
        aria-pressed={zoomed}
        aria-controls={stageId}
        disabled={!ready || !active}
        aria-busy={!ready || undefined}
        onClick={() => {
          moveTo(50, 50);
          setImageState((current) => ({ ...current, enabled: !zoomed }));
          if (!zoomed) {
            requestAnimationFrame(() =>
              stageRef.current?.focus({ preventScroll: !togglePortalTarget }),
            );
          }
        }}
      >
        {zoomed ? (
          <ZoomOut size={16} aria-hidden="true" />
        ) : (
          <ZoomIn size={16} aria-hidden="true" />
        )}
        <span
          className="sf-image-magnifier-tooltip"
          aria-hidden="true"
          dir={he ? "rtl" : "ltr"}
        >
          {toggleLabel}
        </span>
      </button>
    ) : null;
  const placedMagnifierToggle =
    togglePortalTarget === undefined
      ? magnifierToggle
      : togglePortalTarget
        ? createPortal(magnifierToggle, togglePortalTarget)
        : null;

  useEffect(() => {
    const stage = stageRef.current;
    if (!zoomed || !stage) return;
    updateLens();
    const observer = new ResizeObserver(updateLens);
    observer.observe(stage);
    const handleWheel = (event: WheelEvent) => {
      // Leave browser pinch/page zoom shortcuts intact.
      if (event.ctrlKey || event.metaKey || event.deltaY === 0) return;
      event.preventDefault();
      event.stopPropagation();
      changeZoom(zoomRef.current + (event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP));
    };
    stage.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      observer.disconnect();
      stage.removeEventListener("wheel", handleWheel);
    };
  }, [zoomed, updateLens, changeZoom]);

  useEffect(() => {
    if (!zoomed) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (
        escapeScope === "local" &&
        (!(event.target instanceof Node) ||
          (!stageRef.current?.contains(event.target) &&
            !toolsRef.current?.contains(event.target)))
      )
        return;
      // The first Escape leaves magnification; the next closes the preview.
      event.preventDefault();
      event.stopPropagation();
      setImageState((current) => ({ ...current, enabled: false }));
      buttonRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", handleEscape, true);
    return () => document.removeEventListener("keydown", handleEscape, true);
  }, [zoomed, escapeScope]);

  return (
    <>
      <div
        id={stageId}
        ref={stageRef}
        className="sf-hover-preview-image-stage"
        data-magnified={zoomed || undefined}
        tabIndex={zoomed ? 0 : undefined}
        role="group"
        aria-label={he ? "תמונת המוצר בהגדלה" : "Product image magnifier"}
        aria-describedby={zoomed ? helpId : undefined}
        onPointerDown={(event) => {
          if (!zoomed || !event.isPrimary) return;
          if (event.pointerType !== "mouse") {
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          const box = event.currentTarget.getBoundingClientRect();
          moveTo(
            ((event.clientX - box.left) / box.width) * 100,
            ((event.clientY - box.top) / box.height) * 100,
          );
        }}
        onPointerMove={(event) => {
          if (!zoomed || !event.isPrimary) return;
          if (event.pointerType !== "mouse" && !event.buttons) return;
          const box = event.currentTarget.getBoundingClientRect();
          moveTo(
            ((event.clientX - box.left) / box.width) * 100,
            ((event.clientY - box.top) / box.height) * 100,
          );
        }}
        onKeyDown={(event) => {
          if (!zoomed || event.altKey || event.ctrlKey || event.metaKey) return;
          const deltas: Record<string, [number, number]> = {
            ArrowLeft: [-10, 0],
            ArrowRight: [10, 0],
            ArrowUp: [0, -10],
            ArrowDown: [0, 10],
          };
          const delta = deltas[event.key];
          if (!delta && event.key !== "Home") return;
          event.preventDefault();
          event.stopPropagation();
          moveTo(
            delta ? pointRef.current.x + delta[0] : 50,
            delta ? pointRef.current.y + delta[1] : 50,
          );
        }}
      >
        <ProductGalleryMedia
          key={product.id}
          imageKey={imageKey}
          product={product}
          src={src}
          alt={alt}
          sizes={sizes}
          className={imageClassName}
          onImageStatusChange={handleImageStatusChange}
          fallback={fallback}
          annotation={annotation}
          fetchPriority={fetchPriority}
          priority={priority}
        />
        {zoomed ? (
          <div className="sf-image-magnifier-lens" aria-hidden="true">
            <div className="sf-image-magnifier-view">
              <ProductMedia
                product={product}
                src={src}
                alt=""
                sizes={sizes}
                loading="eager"
                className="sf-image-magnifier-image"
              />
            </div>
          </div>
        ) : null}
      </div>
      {status !== "unavailable" || counter ? (
        <div ref={toolsRef} className="sf-hover-preview-image-tools">
          {counter}
          {placedMagnifierToggle}
          {zoomed ? (
            <label
              className="sf-image-magnifier-controls"
              htmlFor={rangeId}
              dir="ltr"
            >
              <span className="sr-only">
                {he ? "רמת ההגדלה" : "Zoom level"}
              </span>
              <input
                id={rangeId}
                type="range"
                min={MIN_ZOOM}
                max={MAX_ZOOM}
                step={ZOOM_STEP}
                value={zoom}
                aria-label={he ? "רמת ההגדלה" : "Zoom level"}
                aria-valuetext={`${formattedZoom}×`}
                onChange={(event) =>
                  changeZoom(event.currentTarget.valueAsNumber)
                }
                onKeyDown={(event) => {
                  if (
                    [
                      "ArrowLeft",
                      "ArrowRight",
                      "ArrowUp",
                      "ArrowDown",
                      "Home",
                      "End",
                      "PageUp",
                      "PageDown",
                    ].includes(event.key)
                  )
                    event.stopPropagation();
                }}
              />
              <output
                className="sf-image-magnifier-power"
                htmlFor={rangeId}
                aria-hidden="true"
              >
                {formattedZoom}×
              </output>
            </label>
          ) : null}
        </div>
      ) : null}
      <span id={helpId} className="sr-only" role="status">
        {zoomed
          ? he
            ? "בחרו רמת הגדלה במחוון או בגלילה מעל התמונה. הזיזו את זכוכית המגדלת עם הסמן, בגרירה או בחצים. Home מחזיר למרכז; Escape מכבה."
            : "Choose zoom with the slider or scroll over the image. Move the lens with the pointer, drag, or arrow keys. Home recenters; Escape turns it off."
          : ""}
      </span>
    </>
  );
}
