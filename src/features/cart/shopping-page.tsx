import type { ReactNode, Ref } from "react";
import { ArrowRight, Heart, ShoppingBag, Store } from "lucide-react";
import Link from "@/components/motion/motion-link";
import { withLocale, type Locale } from "@/lib/i18n";
import { cartCopy } from "./cart-copy";

type ShoppingPage = "cart" | "wishlist";

function ShoppingPageIcon({
  page,
  size,
}: {
  page: ShoppingPage;
  size: number;
}) {
  const LegacyIcon = page === "cart" ? ShoppingBag : Heart;
  return (
    <>
      <LegacyIcon className="sf-shopping-icon-legacy" size={size} />
      <svg
        className="sf-shopping-icon-refined"
        width={size}
        height={size}
        viewBox="0 0 28 28"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {page === "cart" ? (
          <>
            <path
              d="M7 9h12l1.35 12.2a2.15 2.15 0 0 1-2.14 2.4H7.79a2.15 2.15 0 0 1-2.14-2.4L7 9Z"
              fill="currentColor"
              fillOpacity=".08"
            />
            <path d="M10.25 11.2v-4a2.75 2.75 0 0 1 5.5 0v4M9 20.1h8" />
          </>
        ) : (
          <>
            <path
              d="M13 23.25 5.15 15.4a4.65 4.65 0 0 1 6.57-6.58L13 10.1l1.28-1.28a4.65 4.65 0 0 1 6.57 6.58L13 23.25Z"
              fill="currentColor"
              fillOpacity=".08"
            />
            <path d="M7.35 13.3a1.55 1.55 0 0 1 1.55-1.55" />
          </>
        )}
        <path d="M23 3.1v5.4m-2.7-2.7h5.4" />
      </svg>
    </>
  );
}

export function ShoppingPageHeading({
  locale,
  page,
  title,
  description,
  itemCount,
  headingRef,
}: {
  locale: Locale;
  page: ShoppingPage;
  title: string;
  description?: string;
  itemCount?: number;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const he = locale === "he";
  const RelatedIcon = page === "cart" ? Heart : ShoppingBag;
  const relatedLabel =
    page === "cart"
      ? he
        ? "לרשימת המשאלות"
        : "View wishlist"
      : he
        ? "לסל הקניות"
        : "View cart";
  const countLabel =
    itemCount === 1
      ? he
        ? "פריט אחד"
        : "1 item"
      : he
        ? `${itemCount} פריטים`
        : `${itemCount} items`;

  return (
    <header className="sf-cart-heading sf-shopping-heading" data-headline-group>
      <div className="sf-shopping-heading-main">
        <span
          className="sf-cart-heading-icon"
          aria-hidden="true"
          data-headline-icon
        >
          <ShoppingPageIcon page={page} size={26} />
        </span>
        <div className="sf-shopping-heading-copy">
          <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
            {title}
          </h1>
          {itemCount ? (
            <span className="sf-shopping-count">{countLabel}</span>
          ) : null}
          {description ? <p>{description}</p> : null}
        </div>
      </div>
      <div className="sf-shopping-links">
        <Link
          href={withLocale(locale, page === "cart" ? "wishlist" : "cart")}
          className="miro-button miro-button-secondary"
        >
          <RelatedIcon size={17} aria-hidden="true" />
          {relatedLabel}
        </Link>
        {itemCount ? (
          <Link
            href={withLocale(locale, "store")}
            className="sf-shopping-store-link"
          >
            <Store size={17} aria-hidden="true" />
            {he ? "המשך קניות" : "Keep shopping"}
          </Link>
        ) : null}
      </div>
    </header>
  );
}

export function ShoppingEmptyState({
  locale,
  page,
  title,
  children,
}: {
  locale: Locale;
  page: ShoppingPage;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      className="sf-cart-empty sf-shopping-empty"
      aria-labelledby="shopping-empty-title"
      data-headline-group
    >
      <span
        className="sf-shopping-empty-icon"
        aria-hidden="true"
        data-headline-icon
      >
        <ShoppingPageIcon page={page} size={34} />
      </span>
      <h2 id="shopping-empty-title">{title}</h2>
      <p>{children}</p>
      <Link
        href={withLocale(locale, "store")}
        className="miro-button miro-button-primary"
      >
        {cartCopy[locale].browse}
        <ArrowRight
          className="sf-shopping-arrow"
          size={17}
          aria-hidden="true"
        />
      </Link>
    </section>
  );
}
