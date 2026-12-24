"use client";

import { useRef, useState } from "react";
import { LayoutGrid, ArrowLeft, ArrowRight, ChevronDown } from "lucide-react";
import Link from "@/components/motion/motion-link";
import { withLocale, type Locale } from "@/lib/i18n";

type CategoryMenuProps = {
  locale: Locale;
  categories: Array<{ key: string; label: string }>;
  pathname: string;
  onNavigate: () => void;
};

function categoryCount(count: number, locale: Locale) {
  if (locale === "he") return count === 1 ? "קטגוריה אחת" : `${count} קטגוריות`;
  return count === 1 ? "1 category" : `${count} categories`;
}

/** Both layouts use the existing root-only public navigation projection. */
export function StoreCategoryMenu(props: CategoryMenuProps) {
  const { locale, categories, onNavigate } = props;
  const he = locale === "he";
  const Arrow = he ? ArrowLeft : ArrowRight;

  return (
    <>
      <div className="premium-category-menu__heading">
        <LayoutGrid
          className="premium-category-menu__emblem"
          size={21}
          aria-hidden="true"
        />
        <h2>{he ? "בוחרים קטגוריה" : "Shop by category"}</h2>
        <span className="premium-category-menu__count">
          {categoryCount(categories.length, locale)}
        </span>
      </div>
      {categories.length > 0 ? (
        <CategoryLinks {...props} />
      ) : (
        <p className="premium-category-menu__empty">
          {he
            ? "אין קטגוריות להצגה כרגע."
            : "No categories to display right now."}
        </p>
      )}
      <div className="premium-category-menu__footer">
        <Link
          href={withLocale(locale)}
          onClick={onNavigate}
          className="premium-dropdown-all"
        >
          <span>{he ? "לכל המוצרים" : "Explore the store"}</span>
          <Arrow size={17} aria-hidden="true" />
        </Link>
      </div>
    </>
  );
}

function CategoryLinks({
  locale,
  categories,
  pathname,
  onNavigate,
}: CategoryMenuProps) {
  const Arrow = locale === "he" ? ArrowLeft : ArrowRight;
  return (
    <ul
      className="premium-category-menu__list"
      role="list"
      onKeyDown={(event) => {
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key))
          return;
        const links = Array.from(event.currentTarget.querySelectorAll("a"));
        const current = links.indexOf(
          document.activeElement as HTMLAnchorElement,
        );
        if (current < 0) return;
        event.preventDefault();
        const next =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? links.length - 1
              : (current +
                  (event.key === "ArrowDown" ? 1 : -1) +
                  links.length) %
                links.length;
        links[next]?.focus();
      }}
    >
      {categories.map(({ key, label }, index) => {
        const href = withLocale(locale, `store/${key}`);
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <li key={key}>
            <Link
              href={href}
              prefetch={false}
              onClick={onNavigate}
              className="premium-category-menu__link"
              aria-current={
                pathname === href ? "page" : active ? "location" : undefined
              }
            >
              <span
                className="premium-category-index"
                aria-hidden="true"
                dir="ltr"
              >
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="premium-category-menu__label" dir="auto">
                {label}
              </span>
              <Arrow
                className="premium-category-menu__arrow"
                size={17}
                aria-hidden="true"
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function CompactCategoryMenu(props: CategoryMenuProps) {
  const [expanded, setExpanded] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { locale, categories } = props;
  const he = locale === "he";
  return (
    <div
      className="premium-browse"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !expanded) return;
        event.preventDefault();
        event.stopPropagation();
        setExpanded(false);
        trigger.current?.focus();
      }}
    >
      <button
        type="button"
        className="premium-browse-trigger"
        aria-expanded={expanded}
        aria-controls="mobile-categories"
        ref={trigger}
        onClick={() => setExpanded((current) => !current)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          setExpanded(true);
          const parent = event.currentTarget.parentElement;
          requestAnimationFrame(() => parent?.querySelector("a")?.focus());
        }}
      >
        <LayoutGrid size={18} aria-hidden="true" />
        {he ? "קנייה לפי קטגוריה" : "Shop by category"}
        <span className="premium-category-menu__count">
          {categoryCount(categories.length, locale)}
        </span>
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      <div hidden={!expanded} id="mobile-categories">
        {expanded && <CategoryLinks {...props} />}
      </div>
    </div>
  );
}
