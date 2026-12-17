"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useAnimationSettings } from "@/components/motion/animation-provider";
import { HeadlineRail } from "@/components/products/headline-rail";
import type { Locale } from "@/lib/i18n";
import styles from "./reporting-workspace.module.css";

/** Shared row for related pages. Only move the row, never the page, on entry. */
export function WorkspaceLinks({
  locale,
  label,
  children,
  className = styles.connections,
}: {
  locale: Locale;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const enhanced = useAnimationSettings().appearanceVersion === "2";
  const viewport = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = viewport.current;
    const active = row?.querySelector('[aria-current="page"]');
    if (!row || !active) return;
    const reveal = () => {
      const box = row.getBoundingClientRect();
      const item = active.getBoundingClientRect();
      if (item.left < box.left || item.right > box.right)
        row.scrollLeft += item.left - box.left + (item.width - box.width) / 2;
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(row);
    observer.observe(active);
    return () => observer.disconnect();
  }, [children]);
  if (!enhanced)
    return (
      <nav className={className} aria-label={label}>
        {children}
      </nav>
    );
  return (
    <nav aria-label={label} className={styles.linkBar}>
      <HeadlineRail
        enhanced
        viewportRef={viewport}
        className={styles.linkRow}
        stepLabels={
          locale === "he"
            ? ["קישורים קודמים", "קישורים הבאים"]
            : ["Previous links", "Next links"]
        }
        scrollLabel={label}
      >
        {children}
      </HeadlineRail>
    </nav>
  );
}
