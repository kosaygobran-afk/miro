"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useWorkspace } from "../shell/workspace-context";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** Native content scrolling plus a visible, keyboard-operable top control. */
export function ScrollRegion({
  children,
  label,
  className,
}: {
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLInputElement>(null);
  const he = useWorkspace()?.locale === "he";
  const Previous = he ? ChevronRight : ChevronLeft;
  const Next = he ? ChevronLeft : ChevronRight;
  const previous = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [scrollMax, setScrollMax] = useState(0);

  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const measure = () => {
      const overflow = content.scrollWidth - content.clientWidth;
      setScrollMax(overflow > 1 ? overflow : 0);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    if (content.firstElementChild) observer.observe(content.firstElementChild);
    measure();
    return () => observer.disconnect();
  }, [children]);

  function move(direction: number) {
    const content = contentRef.current;
    if (!content) return;
    const sign = getComputedStyle(content).direction === "rtl" ? -1 : 1;
    content.scrollLeft += direction * sign * content.clientWidth * 0.8;
  }

  function sync() {
    const content = contentRef.current;
    const slider = railRef.current;
    if (!content || !slider) return;
    const offset = Math.abs(content.scrollLeft);
    slider.value = String(offset);
    previous.current?.setAttribute("aria-disabled", String(offset < 1));
    next.current?.setAttribute(
      "aria-disabled",
      String(offset >= Number(slider.max) - 1),
    );
  }
  useEffect(sync, [scrollMax]);

  const scrollLabel = he ? "גלילה אופקית" : "Horizontal scroll";
  const regionName = label ?? (he ? "טבלה" : "Table");
  return (
    <div
      className={["mgmt-scroll-region", className].filter(Boolean).join(" ")}
    >
      {scrollMax > 0 ? (
        <div className="mgmt-scroll-region__rail">
          <button
            type="button"
            ref={previous}
            onClick={() => move(-1)}
            aria-label={
              he
                ? `עמודות קודמות · ${regionName}`
                : `Previous columns · ${regionName}`
            }
          >
            <Previous size={18} aria-hidden="true" />
          </button>
          <input
            ref={railRef}
            className="mgmt-scroll-region__slider"
            type="range"
            min={0}
            max={scrollMax}
            defaultValue={0}
            aria-label={`${scrollLabel} · ${regionName}`}
            onChange={(event) => {
              const content = contentRef.current;
              if (content) {
                const direction =
                  getComputedStyle(content).direction === "rtl" ? -1 : 1;
                content.scrollLeft =
                  direction * Number(event.currentTarget.value);
              }
            }}
          />
          <button
            type="button"
            ref={next}
            onClick={() => move(1)}
            aria-label={
              he
                ? `עמודות הבאות · ${regionName}`
                : `Next columns · ${regionName}`
            }
          >
            <Next size={18} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <div
        ref={contentRef}
        className="mgmt-scroll-region__content"
        role="region"
        tabIndex={scrollMax > 0 ? 0 : undefined}
        aria-label={regionName}
        onScroll={sync}
      >
        {children}
      </div>
    </div>
  );
}
