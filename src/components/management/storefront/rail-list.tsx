import { useState, type ReactNode } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Package,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { RevealImage } from "@/components/ui/reveal-image";
import { isAllowedProductImageSource } from "@/lib/catalog/product-image-source";
import { SearchField } from "../ui/search-field";
import type {
  RailItemWithDetails as Entry,
  BadgeType,
} from "./storefront-merchandising";
import { storefrontMerchandisingCopy } from "./copy";
import styles from "./rail-list.module.css";

type Props = {
  locale: "he" | "en";
  items: Entry[];
  reordering: boolean;
  move: (entry: Entry, delta: number) => void;
  toggle: (entry: Entry, active: boolean) => Promise<void>;
  edit: (entry: Entry) => void;
  promote: (entry: Entry) => void;
  remove: (entry: Entry) => void;
  removeBadge: (id: string) => void;
  getBadge: (id: string) => BadgeType | undefined;
  renderBadge: (badge: Omit<BadgeType, "id" | "sort_order">) => ReactNode;
  formatPrice: (price: number) => string;
};

export function RailList({
  locale,
  items,
  reordering,
  move,
  toggle,
  edit,
  promote,
  remove,
  removeBadge,
  getBadge,
  renderBadge,
  formatPrice,
}: Props) {
  const he = locale === "he";
  const copy = storefrontMerchandisingCopy[locale];
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [pending, setPending] = useState<string | null>(null);
  const search = query.trim().toLowerCase();
  const matches = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      if (filter === "enabled" && !item.is_active) return false;
      if (filter === "disabled" && item.is_active) return false;
      if (filter === "promotion" && !item.promotion?.is_active) return false;
      if (filter === "missingBadge" && item.productBadges.length) return false;
      const p = item.products;
      return (
        !search ||
        [p?.name_en, p?.name_he, p?.slug].some((value) =>
          value?.toLowerCase().includes(search),
        )
      );
    });
  const filtered = !!search || filter !== "all";
  const searchLabel = he ? "חיפוש מוצרים בפס" : "Search rail products";
  const visibility = he ? "הצגה בפס" : "On rail";
  const busy = reordering || pending !== null;

  function schedule({
    scheduled_from: start,
    scheduled_until: end,
  }: Pick<Entry, "scheduled_from" | "scheduled_until">) {
    if (!start && !end) return null;
    return (
      <small className={styles.schedule}>
        {start && (
          <span>
            {copy.from} <bdi>{new Date(start).toLocaleDateString(locale)}</bdi>
          </span>
        )}
        {end && (
          <span>
            {copy.until} <bdi>{new Date(end).toLocaleDateString(locale)}</bdi>
          </span>
        )}
      </small>
    );
  }

  return (
    <div className={styles.workspace}>
      <div className={styles.toolbar}>
        <div>
          <h2 id="rail-heading">{copy.railSectionTitle}</h2>
          <p>{copy.railSectionSubtitle}</p>
        </div>
        <div className={styles.filters}>
          <SearchField
            value={query}
            onValueChange={setQuery}
            label={searchLabel}
            placeholder={searchLabel}
            className={styles.search}
          />
          <select
            className="mgmt-select"
            value={filter}
            aria-label={he ? "סינון מוצרי הפס" : "Filter rail products"}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">{he ? "כל המוצרים" : "All products"}</option>
            <option value="enabled">
              {he ? "מופעלים בפס" : "Enabled entries"}
            </option>
            <option value="disabled">
              {he ? "כבויים בפס" : "Disabled entries"}
            </option>
            <option value="promotion">
              {he ? "מבצע מופעל" : "Promotion enabled"}
            </option>
            <option value="missingBadge">
              {he ? "ללא מדבקה" : "No badge"}
            </option>
          </select>
        </div>
      </div>
      {filtered && (
        <p role="status" className={styles.results}>
          {matches.length === 0
            ? he
              ? "לא נמצאו מוצרים בפס."
              : "No matching rail products."
            : he
              ? `נמצאו ${matches.length} מתוך ${items.length}. נקו את הסינון כדי לשנות סדר.`
              : `${matches.length} of ${items.length} products. Clear filters to reorder.`}{" "}
          <button
            type="button"
            className="mgmt-button mgmt-button--ghost"
            onClick={() => {
              setQuery("");
              setFilter("all");
            }}
          >
            {he ? "ניקוי מסננים" : "Clear filters"}
          </button>
        </p>
      )}
      {matches.length > 0 && (
        <div className={styles.panel}>
          <div className={styles.header} aria-hidden="true">
            <span>{copy.railColPosition}</span>
            <span>{copy.railColProduct}</span>
            <span>{visibility}</span>
            <span>{copy.railColPromotion}</span>
            <span>{copy.railColBadges}</span>
            <span>{copy.railColActions}</span>
          </div>
          <ol
            className={styles.list}
            role="list"
            aria-label={copy.railTableCaption}
          >
            {matches.map(({ item, index }) => {
              const { products: product, promotion } = item;
              const name =
                (he ? product?.name_he : product?.name_en) ||
                product?.slug ||
                copy.railColProduct;
              const label = (action: string) => `${action} · ${name}`;
              const promoAction = promotion
                ? he
                  ? "עריכת מבצע"
                  : "Edit promotion"
                : he
                  ? "הגדרת מבצע"
                  : "Add promotion";
              return (
                <li
                  key={item.id}
                  className={styles.row}
                  aria-label={name}
                  value={index + 1}
                >
                  <div className={styles.order}>
                    <strong>{index + 1}</strong>
                    <button
                      type="button"
                      aria-label={label(copy.moveUp)}
                      title={copy.moveUp}
                      disabled={busy || filtered || index === 0}
                      onClick={() => move(item, -1)}
                    >
                      <ChevronUp size={18} />
                    </button>
                    <button
                      type="button"
                      aria-label={label(copy.moveDown)}
                      title={copy.moveDown}
                      disabled={busy || filtered || index === items.length - 1}
                      onClick={() => move(item, 1)}
                    >
                      <ChevronDown size={18} />
                    </button>
                  </div>
                  <div className={styles.product}>
                    <div className={styles.image}>
                      {isAllowedProductImageSource(product?.image_url) ? (
                        <RevealImage
                          src={product.image_url}
                          alt=""
                          width={64}
                          height={64}
                          unoptimized
                          loading="lazy"
                        />
                      ) : (
                        <Package aria-hidden="true" size={24} />
                      )}
                    </div>
                    <div className={styles.details}>
                      <strong>
                        <bdi>{name}</bdi>
                      </strong>
                      {product && (
                        <small>
                          <bdi dir="ltr">{product.slug}</bdi>
                        </small>
                      )}
                      {product?.price != null && (
                        <bdi dir="ltr">{formatPrice(product.price)}</bdi>
                      )}
                      {product?.status !== "active" && (
                        <small>
                          {he ? "לא פעיל בקטלוג" : "Inactive in catalog"}
                        </small>
                      )}
                      {(item.scheduled_from || item.scheduled_until) && (
                        <div className={styles.dates}>
                          <CalendarDays size={15} aria-hidden="true" />
                          {schedule(item)}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className={styles.visibility}>
                    <span className={styles.caption}>{visibility}</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.is_active}
                      aria-label={label(visibility)}
                      aria-busy={pending === item.id}
                      disabled={busy}
                      onClick={async () => {
                        setPending(item.id);
                        try {
                          await toggle(item, !item.is_active);
                        } finally {
                          setPending(null);
                        }
                      }}
                    >
                      <span className={styles.track} aria-hidden="true" />
                      {item.is_active ? copy.statusActive : copy.statusInactive}
                    </button>
                  </div>
                  <div className={styles.promotion}>
                    <span className={styles.caption}>
                      {copy.railColPromotion}
                    </span>
                    <button
                      type="button"
                      aria-label={label(promoAction)}
                      title={promoAction}
                      onClick={() => promote(item)}
                    >
                      {promotion ? (
                        <>
                          <bdi dir="ltr">
                            −
                            {promotion.promotion_type === "percent"
                              ? `${promotion.value}%`
                              : formatPrice(promotion.value)}
                          </bdi>
                          <Pencil size={14} />
                        </>
                      ) : (
                        <>
                          <Plus size={16} />
                          {he ? "הוספה" : "Add"}
                        </>
                      )}
                    </button>
                    {promotion && !promotion.is_active && (
                      <small>{copy.statusInactive}</small>
                    )}
                    {promotion && schedule(promotion)}
                  </div>
                  <div className={styles.badges}>
                    <span className={styles.caption}>{copy.railColBadges}</span>
                    {item.productBadges.map((assigned) => {
                      const badge =
                        assigned.promo_badge_types ??
                        getBadge(assigned.badge_type_id);
                      return badge ? (
                        <div className={styles.chip} key={assigned.id}>
                          {renderBadge(badge)}
                          <button
                            type="button"
                            aria-label={label(
                              `${copy.removeBadge} · ${he ? badge.label_he : badge.label_en}`,
                            )}
                            title={copy.removeBadge}
                            onClick={() => removeBadge(assigned.id)}
                          >
                            <X size={15} />
                          </button>
                        </div>
                      ) : null;
                    })}
                    <button
                      type="button"
                      className={styles.add}
                      aria-label={label(copy.addBadge)}
                      onClick={() => edit(item)}
                    >
                      <Plus size={16} />
                      {copy.addBadge}
                    </button>
                  </div>
                  <div className={styles.actions}>
                    <button
                      type="button"
                      aria-label={label(copy.edit)}
                      title={copy.edit}
                      onClick={() => edit(item)}
                    >
                      <Pencil size={17} />
                      <span>{copy.edit}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={label(copy.delete)}
                      title={copy.delete}
                      onClick={() => remove(item)}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
