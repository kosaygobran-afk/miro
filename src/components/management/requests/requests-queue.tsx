"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  Inbox,
  X,
  RefreshCw,
  SlidersHorizontal,
  UserRound,
  Clock3,
  MessageSquare,
} from "lucide-react";
import {
  OverflowText,
  IconAction,
  DataTable,
  DateRangePicker,
  EmptyState,
  ErrorState,
  TableSkeleton,
  Notice,
  Drawer,
  MetricCard,
  StatusBadge,
  Toolbar,
  dateRangeLabels,
  resolveDateRange,
  type DateRangeValue,
} from "../ui";
import { requestsQueueCopy as copy, requestStatusLabels } from "./copy";
import { RequestDrawer, formatReceived, whatsappHref } from "./request-drawer";
import {
  REQUEST_STATUSES,
  type ProductFilterOption,
  type RequestStatus,
  type ServiceRequestRow,
  REQUEST_UPDATED,
} from "./types";
import { useRequestStaff } from "./use-request-staff";
import styles from "./requests-queue.module.css";

import { israelDayStart } from "@/lib/management-audit";
import {
  ReportingHeader,
  ReportChoices,
  reportingStyles as report,
} from "../ui/reporting-workspace";

const PAGE_SIZE = 25;
const STALE_AFTER_HOURS = 48;

function isRequestStatus(status: string): status is RequestStatus {
  return (REQUEST_STATUSES as readonly string[]).includes(status);
}

function toFromIso(date: string): string {
  return israelDayStart(date);
}

function toToIso(date: string): string {
  return new Date(
    new Date(israelDayStart(date, true)).getTime() - 1,
  ).toISOString();
}

function ageText(ageMs: number, locale: "he" | "en"): string {
  const hours = ageMs / 3_600_000;
  const days = Math.max(1, Math.floor(hours / 24));
  return locale === "he"
    ? `${days} ${copy.ageDays.he}`
    : `${days}${copy.ageDays.en}`;
}

/* ---------- Product filter combobox (debounced against the products API) ---------- */

type ProductFilterProps = {
  locale: "he" | "en";
  value: ProductFilterOption | null;
  onChange: (option: ProductFilterOption | null) => void;
};

