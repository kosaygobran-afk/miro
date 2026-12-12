"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type RefObject,
  type CSSProperties,
} from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useReducedMotion } from "@/features/store-design/use-reduced-motion";
import { useRailInteraction } from "@/components/motion/use-rail-interaction";

type HeadlineRailProps = ComponentPropsWithoutRef<"div"> & {
  enhanced: boolean;
  stepLabels?: readonly [string, string];
  scrollLabel: string;
  viewportRef?: RefObject<HTMLDivElement | null>;
};

/** Share an on-demand scrollbar across the storefront's headline rows. */
export function HeadlineRail({
  enhanced,
  scrollLabel,
  stepLabels,
  viewportRef,
  className,
  children,
  ...props
}: HeadlineRailProps) {
  const localRef = useRef<HTMLDivElement>(null);
  const viewport = viewportRef ?? localRef;
  const shellRef = useRef<HTMLDivElement>(null);
  const previous = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();
  const slider = useRef<HTMLInputElement>(null);
  const [geometry, setGeometry] = useState({ max: 0, thumbPercent: 0 });
  const overflowing = enhanced && geometry.max > 0;
  const { stopGlide } = useRailInteraction(viewport, {
    available: overflowing,
    autoplay: false,
  });

  useEffect(() => {
    const shell = shellRef.current;
    const node = viewport.current;
    if (!overflowing || !shell || !node) return;

    let hideTimer: number | undefined;
    const reveal = () => {
      shell.setAttribute("data-touch-revealed", "");
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        shell.removeAttribute("data-touch-revealed");
      }, 2500);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "touch" || event.pointerType === "pen")
        reveal();
    };
    const onScroll = () => {
      if (shell.hasAttribute("data-touch-revealed")) reveal();
    };
    shell.addEventListener("pointerdown", onPointerDown);
    node.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      shell.removeEventListener("pointerdown", onPointerDown);
      node.removeEventListener("scroll", onScroll);
      window.clearTimeout(hideTimer);
      shell.removeAttribute("data-touch-revealed");
    };
  }, [overflowing, viewport]);

  useLayoutEffect(() => {
    const node = viewport.current;
    if (!enhanced || !node) return;

    const sync = () => {
      const input = slider.current;
      if (!input) return;
      const rtl = getComputedStyle(node).direction === "rtl";
      const max = Number(input.max);
      const offset = Math.max(
        0,
        Math.min(max, rtl ? -node.scrollLeft : node.scrollLeft),
      );
      input.value = String(offset);
      previous.current?.setAttribute("aria-disabled", String(offset <= 1));
      next.current?.setAttribute("aria-disabled", String(offset >= max - 1));
      node.toggleAttribute(
        "data-headline-fade-left",
        rtl ? offset < max - 1 : offset > 1,
      );
      node.toggleAttribute(
        "data-headline-fade-right",
        rtl ? offset > 1 : offset < max - 1,
      );
    };
    const measure = () => {
      const max = Math.max(0, node.scrollWidth - node.clientWidth);
      const thumbPercent =
        max > 0 ? (node.clientWidth / node.scrollWidth) * 100 : 0;
      setGeometry((current) =>
        current.max === max && current.thumbPercent === thumbPercent
          ? current
          : { max, thumbPercent },
      );
      sync();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    for (const child of node.children) observer.observe(child);
    node.addEventListener("scroll", sync, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", sync);
    };
  }, [children, enhanced, geometry.max, viewport]);

  function pageBy(direction: number) {
    stopGlide();
    const node = viewport.current;
    if (!node) return;
    const sign = getComputedStyle(node).direction === "rtl" ? -1 : 1;
    node.scrollBy({
      left: sign * direction * node.clientWidth * 0.8,
      behavior: reduced ? "instant" : "smooth",
    });
  }

  const content = (
    <div
      {...props}
      className={
        enhanced ? `${className ?? ""} sf-headline-viewport` : className
      }
      ref={viewport}
    >
      {children}
    </div>
  );
  if (!enhanced) return content;

  return (
    <div
      className="sf-headline-shell"
      data-overflow={overflowing || undefined}
      ref={shellRef}
    >
      {content}
      {overflowing && (
        <div className="sf-headline-controls">
          {stepLabels && (
            <button
              ref={previous}
              type="button"
              aria-label={stepLabels[0]}
              onClick={() => pageBy(-1)}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
          )}
          <input
            ref={slider}
            className="sf-headline-slider"
            type="range"
            min={0}
            max={geometry.max}
            defaultValue={0}
            aria-label={scrollLabel}
            style={
              {
                "--sf-headline-thumb": `${geometry.thumbPercent}%`,
              } as CSSProperties
            }
            onChange={(event) => {
              stopGlide();
              const node = viewport.current;
              if (!node) return;
              const sign = getComputedStyle(node).direction === "rtl" ? -1 : 1;
              node.scrollTo({
                left: sign * event.currentTarget.valueAsNumber,
                behavior: "instant",
              });
            }}
          />
          {stepLabels && (
            <button
              ref={next}
              type="button"
              aria-label={stepLabels[1]}
              onClick={() => pageBy(1)}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
