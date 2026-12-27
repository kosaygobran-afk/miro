import Image from "next/image";
import { ArrowDown, ArrowLeft, ArrowRight, BookOpen } from "lucide-react";
import Link from "@/components/motion/motion-link";
import { getStoreCategoryArtwork } from "@/features/catalog/store-category-artwork";
import type { StorefrontCategoryArtwork } from "@/lib/catalog/storefront-category-artwork";
import type { Locale } from "@/lib/i18n";
import type { StoreCategory } from "@/lib/store-data";
import { StoreTopCategoryGrid } from "./store-top-category-grid";
import styles from "./store-top-category-nav.module.css";

export function StoreTopCategoryNav({
  categories,
  productCounts,
  artworkById,
  locale,
}: {
  categories: Pick<StoreCategory, "id" | "key" | "label" | "href">[];
  productCounts: ReadonlyMap<string, number>;
  artworkById: ReadonlyMap<string, StorefrontCategoryArtwork>;
  locale: Locale;
}) {
  if (!categories.length) return null;
  const isRtl = locale === "he";
  const Arrow = isRtl ? ArrowLeft : ArrowRight;

  return (
    <nav
      id="store-top-categories"
      className={styles.section}
      aria-labelledby="store-top-category-title"
    >
      <div className={`miro-container ${styles.heading}`}>
        <h2
          id="store-top-category-title"
          className={`sf-eyebrow sf-store-eyebrow ${styles.title}`}
        >
          <span aria-hidden="true" />
          {isRtl ? "קטגוריות" : "Categories"}
        </h2>
        <div className={styles.shortcuts}>
          <a href="#store-guide">
            <BookOpen size={17} aria-hidden="true" />
            {isRtl ? "מדריך קנייה" : "Buying guide"}
          </a>
          <a href="#store-items">
            {isRtl ? "לכל המוצרים" : "View all products"}
            <ArrowDown size={17} aria-hidden="true" />
          </a>
        </div>
      </div>
      <StoreTopCategoryGrid locale={locale}>
        {categories.map(({ id, key, label, href }) => {
          const artwork = artworkById.get(id);
          const count = productCounts.get(key) ?? 0;
          const illustration = artwork?.iconUrl ?? getStoreCategoryArtwork(key);

          return (
            <Link key={id} href={href} prefetch={false} className={styles.tile}>
              <div className={styles.card}>
                <div className={styles.frame} aria-hidden="true">
                  {artwork?.imageUrl ? (
                    // Above-fold category artwork: paint with the first tile.
                    <Image
                      src={artwork.imageUrl}
                      alt=""
                      width={960}
                      height={640}
                      loading="eager"
                      className={styles.photo}
                      unoptimized
                    />
                  ) : (
                    <Image
                      src={illustration}
                      alt=""
                      width={240}
                      height={160}
                      className={styles.illustration}
                      loading="eager"
                      unoptimized
                    />
                  )}
                  {artwork?.imageUrl && artwork.iconUrl && (
                    <Image
                      src={artwork.iconUrl}
                      alt=""
                      width={240}
                      height={160}
                      className={styles.badge}
                      unoptimized
                    />
                  )}
                </div>
                <bdi className={styles.label}>{label}</bdi>
                <span className={styles.count} aria-hidden="true">
                  {isRtl
                    ? count === 1
                      ? "מוצר אחד"
                      : `${count} מוצרים`
                    : `${count} ${count === 1 ? "product" : "products"}`}
                  <Arrow size={15} aria-hidden="true" />
                </span>
              </div>
            </Link>
          );
        })}
      </StoreTopCategoryGrid>
    </nav>
  );
}
