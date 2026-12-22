"use client";

import { useState, useEffect, useCallback } from "react";
import {
  RefreshCw,
  SearchCheck,
  SlidersHorizontal,
  Eye,
  X,
} from "lucide-react";
import {
  DataTable,
  Toolbar,
  PageHeader,
  DateRangePicker,
  dateRangeLabels,
  type DateRangeValue,
  EmptyState,
  ErrorState,
  TableSkeleton,
  IconAction,
  Dialog,
  OverflowText,
  StatusBadge,
} from "./ui";
import { CollectionSummary } from "./ui/collection-summary";
import { Pager } from "./pager";
import { useDebouncedValue } from "./use-debounced-value";

type AuditEvent = {
  id: string;
  action: string;
  user_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
  profiles: { full_name: string | null } | null;
};

export function AuditHistory({ locale }: { locale: "he" | "en" }) {
  const he = locale === "he";
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [range, setRange] = useState<DateRangeValue>({
    preset: "all",
    from: "",
    to: "",
  });
  const [limit, setLimit] = useState(25);
  const [offset, setOffset] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [selected, setSelected] = useState<AuditEvent | null>(null);
  const debouncedSearch = useDebouncedValue(search.trim(), 400);
  const [revision, setRevision] = useState(0);
  function refresh() {
    setRevision((previous) => previous + 1);
  }
  const missingActor = he
    ? "מערכת או חשבון שנמחק"
    : "System or deleted account";
  const actionLabels: Record<string, string> = he
    ? {
        product_created: "נוצר מוצר",
        product_updated: "עודכן מוצר",
        product_deleted: "נמחק מוצר",
        product_archived: "מוצר הועבר לארכיון",
        product_published: "פורסם מוצר",
        product_unpublished: "בוטל פרסום מוצר",
        category_created: "נוצרה קטגוריה",
        category_updated: "עודכנה קטגוריה",
        category_deleted: "נמחקה קטגוריה",
        product_price_set: "נקבע מחיר מוצר",
        product_price_deleted: "נמחק מחיר מוצר",
        product_image_added: "נוספה תמונת מוצר",
        product_image_updated: "עודכנה תמונת מוצר",
        product_image_deleted: "נמחקה תמונת מוצר",
        website_image_uploaded: "הועלתה תמונה לאתר",
        product_image_background_removed: "הוסר רקע מתמונת מוצר",
        product_image_original_restored: "שוחזרה תמונת המקור",
        product_image_variant_assigned: "תמונה שויכה לווריאנט",
        storefront_category_artwork_updated: "עודכן עיצוב קטגוריה",
        rail_items_reordered: "עודכן סדר המוצרים בפס",
        supplier_created: "נוצר ספק",
        supplier_updated: "עודכן ספק",
        supplier_deleted: "נמחק ספק",
        supplier_deactivated: "ספק הושבת",
        service_request_created: "נוצרה פנייה",
        stock_movement: "תנועת מלאי",
        sale_recorded: "נרשמה מכירה",
        pos_sale_recorded: "נרשמה מכירת קופה",
        variant_set_default: "נקבע וריאנט ברירת מחדל",
        variant_created: "נוצר וריאנט",
        variant_updated: "עודכן וריאנט",
        variant_deleted: "נמחק וריאנט",
        tax_rate_changed: "שונה שיעור המס",
        setting_changed: "הגדרה שונתה",
        account_control: "בקרת חשבון",
        account_deleted: "נמחק חשבון",
        ceo_added: "נוסף מנכ״ל",
        ceo_self_deleted: "מנכ״ל מחק את עצמו",
        request_update: "עודכנה פנייה",
        calculator_calculation_recorded: "חישוב מחשבון נרשם",
        calculator_history_cleared: "היסטוריית מחשבון נוקתה",
      }
    : {
        product_created: "Product Created",
        product_updated: "Product Updated",
        product_deleted: "Product Deleted",
        product_archived: "Product Archived",
        product_published: "Product Published",
        product_unpublished: "Product Unpublished",
        category_created: "Category Created",
        category_updated: "Category Updated",
        category_deleted: "Category Deleted",
        product_price_set: "Product Price Set",
        product_price_deleted: "Product Price Deleted",
        product_image_added: "Product Image Added",
        product_image_updated: "Product Image Updated",
        product_image_deleted: "Product Image Deleted",
        website_image_uploaded: "Website Image Uploaded",
        product_image_background_removed: "Image Background Removed",
        product_image_original_restored: "Original Image Restored",
        product_image_variant_assigned: "Image Assigned to Variant",
        storefront_category_artwork_updated: "Category Artwork Updated",
        rail_items_reordered: "Product Rail Reordered",
        supplier_created: "Supplier Created",
        supplier_updated: "Supplier Updated",
        supplier_deleted: "Supplier Deleted",
        supplier_deactivated: "Supplier Deactivated",
        service_request_created: "Request Created",
        stock_movement: "Stock Movement",
        sale_recorded: "Sale Recorded",
        pos_sale_recorded: "POS Sale Recorded",
        variant_set_default: "Default Variant Set",
        variant_created: "Variant Created",
        variant_updated: "Variant Updated",
        variant_deleted: "Variant Deleted",
        tax_rate_changed: "Tax Rate Changed",
        setting_changed: "Setting Changed",
        account_control: "Account Control",
        account_deleted: "Account Deleted",
        ceo_added: "CEO Added",
        ceo_self_deleted: "CEO Self Deleted",
        request_update: "Request Updated",
        calculator_calculation_recorded: "Calculator Calculation Recorded",
        calculator_history_cleared: "Calculator History Cleared",
      };

  const query =
    Object.entries(actionLabels).find(
      ([, label]) => label.toLowerCase() === debouncedSearch.toLowerCase(),
    )?.[0] ?? debouncedSearch;
  const load = useCallback(
    async (signal: AbortSignal) => {
      setLoading(true);
      setError("");
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      });
      if (query) params.set("q", query);
      if (action) params.set("action", action);
      if (entityType) params.set("entityType", entityType);
      if (range.from) params.set("from", range.from);
      if (range.to) params.set("to", range.to);
      try {
        const response = await fetch(`/api/management/audit?${params}`, {
          cache: "no-store",
          signal,
        });
        const data = await response.json();
        if (
          !response.ok ||
          !Array.isArray(data?.auditEvents) ||
          !Number.isInteger(data?.totalCount)
        )
          throw new Error(
            he
              ? "לא ניתן לטעון את יומן הביקורת"
              : "Unable to load audit history",
          );
        if (!signal.aborted) {
          setEvents(data.auditEvents);
          setTotalCount(data.totalCount);
        }
      } catch (failure) {
        if (!signal.aborted)
          setError(
            failure instanceof Error
              ? failure.message
              : he
                ? "שגיאת חיבור"
                : "Connection error",
          );
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    },
    [query, action, entityType, range.from, range.to, limit, offset, he],
  );
  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(controller.signal);
    return () => controller.abort();
  }, [load, revision]);
  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(he ? "he-IL" : "en-GB", {
      timeZone: "Asia/Jerusalem",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  const filterCount = [action, entityType, range.preset !== "all"].filter(
    Boolean,
  ).length;
  const filtered = Boolean(search || filterCount);
  function reset() {
    setSearch("");
    setAction("");
    setEntityType("");
    setRange({ preset: "all", from: "", to: "" });
    setOffset(0);
  }

  return (
    <section className="mgmt-audit-page mgmt-page-stack">
      <PageHeader
        title={he ? "יומן ביקורת" : "Audit history"}
        subtitle={
          he
            ? "התאריכים והשעות מוצגים לפי שעון ישראל"
            : "Dates and times are shown in Israel time"
        }
        actions={
          <button
            type="button"
            className="mgmt-button mgmt-button--ghost"
            onClick={refresh}
            disabled={loading}
          >
            <RefreshCw size={18} aria-hidden="true" />
            {he ? "רענון" : "Refresh"}
          </button>
        }
      />
      <CollectionSummary
        kind="audit"
        items={[
          {
            label: he ? "רשומות תואמות" : "Matching records",
            value: loading || error ? "—" : totalCount,
          },
          {
            label: he ? "בעמוד הנוכחי" : "On this page",
            value: loading || error ? "—" : events.length,
          },
          {
            label: he ? "סוגי פעולה בעמוד" : "Action types on this page",
            value:
              loading || error
                ? "—"
                : new Set(events.map((event) => event.action)).size,
          },
          {
            label: he ? "סוגי רשומה בעמוד" : "Entity types on this page",
            value:
              loading || error
                ? "—"
                : new Set(
                    events.map((event) => event.entity_type).filter(Boolean),
                  ).size,
          },
        ]}
      />
      <div className="mgmt-records">
        <Toolbar
          searchValue={search}
          onSearchChange={(value) => {
            setSearch(value.slice(0, 100));
            setOffset(0);
          }}
          searchLabel={he ? "חיפוש ביומן הביקורת" : "Search audit history"}
          searchPlaceholder={
            he
              ? "חיפוש פעולה, סוג רשומה, כתובת או מזהה רשומה…"
              : "Search action, entity, slug or record ID…"
          }
        >
          <button
            type="button"
            className="mgmt-button mgmt-button--secondary mgmt-audit-toggle"
            aria-controls="audit-filters"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            {he ? "מסננים" : "Filters"}
            {filterCount > 0 && ` (${filterCount})`}
          </button>
          <div id="audit-filters" className="mgmt-audit-filters">
            <label className="mgmt-filter-field">
              <span>{he ? "פעולה" : "Action"}</span>
              <select
                className="miro-input"
                value={action}
                onChange={(event) => {
                  setAction(event.target.value);
                  setOffset(0);
                }}
              >
                <option value="">{he ? "כל הפעולות" : "All actions"}</option>
                {[
                  ...new Set<string>([
                    ...Object.keys(actionLabels),
                    ...(action ? [action] : []),
                    ...events.map((event) => event.action),
                  ]),
                ].map((key) => (
                  <option key={key} value={key}>
                    {actionLabels[key] ?? key.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </label>
            <label className="mgmt-filter-field">
              <span>{he ? "סוג רשומה" : "Entity"}</span>
              <select
                className="miro-input"
                value={entityType}
                onChange={(event) => {
                  setEntityType(event.target.value);
                  setOffset(0);
                }}
              >
                <option value="">{he ? "כל הרשומות" : "All entities"}</option>
                {[
                  ...new Set([
                    "product",
                    "category",
                    "service",
                    "supplier",
                    "variant",
                    "user",
                    "request",
                    "order",
                    "setting",
                    "tax_rate",
                    "website_images",
                    "business_setting",
                    "product_image",
                    "service_request",
                    ...(entityType ? [entityType] : []),
                    ...events.flatMap((event) =>
                      event.entity_type ? [event.entity_type] : [],
                    ),
                  ]),
                ].map((key) => (
                  <option key={key} value={key}>
                    {he
                      ? ({
                          product: "מוצר",
                          category: "קטגוריה",
                          service: "שירות",
                          supplier: "ספק",
                          variant: "וריאנט",
                          user: "משתמש",
                          request: "בקשה",
                          order: "הזמנה",
                          setting: "הגדרה",
                          tax_rate: "שיעור מס",
                          website_images: "תמונות האתר",
                          business_setting: "הגדרת עסק",
                          product_image: "תמונת מוצר",
                          service_request: "פניית שירות",
                        }[key] ?? key)
                      : key.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </label>
            <DateRangePicker
              value={range}
              labels={dateRangeLabels(locale)}
              label={he ? "טווח תאריכים" : "Date range"}
              onChange={(next) => {
                setRange(next);
                setOffset(0);
              }}
            />
          </div>
          {filtered ? (
            <button
              type="button"
              className="mgmt-button mgmt-button--ghost"
              onClick={reset}
            >
              <X size={16} aria-hidden="true" />
              {he ? "איפוס מסננים" : "Reset filters"}
            </button>
          ) : null}
        </Toolbar>
        <span role="status" className="sr-only">
          {!loading &&
            !error &&
            (he
              ? `${totalCount} רשומות תואמות`
              : `${totalCount} matching records`)}
        </span>
        {error ? (
          <ErrorState
            title={error}
            onRetry={refresh}
            retryLabel={he ? "ניסיון נוסף" : "Retry"}
          />
        ) : loading && events.length === 0 ? (
          <TableSkeleton
            columns={
              he
                ? ["מועד", "מבצע", "פעולה", "רשומה", "פרטים", "פתיחה"]
                : ["Timestamp", "Actor", "Action", "Entity", "Details", "Open"]
            }
          />
        ) : (
          <div aria-busy={loading}>
            <DataTable
              captionHidden
              caption={he ? "רשומות ביקורת" : "Audit records"}
              minWidth="100%"
              tableClassName="mgmt-audit-records"
              isEmpty={events.length === 0}
              emptyState={
                <EmptyState
                  icon={<SearchCheck size={24} />}
                  title={he ? "לא נמצאו רשומות" : "No matching records"}
                  description={
                    he
                      ? "נסו טווח תאריכים או מסננים אחרים"
                      : "Try another date range or reset the filters"
                  }
                  compact
                />
              }
              head={
                <tr>
                  <th scope="col">{he ? "מועד" : "Timestamp"}</th>
                  <th scope="col">{he ? "מבצע" : "Actor"}</th>
                  <th scope="col">{he ? "פעולה" : "Action"}</th>
                  <th scope="col">{he ? "רשומה" : "Entity"}</th>
                  <th scope="col">{he ? "פרטים" : "Details"}</th>
                  <th scope="col">{he ? "פתיחה" : "Open"}</th>
                </tr>
              }
            >
              {events.map((event) => (
                <tr key={event.id}>
                  <td>
                    <time dateTime={event.created_at} dir="ltr">
                      {formatDate(event.created_at)}
                    </time>
                    <span className="mgmt-audit-actor" dir="auto">
                      {event.profiles?.full_name ||
                        event.user_id ||
                        missingActor}
                    </span>
                  </td>
                  <td>
                    <OverflowText
                      text={
                        event.profiles?.full_name ||
                        event.user_id ||
                        missingActor
                      }
                    />
                  </td>
                  <td>
                    <StatusBadge tone="neutral" withDot={false}>
                      {actionLabels[event.action] ??
                        event.action.replaceAll("_", " ")}
                    </StatusBadge>
                  </td>
                  <td>
                    <span className="mgmt-table-cell-stack">
                      <span>{event.entity_type ?? "—"}</span>
                      <OverflowText
                        text={event.entity_id ?? "—"}
                        dir="ltr"
                        className="mgmt-identifier"
                      />
                    </span>
                  </td>
                  <td>
                    <OverflowText
                      text={
                        Object.entries(event.details ?? {})
                          .map(
                            ([key, value]) =>
                              `${key.replaceAll("_", " ")}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`,
                          )
                          .join(" · ") || "—"
                      }
                    />
                  </td>
                  <td>
                    <IconAction
                      label={he ? "פתיחת רשומת ביקורת" : "Open audit record"}
                      onClick={() => setSelected(event)}
                    >
                      <Eye size={18} aria-hidden="true" />
                    </IconAction>
                  </td>
                </tr>
              ))}
            </DataTable>
          </div>
        )}
        {!error && (
          <Pager
            totalCount={totalCount}
            limit={limit}
            offset={offset}
            onOffsetChange={setOffset}
            onLimitChange={(nextLimit) => {
              setLimit(nextLimit);
              setOffset(0);
            }}
            locale={locale}
            busy={loading || debouncedSearch !== search.trim()}
          />
        )}
      </div>
      <Dialog
        open={selected !== null}
        onClose={() => setSelected(null)}
        className="mgmt-audit-dialog"
        title={he ? "פרטי רשומת ביקורת" : "Audit record details"}
        closeLabel={he ? "סגירה" : "Close"}
        size="md"
      >
        {selected ? (
          <dl className="mgmt-audit-details">
            {(
              [
                [he ? "מזהה רשומה" : "Record ID", selected.id],
                [
                  he ? "פעולה" : "Action",
                  actionLabels[selected.action] ?? selected.action,
                ],
                ...(actionLabels[selected.action]
                  ? ([
                      [he ? "קוד פעולה" : "Action code", selected.action],
                    ] as const)
                  : []),
                [
                  he ? "מבצע" : "Actor",
                  selected.profiles?.full_name ||
                    selected.user_id ||
                    missingActor,
                ],
                [he ? "מזהה מבצע" : "Actor ID", selected.user_id],
                [
                  he ? "מועד בישראל" : "Israel time",
                  formatDate(selected.created_at),
                ],
                [he ? "סוג רשומה" : "Entity", selected.entity_type],
                [he ? "מזהה ישות" : "Entity ID", selected.entity_id],
                [
                  he ? "פרטים" : "Details",
                  JSON.stringify(selected.details, null, 2),
                ],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd dir="auto">{value ?? "—"}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </Dialog>
    </section>
  );
}