function ProductFilter({ locale, value, onChange }: ProductFilterProps) {
  const he = locale === "he";
  const t = (map: Record<"he" | "en", string>) => map[locale];
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<
    ProductFilterOption[] | "error" | null
  >(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (value || !open) return;
    const controller = new AbortController();
    const handle = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/management/products?view=summary&q=${encodeURIComponent(input.trim())}&limit=20`,
          { cache: "no-store", signal: controller.signal },
        );
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!Array.isArray(data.products)) throw new Error();
        // The backend also matches SKU and slug, which need not appear in the name.
        if (!controller.signal.aborted)
          setOptions(
            data.products.map(
              ({ id, name_he, name_en }: ProductFilterOption) => ({
                id,
                name_he,
                name_en,
              }),
            ),
          );
      } catch {
        if (!controller.signal.aborted) setOptions("error");
      }
    }, 300);
    return () => {
      clearTimeout(handle);
      controller.abort();
    };
  }, [input, open, retry, value]);

  if (value) {
    return (
      <span className={styles.comboSelected}>
        <span dir="auto">{he ? value.name_he : value.name_en}</span>
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label={t(copy.productClear)}
        >
          <X size={13} aria-hidden="true" />
        </button>
      </span>
    );
  }

  return (
    <div
      className={styles.combo}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) {
          setOpen(false);
        }
      }}
    >
      <label className={styles.selectLabel} htmlFor="rq-product-filter">
        {t(copy.productLabel)}
      </label>
      <input
        id="rq-product-filter"
        className={styles.input}
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls="rq-product-options"
        autoComplete="off"
        value={input}
        placeholder={t(copy.productSearchPlaceholder)}
        onChange={(event) => {
          setInput(event.target.value);
          setOptions(null);
          setOpen(true);
        }}
        onFocus={() => {
          if (!open) setOptions(null);
          setOpen(true);
        }}
        maxLength={200}
      />
      {open ? (
        <ul
          className={styles.comboList}
          role="listbox"
          id="rq-product-options"
          aria-label={t(copy.productLabel)}
        >
          {options === null ? (
            <li className={styles.comboStatus}>{t(copy.productLoading)}</li>
          ) : options === "error" ? (
            <li className={styles.comboStatus}>
              {t(copy.productError)}{" "}
              <button
                type="button"
                onClick={() => {
                  setOptions(null);
                  setRetry((n) => n + 1);
                }}
              >
                {t(copy.errorRetry)}
              </button>
            </li>
          ) : options.length === 0 ? (
            <li className={styles.comboStatus}>{t(copy.productNoResults)}</li>
          ) : (
            options.map((option) => (
              <li key={option.id} role="option" aria-selected={false}>
                <button
                  type="button"
                  className={styles.comboOption}
                  onClick={() => {
                    onChange(option);
                    setInput("");
                    setOpen(false);
                  }}
                >
                  <span dir="auto">{he ? option.name_he : option.name_en}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

/* ---------- Request work queue ---------- */

export function RequestsQueue({
  locale,
  selfId,
  selfName,
  initialStatus = "all",
  initialStale = false,
}: {
  locale: "he" | "en";
  selfId: string;
  selfName: string;
  initialStatus?: "all" | "open" | RequestStatus;
  initialStale?: boolean;
}) {
  const he = locale === "he";
  const t = (map: Record<"he" | "en", string>) => map[locale];

  const [view, setView] = useState<"table" | "board">("table");
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Filters
  const [statusTab, setStatusTab] = useState<"all" | "open" | RequestStatus>(
    initialStale ? "new" : initialStatus,
  );
  const [assigned, setAssigned] = useState("any");
  const [staleOnly, setStaleOnly] = useState(initialStale);
  const [source, setSource] = useState("");
  const [localeFilter, setLocaleFilter] = useState("");
  const [productOption, setProductOption] =
    useState<ProductFilterOption | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [dateRange, setDateRange] = useState<DateRangeValue | null>(null);

  // Data
  const [rows, setRows] = useState<ServiceRequestRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [resolvedKey, setResolvedKey] = useState("");
  // Snapshot of "now" taken when the list resolves (async fetch callback, so
  // it stays out of render and satisfy react-hooks/purity).
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  const [knownSources, setKnownSources] = useState<string[]>([]);

  const { staff, staffError } = useRequestStaff(locale);

  const [selected, setSelected] = useState<ServiceRequestRow | null>(null);

  // A mount or whitespace-only edit must not reset a page selected meanwhile.
  useEffect(() => {
    const nextQuery = searchInput.trim();
    if (nextQuery === q) return;
    const handle = setTimeout(() => {
      setQ(nextQuery);
      setOffset(0);
    }, 400);
    return () => clearTimeout(handle);
  }, [searchInput, q]);

  // A fetch key doubles as the loading signal: while the resolved key lags
  // the current one, the queue is (re)loading — no setState in the effect body.
  const fetchKey = useMemo(
    () =>
      JSON.stringify([
        statusTab,
        staleOnly,
        assigned,
        source,
        localeFilter,
        productOption?.id ?? "",
        q,
        dateRange?.from ?? "",
        dateRange?.to ?? "",
        offset,
        reloadKey,
      ]),
    [
      statusTab,
      staleOnly,
      assigned,
      source,
      localeFilter,
      productOption,
      q,
      dateRange,
      offset,
      reloadKey,
    ],
  );
  const loading = resolvedKey !== fetchKey;

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    params.set("status", statusTab);
    if (staleOnly) params.set("stale", "true");
    params.set("assigned", assigned);
    if (source) params.set("source", source);
    if (productOption) params.set("productId", productOption.id);
    if (localeFilter) params.set("locale", localeFilter);
    if (q) params.set("q", q);
    if (dateRange?.from) params.set("dateFrom", toFromIso(dateRange.from));
    if (dateRange?.to) params.set("dateTo", toToIso(dateRange.to));
    params.set("limit", String(PAGE_SIZE));
    params.set("offset", String(offset));

    fetch(`/api/management/requests?${params.toString()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (controller.signal.aborted) return;
        // Closing or reassigning the last matching row can remove this page.
        if (offset > 0 && res.status === 416) {
          setOffset(0);
          return;
        }
        if (!res.ok) {
          setError(
            typeof data?.error === "string" && data.error
              ? data.error
              : copy.errorTitle[locale],
          );
          setRows([]);
          setTotalCount(0);
          setResolvedKey(fetchKey);
          return;
        }
        if (offset > 0 && offset >= data.totalCount) {
          setOffset(
            Math.max(0, Math.ceil(data.totalCount / PAGE_SIZE) - 1) * PAGE_SIZE,
          );
          return;
        }
        setError("");
        setRows((data.rows ?? []) as ServiceRequestRow[]);
        setTotalCount(
          typeof data.totalCount === "number" ? data.totalCount : 0,
        );
        setResolvedKey(fetchKey);
        setLoadedAt(Date.now());
        const seen = ((data.rows ?? []) as ServiceRequestRow[])
          .map((row) => row.source)
          .filter(Boolean);
        if (seen.length > 0) {
          setKnownSources((prev) => [...new Set([...prev, ...seen])]);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError(copy.errorTitle[locale]);
          setResolvedKey(fetchKey);
        }
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fetchKey fully encodes every parameter used here
  }, [fetchKey, locale]);

  useEffect(() => {
    const refresh = () => setReloadKey((key) => key + 1);
    window.addEventListener(REQUEST_UPDATED, refresh);
    return () => window.removeEventListener(REQUEST_UPDATED, refresh);
  }, []);

  const setFilter = (setter: () => void) => {
    setter();
    setOffset(0);
  };

  const selectStatus = (status: typeof statusTab) => {
    setFilter(() => {
      if (status !== "new") setStaleOnly(false);
      setStatusTab(status);
    });
  };

  const applyRowUpdate = (
    id: string,
    patch: {
      status: string;
      assignedTo: { id: string; displayName: string | null } | null;
    },
  ) => {
    setRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
    setSelected((prev) =>
      prev && prev.id === id ? { ...prev, ...patch } : prev,
    );
  };

  const statusLabel = (status: string): string =>
    isRequestStatus(status) ? requestStatusLabels[status][locale] : status;

  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const pages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const showSkeleton = loading && rows.length === 0 && !error;

  const resetFilters = () => {
    setStatusTab("all");
    setStaleOnly(false);
    setAssigned("any");
    setSource("");
    setLocaleFilter("");
    setProductOption(null);
    setSearchInput("");
    setQ("");
    setDateRange(null);
    setOffset(0);
  };
  const advancedCount = [
    assigned !== "any",
    !!source,
    !!localeFilter,
    !!productOption,
    !!dateRange,
    staleOnly,
  ].filter(Boolean).length;
  const overdue = rows.filter(
    (row) =>
      row.status === "new" &&
      loadedAt !== null &&
      loadedAt - new Date(row.created_at).getTime() >=
        STALE_AFTER_HOURS * 3_600_000,
  ).length;
  return (
    <section className={`${styles.stack} ${report.workspace}`}>
      <ReportingHeader
        locale={locale}
        section="requests"
        title={he ? "פניות לקוחות" : "Customer requests"}
        subtitle={
          he
            ? "פניות נשארות פתוחות עד לסגירה או לסימון כדואר זבל."
            : "Requests stay open until you close them or mark them as spam."
        }
        actions={
          <button
            type="button"
            className="mgmt-button mgmt-button--secondary"
            disabled={loading}
            onClick={() => setReloadKey((key) => key + 1)}
          >
            <RefreshCw size={17} aria-hidden="true" />
            {he ? "רענון פניות" : "Refresh queue"}
          </button>
        }
      />
      <div className="mgmt-page-summary">
        <MetricCard
          icon={<Inbox size={20} />}
          label={he ? "פניות התואמות לסינון" : "Matching requests"}
          value={loading ? "—" : totalCount}
        />
        <MetricCard
          icon={<MessageSquare size={20} />}
          label={he ? "חדשות בעמוד זה" : "New on this page"}
          value={
            loading ? "—" : rows.filter((row) => row.status === "new").length
          }
        />
        <MetricCard
          icon={<UserRound size={20} />}
          label={he ? "ללא שיוך בעמוד זה" : "Unassigned on this page"}
          value={loading ? "—" : rows.filter((row) => !row.assignedTo).length}
        />
        <MetricCard
          icon={<Clock3 size={20} />}
          label={
            he ? "ממתינות מעל 48 שעות בעמוד" : "New for over 48h on this page"
          }
          value={loading ? "—" : overdue}
        />
      </div>
      <div className="mgmt-records">
        <div className="mgmt-records__bar">
          <ReportChoices
            label={he ? "תצוגת פניות" : "Queue view"}
            value={view}
            onChange={setView}
            options={[
              { value: "table", label: he ? "טבלה" : "Table" },
              { value: "board", label: he ? "לוח עבודה" : "Work board" },
            ]}
          />
          <div className={styles.quickActions}>
            <button
              type="button"
              className="mgmt-button mgmt-button--ghost"
              aria-pressed={assigned === selfId}
              onClick={() =>
                setFilter(() =>
                  setAssigned(assigned === selfId ? "any" : selfId),
                )
              }
            >
              {he ? "הפניות שלי" : "Assigned to me"}
            </button>
            <button
              type="button"
              className="mgmt-button mgmt-button--secondary"
              onClick={() => setFiltersOpen(true)}
            >
              <SlidersHorizontal size={17} aria-hidden="true" />
              {he ? "סינון מתקדם" : "Advanced filters"}
              {advancedCount ? (
                <span className={styles.filterCount}>{advancedCount}</span>
              ) : null}
            </button>
            {advancedCount || statusTab !== "all" || searchInput ? (
              <button
                type="button"
                className="mgmt-button mgmt-button--ghost"
                onClick={resetFilters}
              >
                {he ? "נקה סינון" : "Reset filters"}
              </button>
            ) : null}
          </div>
        </div>

        <Toolbar
          searchValue={searchInput}
          onSearchChange={setSearchInput}
          searchPlaceholder={t(copy.searchPlaceholder)}
          searchLabel={t(copy.searchLabel)}
        >
          <div className={styles.filtersRow}>
            <div
              className={styles.statusTabs}
              role="group"
              aria-label={t(copy.statusFilterLabel)}
            >
              <button
                type="button"
                className={styles.statusTab}
                aria-pressed={statusTab === "all"}
                onClick={() => selectStatus("all")}
              >
                {t(copy.statusAll)}
              </button>
              <button
                type="button"
                className={styles.statusTab}
                aria-pressed={statusTab === "open"}
                onClick={() => selectStatus("open")}
              >
                {he ? "פתוחות" : "Open"}
              </button>
              {REQUEST_STATUSES.map((status) => (
                <button
                  key={status}
                  type="button"
                  className={styles.statusTab}
                  aria-pressed={statusTab === status}
                  onClick={() => selectStatus(status)}
                >
                  {statusLabel(status)}
                </button>
              ))}
            </div>
          </div>
        </Toolbar>

        <Drawer
          open={filtersOpen}
          onClose={() => setFiltersOpen(false)}
          title={he ? "סינון פניות" : "Filter requests"}
          side="end"
          className={report.drawer}
          closeLabel={he ? "סגירה" : "Close"}
        >
          <div className={styles.drawerFilters}>
            <p className={report.muted}>
              {he
                ? "בחר את הפניות שחשובות לעבודה שלך. הסינון חל על כל התוצאות."
                : "Focus on the requests that matter. Filters apply across all results."}
            </p>
            <label className="flex items-center gap-3 min-h-11">
              <input
                type="checkbox"
                checked={staleOnly}
                onChange={(event) =>
                  setFilter(() => {
                    if (event.target.checked) setStatusTab("new");
                    setStaleOnly(event.target.checked);
                  })
                }
              />
              {he
                ? "פניות חדשות הממתינות מעל 48 שעות"
                : "New requests waiting over 48 hours"}
            </label>
            <div className={styles.selectWrap}>
              <label className={styles.selectLabel} htmlFor="rq-assignee">
                {t(copy.assigneeLabel)}
              </label>
              <select
                id="rq-assignee"
                className={styles.select}
                value={assigned}
                onChange={(event) =>
                  setFilter(() => setAssigned(event.target.value))
                }
              >
                <option value="any">{t(copy.assigneeAny)}</option>
                <option value="unassigned">{t(copy.assigneeUnassigned)}</option>
                {staff.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.selectWrap}>
              <label className={styles.selectLabel} htmlFor="rq-source">
                {t(copy.sourceLabel)}
              </label>
              <select
                id="rq-source"
                className={styles.select}
                value={source}
                onChange={(event) =>
                  setFilter(() => setSource(event.target.value))
                }
              >
                <option value="">{t(copy.sourceAny)}</option>
                {knownSources.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.selectWrap}>
              <label className={styles.selectLabel} htmlFor="rq-locale">
                {t(copy.localeLabel)}
              </label>
              <select
                id="rq-locale"
                className={styles.select}
                value={localeFilter}
                onChange={(event) =>
                  setFilter(() => setLocaleFilter(event.target.value))
                }
              >
                <option value="">{t(copy.localeAny)}</option>
                <option value="he">עברית</option>
                <option value="en">English</option>
              </select>
            </div>

            <ProductFilter
              locale={locale}
              value={productOption}
              onChange={(option) => setFilter(() => setProductOption(option))}
            />

            <button
              type="button"
              className={styles.toggleButton}
              aria-pressed={dateRange !== null}
              onClick={() =>
                setFilter(() =>
                  setDateRange((prev) =>
                    prev
                      ? null
                      : { preset: "last7", ...resolveDateRange("last7") },
                  ),
                )
              }
            >
              {t(copy.dateFilterToggle)}
            </button>
            {dateRange ? (
              <div className={styles.dateFilterPanel}>
                <DateRangePicker
                  value={dateRange}
                  onChange={(next) => setFilter(() => setDateRange(next))}
                  labels={dateRangeLabels(locale)}
                />
                <button
                  type="button"
                  className={styles.toggleButton}
                  onClick={() => setFilter(() => setDateRange(null))}
                >
                  {t(copy.dateFilterClear)}
                </button>
              </div>
            ) : null}

            <button
              type="button"
              className="mgmt-button mgmt-button--primary"
              onClick={() => setFiltersOpen(false)}
            >
              {he ? "הצג תוצאות" : "Show results"}
            </button>
            <button
              type="button"
              className="mgmt-button mgmt-button--ghost"
              onClick={resetFilters}
            >
              {he ? "נקה סינון" : "Reset filters"}
            </button>
          </div>
        </Drawer>

        {staffError ? <Notice tone="warning">{staffError}</Notice> : null}

        {error ? (
          <ErrorState
            title={copy.errorTitle[locale]}
            description={error === copy.errorTitle[locale] ? undefined : error}
            onRetry={() => setReloadKey((key) => key + 1)}
            retryLabel={t(copy.errorRetry)}
          />
        ) : showSkeleton ? (
          <TableSkeleton
            columns={[
              t(copy.colContact),
              t(copy.colProduct),
              t(copy.colReceived),
              t(copy.colStatus),
              t(copy.colAssignee),
              he ? "פעולות" : "Actions",
            ]}
            rows={6}
          />
        ) : (
          <>
            <div aria-busy={loading}>
              {view === "board" && rows.length > 0 ? (
                <>
                  <p className={report.muted}>
                    {he
                      ? "הלוח מציג את העמוד הנוכחי. עבור בין עמודים כדי לראות פניות נוספות."
                      : "The board shows the current page. Use pagination to see more requests."}
                  </p>
                  <div className={styles.board}>
                    {REQUEST_STATUSES.map((status) => (
                      <section
                        key={status}
                        className={styles.boardColumn}
                        data-status={status}
                        aria-label={statusLabel(status)}
                      >
                        <h2 className={styles.boardTitle}>
                          <span>{statusLabel(status)}</span>
                          <span>
                            {rows.filter((row) => row.status === status).length}
                          </span>
                        </h2>
                        {rows
                          .filter((row) => row.status === status)
                          .map((row) => (
                            <button
                              key={row.id}
                              type="button"
                              className={styles.requestCard}
                              onClick={() => setSelected(row)}
                            >
                              <OverflowText
                                text={row.customer.name}
                                focusable={false}
                              />
                              <span className={styles.productMeta}>
                                <OverflowText
                                  text={
                                    row.product
                                      ? he
                                        ? row.product.name_he
                                        : row.product.name_en
                                      : t(copy.noProduct)
                                  }
                                  focusable={false}
                                />
                              </span>
                              <span className={styles.cardMessage}>
                                {row.message}
                              </span>
                              <span className={styles.cardFooter}>
                                <time dateTime={row.created_at}>
                                  {new Date(row.created_at).toLocaleDateString(
                                    he ? "he-IL" : "en-IL",
                                    {
                                      timeZone: "Asia/Jerusalem",
                                      month: "short",
                                      day: "numeric",
                                    },
                                  )}
                                </time>
                                <span>
                                  {row.assignedTo
                                    ? row.assignedTo.displayName || selfName
                                    : t(copy.unassignedShort)}
                                </span>
                              </span>
                            </button>
                          ))}
                        {!rows.some((row) => row.status === status) ? (
                          <p className={report.muted}>
                            {he
                              ? "אין פניות בעמוד זה"
                              : "No requests on this page"}
                          </p>
                        ) : null}
                      </section>
                    ))}
                  </div>
                </>
              ) : (
                <DataTable
                  tableClassName={styles.queueTable}
                  captionHidden
                  caption={t(copy.tableCaption)}
                  minWidth="56rem"
                  isEmpty={rows.length === 0}
                  emptyState={
                    <EmptyState
                      icon={<Inbox size={22} aria-hidden="true" />}
                      title={t(copy.emptyTitle)}
                      description={t(copy.emptyDescription)}
                    />
                  }
                  head={
                    <tr>
                      <th scope="col">{t(copy.colContact)}</th>
                      <th scope="col">{t(copy.colProduct)}</th>
                      <th scope="col">{t(copy.colReceived)}</th>
                      <th scope="col">{t(copy.colStatus)}</th>
                      <th scope="col">{t(copy.colAssignee)}</th>
                      <th scope="col">
                        <span className="sr-only">{t(copy.colOpen)}</span>
                      </th>
                    </tr>
                  }
                >
                  {rows.map((row) => {
                    const received = formatReceived(row.created_at, locale);
                    const ageMs =
                      loadedAt === null
                        ? 0
                        : loadedAt - new Date(row.created_at).getTime();
                    const stale =
                      row.status === "new" &&
                      loadedAt !== null &&
                      ageMs >= STALE_AFTER_HOURS * 3_600_000;
                    const productName = row.product
                      ? he
                        ? row.product.name_he
                        : row.product.name_en
                      : null;
                    return (
                      <tr key={row.id}>
                        <td>
                          <div className={styles.contactCell}>
                            <span className={styles.contactName} dir="auto">
                              <OverflowText text={row.customer.name} />
                            </span>
                            <span className={styles.contactLinks}>
                              {row.customer.phone ? (
                                <a href={`tel:${row.customer.phone}`} dir="ltr">
                                  <OverflowText
                                    text={row.customer.phone}
                                    dir="ltr"
                                    focusable={false}
                                  />
                                </a>
                              ) : null}
                              <a
                                href={`mailto:${row.customer.email}`}
                                dir="ltr"
                              >
                                <OverflowText
                                  text={row.customer.email}
                                  dir="ltr"
                                  focusable={false}
                                />
                              </a>
                              {row.customer.phone ? (
                                <a
                                  href={whatsappHref(row.customer.phone)}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {t(copy.whatsappAction)}
                                </a>
                              ) : null}
                            </span>
                          </div>
                        </td>
                        <td>
                          {productName ? (
                            <>
                              <OverflowText text={productName} />
                              {row.variant ? (
                                <>
                                  {" "}
                                  <span
                                    className={styles.productMeta}
                                    dir="ltr"
                                  >
                                    <OverflowText
                                      text={row.variant.sku}
                                      dir="ltr"
                                    />
                                  </span>
                                </>
                              ) : null}
                            </>
                          ) : (
                            <span className={styles.productMeta}>
                              {t(copy.noProduct)}
                            </span>
                          )}
                        </td>
                        <td>
                          <time dateTime={received.dateTime} dir="ltr">
                            {received.text}
                          </time>
                          {stale ? (
                            <span className={styles.ageBadge}>
                              {ageText(ageMs, locale)}
                            </span>
                          ) : null}
                        </td>
                        <td>
                          <StatusBadge status={row.status}>
                            {statusLabel(row.status)}
                          </StatusBadge>
                        </td>
                        <td>
                          {row.assignedTo ? (
                            <span dir="auto">
                              <OverflowText
                                text={
                                  (row.assignedTo.id === selfId
                                    ? selfName || row.assignedTo.displayName
                                    : row.assignedTo.displayName) ??
                                  t(copy.assigneeUnassigned)
                                }
                              />
                            </span>
                          ) : (
                            <span className={styles.productMeta}>
                              {t(copy.unassignedShort)}
                            </span>
                          )}
                        </td>
                        <td>
                          <IconAction
                            className={styles.rowChevron}
                            label={t(copy.openDetails)}
                            onClick={() => setSelected(row)}
                          >
                            <ChevronLeft size={16} aria-hidden="true" />
                          </IconAction>
                        </td>
                      </tr>
                    );
                  })}
                </DataTable>
              )}
            </div>

            {totalCount > 0 ? (
              <div className={styles.pagination}>
                <p className={styles.paginationInfo} aria-live="polite">
                  {`${totalCount} ${t(copy.resultsCount)} · ${page} ${t(copy.paginationOf)} ${pages}`}
                </p>
                <div className={styles.paginationButtons}>
                  <button
                    type="button"
                    className="mgmt-button mgmt-button--ghost"
                    disabled={loading || offset === 0}
                    onClick={() =>
                      setOffset((prev) => Math.max(0, prev - PAGE_SIZE))
                    }
                  >
                    {t(copy.prevPage)}
                  </button>
                  <button
                    type="button"
                    className="mgmt-button mgmt-button--ghost"
                    disabled={loading || offset + PAGE_SIZE >= totalCount}
                    onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
                  >
                    {t(copy.nextPage)}
                  </button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
      <RequestDrawer
        key={selected?.id}
        open={selected !== null}
        request={selected}
        staff={staff}
        staffError={staffError}
        selfId={selfId}
        selfName={selfName}
        locale={locale}
        onClose={() => setSelected(null)}
        onUpdated={applyRowUpdate}
      />
    </section>
  );
}
