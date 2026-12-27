"use client";

import {
  useMemo,
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
} from "react";
import {
  Check,
  ChevronDown,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import Link from "@/components/motion/motion-link";
import { ProductGrid } from "@/components/products/ProductGrid";
import { SubcategoryBar } from "@/components/products/subcategory-bar";
import { HeadlineRail } from "@/components/products/headline-rail";
import { storeCopy } from "@/features/catalog/store-copy";
import type { Product } from "@/features/catalog/product-data";
import { trackProductSearch } from "@/components/analytics/track";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { useAnimationSettings } from "@/components/motion/animation-provider";
import { useCatalogPagination } from "@/features/catalog/use-catalog-pagination";
import { shouldHideFromPublic } from "@/lib/catalog/pricing";

type CatalogCategory = { key: string; label: string };
// Match the Version 2 tracks so eager batches reuse appropriately sized images.
const gridMediaSizes =
  "(min-width: 100rem) min(17vw, 18rem), (min-width: 82rem) 20vw, (min-width: 66rem) 25vw, (min-width: 50.1rem) 34vw, (min-width: 24rem) 50vw, 100vw";
const listMediaSizes = "(min-width: 30rem) 12rem, calc(100vw - 2rem)";

export type SubcategoryNavigation = {
  items: Array<{ id: string; label: string; href: string }>;
  activeId?: string;
  rootHref: string;
};

export function ProductsClient({
  products,
  categories,
  locale,
  initialQuery = "",
  fixedCategory,
  savedProductIds = [],
  eagerProductIds,
  subcategoryNavigation,
}: {
  products: Product[];
  categories: CatalogCategory[];
  locale: "he" | "en";
  initialQuery?: string;
  fixedCategory?: string;
  savedProductIds?: string[];
  eagerProductIds?: string[];
  subcategoryNavigation?: SubcategoryNavigation;
}) {
  const copy = storeCopy[locale];
  const enhanced = useAnimationSettings().appearanceVersion === "2";
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(fixedCategory ?? "all");
  const [sort, setSort] = useState("featured");
  const [stockOnly, setStockOnly] = useState(false);
  const filterByStock = enhanced && stockOnly;
  const [view, setView] = useState<"grid" | "list">("grid");
  const mediaSizes = enhanced
    ? view === "list"
      ? listMediaSizes
      : gridMediaSizes
    : undefined;
  const normalized = query.toLocaleLowerCase(locale).trim();
  const activeSubcategoryId = subcategoryNavigation?.activeId;
  const searchTrackedRef = useRef<string>("");
  const loadMoreHoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressedWhileLoading = useRef(false);
  const catalogRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const loadMoreButtonRef = useRef<HTMLButtonElement>(null);
  const focusNewProducts = useRef(false);
  const cancelLoadMoreHover = useCallback(() => {
    if (loadMoreHoverTimer.current !== null) {
      clearTimeout(loadMoreHoverTimer.current);
      loadMoreHoverTimer.current = null;
    }
  }, []);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const product of products) {
      counts.set(product.category, (counts.get(product.category) ?? 0) + 1);
    }
    return counts;
  }, [products]);

  // Track search with debounce
  const trackSearch = useCallback(
    (searchQuery: string, resultsCount: number) => {
      if (searchTrackedRef.current === searchQuery) return;
      searchTrackedRef.current = searchQuery;
      trackProductSearch(searchQuery, resultsCount, locale);
    },
    [locale],
  );

  const subcategoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const product of products) {
      if (!product.subcategoryId) continue;
      counts.set(
        product.subcategoryId,
        (counts.get(product.subcategoryId) ?? 0) + 1,
      );
    }
    return counts;
  }, [products]);

  const subcategoryItems = useMemo(() => {
    if (!subcategoryNavigation) return [];
    const trimmedQuery = query.trim();
    const withQuery = (href: string) =>
      trimmedQuery
        ? `${href}${href.includes("?") ? "&" : "?"}q=${encodeURIComponent(
            trimmedQuery,
          )}`
        : href;
    return subcategoryNavigation.items.map((item) => ({
      id: item.id,
      label: item.label,
      href: withQuery(item.href),
      count: subcategoryCounts.get(item.id) ?? 0,
    }));
    // Chip links carry the live search query, matching withSearch below.
  }, [subcategoryNavigation, subcategoryCounts, query]);

  const filtered = useMemo(
    () =>
      products
        .filter((product) => {
          if (shouldHideFromPublic(product.outOfStockPolicy, product.stockQty))
            return false;
          if (
            filterByStock &&
            (product.availabilityUnconfirmed ||
              product.stockState === "out" ||
              product.stockQty <= 0)
          )
            return false;
          const matchCategory =
            category === "all" || product.category === category;
          const matchSubcategory =
            !activeSubcategoryId ||
            product.subcategoryId === activeSubcategoryId;
          const haystack = [
            product.name,
            product.alternateName,
            product.description,
            product.category,
            product.categoryLabel,
            product.subcategoryLabel,
            product.brand,
            product.modelNumber,
            product.slug,
            ...product.variants.flatMap(({ sku, barcode }) => [sku, barcode]),
          ]
            .join(" ")
            .toLocaleLowerCase(locale);
          return (
            matchCategory &&
            matchSubcategory &&
            normalized.split(/\s+/).every((word) => haystack.includes(word))
          );
        })
        .sort((a, b) => {
          if (sort === "low") {
            // null prices last
            if (a.priceIls === null && b.priceIls === null) return 0;
            if (a.priceIls === null) return 1;
            if (b.priceIls === null) return -1;
            return a.priceIls - b.priceIls;
          }
          if (sort === "high") {
            // null prices last
            if (a.priceIls === null && b.priceIls === null) return 0;
            if (a.priceIls === null) return 1;
            if (b.priceIls === null) return -1;
            return b.priceIls - a.priceIls;
          }
          if (sort === "name") {
            return a.name.localeCompare(b.name, locale);
          }
          // featured
          return Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));
        }),
    [
      products,
      category,
      normalized,
      sort,
      locale,
      activeSubcategoryId,
      filterByStock,
    ],
  );

  const {
    products: renderedProducts,
    limit,
    loading,
    revealedFrom,
    prepare,
    settleImage,
    cancelPreparation,
    reset: resetPagination,
  } = useCatalogPagination(filtered);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (normalized) {
        trackSearch(normalized, filtered.length);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [normalized, filtered.length, trackSearch]);

  useEffect(() => {
    pressedWhileLoading.current = false;
    focusNewProducts.current = false;
    return cancelLoadMoreHover;
  }, [filtered, cancelLoadMoreHover]);

  useLayoutEffect(() => {
    if (revealedFrom === null || !focusNewProducts.current) return;
    focusNewProducts.current = false;
    const active = document.activeElement;
    if (active === loadMoreButtonRef.current || active === document.body) {
      catalogRef.current
        ?.querySelector<HTMLElement>('[data-catalog-batch="revealed"]')
        ?.focus();
    }
  }, [revealedFrom]);

  function resetPaging() {
    cancelLoadMoreHover();
    pressedWhileLoading.current = false;
    focusNewProducts.current = false;
    resetPagination();
  }

  function resetFilters() {
    setQuery("");
    setCategory(fixedCategory ?? "all");
    setSort("featured");
    setStockOnly(false);
    resetPaging();
    searchRef.current?.focus();
  }
  const isFiltered = Boolean(
    query ||
    category !== (fixedCategory ?? "all") ||
    sort !== "featured" ||
    filterByStock,
  );
  function withSearch(href: string) {
    return query.trim()
      ? `${href}${href.includes("?") ? "&" : "?"}q=${encodeURIComponent(query.trim())}`
      : href;
  }

  const toolbar = (
    <div className="sf-catalog-toolbar" dir={locale === "he" ? "rtl" : "ltr"}>
      <div className="sf-search">
        <Search size={19} aria-hidden="true" />
        <input
          ref={searchRef}
          type="search"
          aria-label={copy.search}
          placeholder={copy.search}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            resetPaging();
          }}
        />
        {query && (
          <button
            type="button"
            aria-label={copy.clear}
            onClick={() => {
              setQuery("");
              resetPaging();
              searchRef.current?.focus();
            }}
          >
            <X size={17} aria-hidden="true" />
          </button>
        )}
      </div>
      <label className="sf-sort">
        <SlidersHorizontal size={16} aria-hidden="true" />
        <span className="sr-only">{copy.sort}</span>
        <select
          value={sort}
          onChange={(event) => {
            setSort(event.target.value);
            resetPaging();
          }}
        >
          <option value="featured">{copy.featured}</option>
          <option value="low">{copy.low}</option>
          <option value="high">{copy.high}</option>
          <option value="name">{copy.name}</option>
        </select>
        {enhanced && (
          <ChevronDown
            className="sf-sort-chevron"
            size={16}
            aria-hidden="true"
          />
        )}
      </label>
      {enhanced && (
        <label className="sf-stock-filter">
          <input
            type="checkbox"
            checked={stockOnly}
            onChange={(event) => {
              setStockOnly(event.target.checked);
              resetPaging();
            }}
          />
          <span aria-hidden="true">
            <Check size={14} strokeWidth={3} />
          </span>
          {copy.stockOnly}
        </label>
      )}
      {enhanced && (
        <div
          className="sf-catalog-view"
          role="group"
          aria-label={locale === "he" ? "תצוגת מוצרים" : "Product view"}
        >
          <button
            type="button"
            aria-label={locale === "he" ? "תצוגת רשת" : "Grid view"}
            aria-pressed={view === "grid"}
            onClick={() => setView("grid")}
          >
            <LayoutGrid size={18} aria-hidden="true" />
            <span>{locale === "he" ? "רשת" : "Grid"}</span>
          </button>
          <button
            type="button"
            aria-label={locale === "he" ? "תצוגת רשימה" : "List view"}
            aria-pressed={view === "list"}
            onClick={() => setView("list")}
          >
            <List size={18} aria-hidden="true" />
            <span>{locale === "he" ? "רשימה" : "List"}</span>
          </button>
        </div>
      )}
    </div>
  );
  const categoryFilters = !fixedCategory ? (
    <HeadlineRail
      className="sf-category-filters"
      role="group"
      aria-label={copy.category}
      enhanced={enhanced}
      stepLabels={[copy.scrollToStart, copy.scrollToEnd]}
      scrollLabel={
        locale === "he" ? "גלילת מסנני קטגוריות" : "Scroll category filters"
      }
    >
      <button
        type="button"
        className="miro-centered-control"
        aria-pressed={category === "all"}
        onClick={() => {
          setCategory("all");
          resetPaging();
        }}
      >
        <span className="miro-control-label">{copy.all}</span>
        <span className="miro-control-end">
          <AnimatedNumber value={products.length} />
        </span>
      </button>
      {categories.map((item) => (
        <button
          key={item.key}
          type="button"
          className="miro-centered-control"
          aria-pressed={category === item.key}
          onClick={() => {
            setCategory(item.key);
            resetPaging();
          }}
        >
          <span className="miro-control-label">{item.label}</span>
          <span className="miro-control-end">
            <AnimatedNumber value={categoryCounts.get(item.key) ?? 0} />
          </span>
        </button>
      ))}
    </HeadlineRail>
  ) : null;
  const summary = (
    <div className="sf-catalog-summary">
      <p role="status" aria-live="polite" aria-atomic="true">
        <strong>
          <AnimatedNumber value={filtered.length} />
        </strong>{" "}
        {filtered.length === 1 ? copy.singleResult : copy.results}
      </p>
      {isFiltered && (
        <button type="button" onClick={resetFilters}>
          <X size={14} aria-hidden="true" />
          {copy.reset}
        </button>
      )}
    </div>
  );

  return (
    <div
      ref={catalogRef}
      className="sf-catalog"
      data-testid="store-catalog"
      data-catalog-scope={fixedCategory ? "category" : "all"}
      data-catalog-view={enhanced ? view : undefined}
      dir={locale === "he" ? "rtl" : "ltr"}
    >
      {subcategoryNavigation && subcategoryItems.length > 0 && (
        <SubcategoryBar
          items={subcategoryItems}
          activeId={subcategoryNavigation.activeId}
          rootHref={withSearch(subcategoryNavigation.rootHref)}
          rootLabel={copy.all}
          rootCount={products.length}
          heading={copy.subcategories}
          scrollStartLabel={copy.scrollToStart}
          scrollEndLabel={copy.scrollToEnd}
          locale={locale}
        />
      )}
      {!fixedCategory && enhanced ? (
        <>
          <div className="sf-catalog-category-band">
            {summary}
            {categoryFilters}
          </div>
          {toolbar}
        </>
      ) : (
        <>
          {toolbar}
          {categoryFilters}
          {summary}
        </>
      )}
      {filtered.length ? (
        <ProductGrid
          products={renderedProducts}
          locale={locale}
          savedProductIds={savedProductIds}
          eagerProductIds={eagerProductIds}
          mediaSizes={mediaSizes}
          visibleCount={limit}
          revealedFrom={revealedFrom}
          onPendingImageSettled={settleImage}
        />
      ) : (
        <div className="sf-empty">
          <Search size={30} aria-hidden="true" />
          <h3>{copy.noResults}</h3>
          <p>{copy.noResultsText}</p>
          {enhanced && !isFiltered ? (
            <Link
              href={
                activeSubcategoryId && subcategoryNavigation
                  ? subcategoryNavigation.rootHref
                  : fixedCategory
                    ? `/${locale}#store-items`
                    : `/${locale}/contact`
              }
              className="miro-button miro-button-secondary"
            >
              {fixedCategory ? copy.all : copy.consult}
            </Link>
          ) : (
            <button
              type="button"
              className="miro-button miro-button-secondary"
              onClick={resetFilters}
            >
              {copy.reset}
            </button>
          )}
        </div>
      )}
      {filtered.length > limit && (
        <div className="sf-load-more">
          <button
            ref={loadMoreButtonRef}
            type="button"
            className="miro-button miro-button-secondary"
            disabled={loading}
            onPointerEnter={(event) => {
              if (
                event.pointerType !== "mouse" ||
                !window.matchMedia("(any-hover: hover) and (any-pointer: fine)")
                  .matches
              )
                return;
              cancelLoadMoreHover();
              if (loading) return;
              prepare(false);
              loadMoreHoverTimer.current = setTimeout(() => {
                loadMoreHoverTimer.current = null;
                prepare(true);
              }, 200);
            }}
            onPointerLeave={(event) => {
              if (event.pointerType !== "mouse") return;
              cancelLoadMoreHover();
              if (!event.currentTarget.matches(":focus-visible"))
                cancelPreparation();
            }}
            onPointerDown={() => {
              cancelLoadMoreHover();
              pressedWhileLoading.current = loading;
            }}
            onPointerCancel={() => {
              cancelLoadMoreHover();
              pressedWhileLoading.current = false;
              cancelPreparation();
            }}
            onFocus={(event) => {
              if (event.currentTarget.matches(":focus-visible")) prepare(false);
            }}
            onBlur={(event) => {
              // Disabling the button during a keyboard request can move focus to the body.
              if (!event.currentTarget.disabled)
                focusNewProducts.current = false;
              if (loadMoreHoverTimer.current === null) cancelPreparation();
            }}
            onClick={(event) => {
              cancelLoadMoreHover();
              // A press that began during loading can finish after the cards appear.
              const wasLoading = pressedWhileLoading.current;
              pressedWhileLoading.current = false;
              if (loading || (event.detail > 0 && wasLoading)) return;
              focusNewProducts.current = event.detail === 0;
              prepare(true);
            }}
          >
            {loading ? copy.loadingMore : copy.loadMore}
            <span>({filtered.length - limit})</span>
          </button>
        </div>
      )}
      <p className="sr-only" role="status">
        {loading
          ? copy.loadingMore
          : revealedFrom === null
            ? ""
            : locale === "he"
              ? `מוצגים ${limit} מתוך ${filtered.length} מוצרים`
              : `Showing ${limit} of ${filtered.length} products`}
      </p>
    </div>
  );
}
