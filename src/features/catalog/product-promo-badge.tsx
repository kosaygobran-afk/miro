"use client";

import {
  Award,
  Clock3,
  Crown,
  Flame,
  Gift,
  Percent,
  Shield,
  Sparkles,
  Star,
  Tag,
  TrendingUp,
  Zap,
} from "lucide-react";
import { useAnimationSettings } from "@/components/motion/animation-provider";
import type { PromoBadge as Badge } from "@/features/catalog/product-data";
import { LegacyPromoBadge } from "./product-promo-badge-legacy";
import styles from "./product-promo-badge.module.css";

/** Shared by the storefront and the badge editor's icon choices. */
export const PROMO_BADGE_ICONS = [
  { name: "percent", Icon: Percent },
  { name: "award", Icon: Award },
  { name: "sparkles", Icon: Sparkles },
  { name: "flame", Icon: Flame },
  { name: "clock", Icon: Clock3 },
  { name: "tag", Icon: Tag },
  { name: "star", Icon: Star },
  { name: "crown", Icon: Crown },
  { name: "bolt", Icon: Zap },
  { name: "gift", Icon: Gift },
  { name: "shield", Icon: Shield },
  { name: "trending-up", Icon: TrendingUp },
] as const;

const DEFAULT_ICONS: Record<Badge["tone"], string> = {
  sale: "percent",
  best: "award",
  new: "sparkles",
  hot: "flame",
  limited: "clock",
};

const POSITIONS = {
  sale: "top-start",
  best: "top-end",
  new: "bottom-start",
  hot: "bottom-end",
  limited: "center",
} as const;

export function getPromoBadgePosition(badge: Pick<Badge, "key" | "tone">) {
  const preset = {
    significant_sale: "sale",
    best_seller: "best",
    new: "new",
    hot: "hot",
    limited: "limited",
  } as const;
  const tone = Object.hasOwn(preset, badge.key)
    ? preset[badge.key as keyof typeof preset]
    : badge.tone;
  return POSITIONS[tone];
}

// The ends are separate from the flexible center so the artwork retains
// its proportions across languages. Coordinates run from the seam outward.
const ENDS = {
  tag: {
    start: "M0 0H11Q24 0 24 13V35Q24 48 11 48H0Z",
    outline: "M0 0H2Q6 0 9 4L23 21Q25 24 23 27L9 44Q6 48 2 48H0Z",
    detail: "M13 24a4.5 4.5 0 1 1-9 0a4.5 4.5 0 1 1 9 0",
  },
  burst: {
    outline:
      "M0 0H8Q13 0 14 5Q23 6 20 15Q28 24 20 33Q23 42 14 43Q13 48 8 48H0Z",
    detail: "M8 16Q9 23 15 24Q9 25 8 32Q7 25 1 24Q7 23 8 16Z",
  },
  ticket: {
    outline: "M0 0H14Q24 0 24 10V17A7 7 0 0 0 24 31V38Q24 48 14 48H0Z",
    detail: "M3 6H6V12H3ZM3 16H6V22H3ZM3 26H6V32H3ZM3 36H6V42H3Z",
  },
  ribbon: {
    start: "M0 0H12Q24 0 24 12V36Q24 48 12 48H0Z",
    outline: "M0 0H22Q25 0 23 4L12 24L23 44Q25 48 22 48H0Z",
    detail: "M14 0H18L5 24L18 48H14L1 24Z",
  },
  hex: {
    outline: "M0 0H5Q9 0 11 4L23 21Q25 24 23 27L11 44Q9 48 5 48H0Z",
    detail: "M2 6H6L18 24L6 42H2L14 24Z",
  },
};

function BadgePlate({ shape }: { shape: Badge["shape"] }) {
  const end = ENDS[shape];
  const start = "start" in end ? end.start : end.outline;
  return (
    <span className={styles.plate} aria-hidden="true">
      <svg
        viewBox="0 0 24 48"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <path d={start} />
      </svg>
      <svg
        viewBox="0 0 24 48"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <path d={end.outline} />
        <path className={styles.detail} d={end.detail} />
      </svg>
    </span>
  );
}

const TONES = {
  sale: styles.toneSale,
  best: styles.toneBest,
  new: styles.toneNew,
  hot: styles.toneHot,
  limited: styles.toneLimited,
};
const SIZES = { sm: styles.sizeSm, md: styles.sizeMd, lg: styles.sizeLg };

