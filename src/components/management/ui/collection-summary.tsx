import {
  Boxes,
  CheckCircle2,
  Layers3,
  CircleDashed,
  ShieldCheck,
  Users,
  UserRoundX,
  Archive,
  FilePenLine,
  Clock3,
  PackageOpen,
  ContactRound,
  Warehouse,
  FolderTree,
  ScrollText,
  ListChecks,
  Tags,
  Wrench,
  Truck,
  ArchiveX,
} from "lucide-react";
import type { ReactNode } from "react";
import { MetricCard } from "./metric-card";

const summaryIcons = {
  products: [Boxes, CheckCircle2, FilePenLine, Archive],
  categories: [FolderTree, CheckCircle2, CircleDashed, PackageOpen],
  services: [Wrench, CheckCircle2, CircleDashed],
  inventory: [Layers3, Warehouse, PackageOpen, ArchiveX],
  suppliers: [Truck, CheckCircle2, CircleDashed, ContactRound],
  users: [Users, CheckCircle2, ShieldCheck, UserRoundX],
  customers: [Users, CheckCircle2, Clock3, UserRoundX],
  audit: [ScrollText, ListChecks, Layers3, Tags],
  rail: [Boxes, CheckCircle2, Layers3, Tags],
};

/** Counts must declare their scope: a loaded collection is not the whole database. */
export function CollectionSummary({
  items,
  scope,
  kind = "rail",
}: {
  items: { label: string; value: ReactNode }[];
  scope?: string;
  kind?: keyof typeof summaryIcons;
}) {
  const icons = summaryIcons[kind];
  return (
    <div className="mgmt-page-summary" data-summary={kind}>
      {items.map((item, index) => {
        const Icon = icons[index % icons.length];
        return (
          <MetricCard
            key={item.label}
            label={item.label}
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
