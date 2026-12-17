import { Boxes, CheckCircle2, Layers3, CircleDashed } from "lucide-react";
import type { ReactNode } from "react";
import { MetricCard } from "./metric-card";
import { OverflowText } from "./overflow-text";

/** Counts must declare their scope: a loaded collection is not the whole database. */
export function CollectionSummary({
  items,
  scope,
}: {
  items: { label: string; value: ReactNode }[];
  scope?: string;
}) {
  const icons = [Boxes, CheckCircle2, Layers3, CircleDashed];
  return (
    <div className="mgmt-page-summary">
      {items.map((item, index) => {
        const Icon = icons[index % icons.length];
        return (
          <MetricCard
            key={item.label}
            label={<OverflowText text={item.label} />}
            value={item.value}
            icon={<Icon size={19} />}
          />
        );
      })}
      {scope ? <p className="mgmt-page-summary__scope">{scope}</p> : null}
    </div>
  );
}

export function DirectoryProgress({
  loaded,
  total,
  busy,
  onLoadMore,
  locale,
}: {
  loaded: number;
  total: number;
  busy: boolean;
  onLoadMore: () => void;
  locale: "en" | "he";
}) {
  const he = locale === "he";
  const remaining = total - loaded;
  return (
    <div className="mgmt-directory-progress">
      <span role="status">
        {he
          ? `נטענו ${loaded} מתוך ${total}. החיפוש והסינון חלים על הרשומות שנטענו.`
          : `Loaded ${loaded} of ${total}. Search and filters apply to loaded records.`}
      </span>
      {remaining > 0 && (
        <button
          type="button"
          className="mgmt-button mgmt-button--secondary"
          disabled={busy}
          onClick={onLoadMore}
        >
          {busy
            ? he
              ? "טוען…"
              : "Loading…"
            : he
              ? `טעינת עוד ${Math.min(100, remaining)}`
              : `Load ${Math.min(100, remaining)} more`}
        </button>
      )}
    </div>
  );
}
