"use client";
import { useAnimationFeature } from "@/components/motion/animation-provider";
import { useRailInteraction } from "@/components/motion/use-rail-interaction";
import Image from "next/image";
import { Pause, Play } from "lucide-react";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useStoreDesign } from "./design-context";
import { useReducedMotion } from "./use-reduced-motion";
export function CompanyRail({ locale }: { locale: "he" | "en" }) {
  const { brands } = useStoreDesign();
  const items = brands.items.filter((item) => item.enabled);
  const ambientMotion = useAnimationFeature("ambientMotion");
  const reduceMotion = useReducedMotion() || !ambientMotion;
  const [paused, setPaused] = useState(false);
  const available = brands.enabled && items.length > 0;
  const animated = available && !reduceMotion && items.length > 2;
  const viewportRef = useRef<HTMLDivElement>(null);
  const { interactionPaused, idleMs, stopGlide } = useRailInteraction(
    viewportRef,
    {
      available,
      loop: animated ? "sf-company-loop" : undefined,
    },
  );
  const segmentRef = useRef<HTMLDivElement>(null);
  const [copies, setCopies] = useState(1);
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const segment = segmentRef.current;
    const track = segment?.parentElement;
    if (!animated || !viewport || !segment || !track) return;

    const measure = () => {
      const width = segment.getBoundingClientRect().width;
      if (width <= 0) return;
      track.style.setProperty("--sf-company-shift", `-${width}px`);
      setCopies(Math.max(1, Math.ceil(viewport.clientWidth / width)));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(segment);
    observer.observe(viewport);
    measure();
    return () => observer.disconnect();
  }, [animated]);

  if (!available) return null;
  const he = locale === "he";
  const label = he ? "מותגים וטכנולוגיות" : "BRANDS & TECHNOLOGY";
  return (
    <section
      className="sf-company-rail"
      aria-labelledby="company-rail-title"
      data-dark-logo-background={brands.darkLogoBackground ?? "theme"}
    >
      <div className="miro-container">
        <div className="sf-company-heading">
          <div>
            <span className="sf-eyebrow" id="company-rail-title">
              {label}
            </span>
          </div>
          <p>
            {he
              ? "מותגים מוכרים בעולם האבטחה והרשתות"
              : "Recognised names in security and connectivity"}
          </p>
          {animated ? (
            <button
              className="sf-company-toggle"
              type="button"
              aria-label={
                paused
                  ? he
                    ? "הפעלת פס המותגים"
                    : "Play brand rail"
                  : he
                    ? "עצירת פס המותגים"
                    : "Pause brand rail"
              }
              aria-pressed={paused}
              onClick={() => {
                stopGlide();
                setPaused((p) => !p);
              }}
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
            </button>
          ) : null}
        </div>
        <div
          ref={viewportRef}
          className="sf-company-viewport"
          role="region"
          aria-labelledby="company-rail-title"
          tabIndex={0}
          data-static={!animated || undefined}
          data-paused={paused || interactionPaused || undefined}
          data-rail-idle-ms={idleMs}
        >
          <div
            className="sf-company-track"
            style={
              {
                "--sf-company-duration": `${brands.durationSeconds}s`,
              } as CSSProperties
            }
          >
            {Array.from({ length: animated ? copies + 1 : 1 }, (_, index) => (
              <div
                ref={index === 0 ? segmentRef : undefined}
                className="sf-company-segment"
                key={index}
                aria-hidden={index > 0 || undefined}
              >
                {items.map((item) => (
                  <div className="sf-company-mark" key={item.id}>
                    <Image
                      src={item.imageUrl}
                      alt={item.name}
                      width={118}
                      height={38}
                      unoptimized
                      onLoad={(event) => {
                        event.currentTarget.hidden = false;
                        event.currentTarget.nextElementSibling?.setAttribute(
                          "hidden",
                          "",
                        );
                      }}
                      onError={(event) => {
                        event.currentTarget.hidden = true;
                        event.currentTarget.nextElementSibling?.removeAttribute(
                          "hidden",
                        );
                      }}
                    />
                    <span hidden>{item.name}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