export function PromoBadge({
  badge,
  size = "md",
  locale = "en",
  className = "",
}: {
  badge: Badge;
  size?: "sm" | "md" | "lg";
  locale?: "he" | "en";
  className?: string;
}) {
  const { appearanceVersion } = useAnimationSettings();
  if (appearanceVersion === "1")
    return (
      <LegacyPromoBadge
        badge={badge}
        size={size}
        locale={locale}
        className={`${TONES[badge.tone]} ${className}`}
      />
    );

  const Icon = (
    PROMO_BADGE_ICONS.find((icon) => icon.name === badge.iconName) ??
    PROMO_BADGE_ICONS.find((icon) => icon.name === DEFAULT_ICONS[badge.tone]) ??
    PROMO_BADGE_ICONS[0]
  ).Icon;

  return (
    <span
      className={`sf-promo-badge sf-promo-badge-${badge.tone} ${styles.badge} ${TONES[badge.tone]} ${SIZES[size]} ${className}`}
      data-promo-shape={badge.shape}
      data-promo-position={getPromoBadgePosition(badge)}
      lang={locale}
      dir={locale === "he" ? "rtl" : "ltr"}
    >
      <BadgePlate shape={badge.shape} />
      <span className={styles.content}>
        <span className={styles.icon} aria-hidden="true">
          <Icon
            size={16}
            strokeWidth={1.8}
            aria-hidden="true"
            focusable="false"
          />
        </span>
        <bdi className={styles.label} dir="auto">
          {/* Keep a signed percentage together even in a mixed-language label. */}
          {badge.label
            .split(/([+−-]?\d+(?:[.,]\d+)?[ \u00a0]?%)/u)
            .map((part, index) =>
              index % 2 ? (
                <span className={styles.percent} dir="ltr" key={index}>
                  {part}
                </span>
              ) : (
                part
              ),
            )}
        </bdi>
      </span>
    </span>
  );
}

export function StickerCluster({
  badges,
  locale = "en",
  maxVisible = 2,
  className = "",
}: {
  badges: Badge[];
  locale?: "he" | "en";
  maxVisible?: number;
  className?: string;
}) {
  const { appearanceVersion } = useAnimationSettings();
  if (!badges?.length) return null;
  const isRtl = locale === "he";
  const visibleCount = Math.max(0, Math.floor(maxVisible));
  const remainingCount = Math.max(0, badges.length - visibleCount);
  const refined = appearanceVersion === "2";
  const visibleBadges = badges.slice(0, visibleCount);
  const badgeNodes = (items: Badge[]) =>
    items.map((badge) => (
      <PromoBadge key={badge.id} badge={badge} locale={locale} size="sm" />
    ));
  const rows = [
    visibleBadges.filter((badge) =>
      getPromoBadgePosition(badge).startsWith("top-"),
    ),
    visibleBadges.filter((badge) => getPromoBadgePosition(badge) === "center"),
    visibleBadges.filter((badge) =>
      getPromoBadgePosition(badge).startsWith("bottom-"),
    ),
  ];
  const rowNames = ["top", "center", "bottom"];

  return (
    <div
      className={`sf-sticker-cluster ${refined ? styles.cluster : ""} ${className}`}
      dir={isRtl ? "rtl" : "ltr"}
      role="group"
      aria-label={isRtl ? "תגי מבצע" : "Promotional badges"}
    >
      {refined
        ? rows.map((items, index) =>
            items.length ? (
              <div
                className={styles.positionRow}
                data-promo-row={rowNames[index]}
                key={rowNames[index]}
              >
                {badgeNodes(
                  items.sort(
                    (a, b) =>
                      Number(getPromoBadgePosition(a).endsWith("end")) -
                      Number(getPromoBadgePosition(b).endsWith("end")),
                  ),
                )}
              </div>
            ) : null,
          )
        : badgeNodes(visibleBadges)}
      {remainingCount > 0 && (
        <span
          className={`sf-sticker-more ${refined ? styles.more : ""}`}
          aria-label={
            isRtl
              ? `${remainingCount} תגי מבצע נוספים`
              : `${remainingCount} more promotional badges`
          }
        >
          <bdi>+{remainingCount}</bdi>
        </span>
      )}
    </div>
  );
}
