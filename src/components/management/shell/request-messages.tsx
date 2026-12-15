"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageSquareText } from "lucide-react";
import Link from "@/components/motion/motion-link";
import { type Locale, withLocale } from "@/lib/i18n";
import { requestStatusLabels } from "../requests/copy";
import { RequestDrawer } from "../requests/request-drawer";
import { useRequestStaff } from "../requests/use-request-staff";
import {
  REQUEST_UPDATED,
  type RequestStatus,
  type ServiceRequestRow,
} from "../requests/types";
import { Drawer, IconAction, StatusBadge } from "../ui";
import styles from "./catalog-image-alerts.module.css";
import inbox from "./request-messages.module.css";

type Props = {
  locale: Locale;
  pathname: string | null;
  selfId: string;
  selfName: string;
};

function MessageDetails({
  row,
  onClose,
  locale,
  selfId,
  selfName,
}: Omit<Props, "pathname"> & {
  row: ServiceRequestRow;
  onClose: () => void;
}) {
  const [request, setRequest] = useState(row);
  const { staff, staffError } = useRequestStaff(locale);
  return (
    <RequestDrawer
      open
      request={request}
      locale={locale}
      selfId={selfId}
      selfName={selfName}
      staff={staff}
      staffError={staffError}
      onClose={onClose}
      onUpdated={(_, patch) =>
        setRequest((current) => ({ ...current, ...patch }))
      }
    />
  );
}

export function RequestMessages({ locale, pathname, selfId, selfName }: Props) {
  const he = locale === "he";
  const title = he ? "הודעות מלקוחות" : "Customer messages";
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<ServiceRequestRow | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [rows, setRows] = useState<ServiceRequestRow[] | null>(null);
  const [failure, setFailure] = useState<"limited" | "unavailable" | null>(
    null,
  );
  const retryAt = useRef(0);
  const queueLink = useRef<HTMLAnchorElement>(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const close = useCallback(() => {
    setOpen(false);
    setRows(null);
    setSelected(null);
  }, []);
  const closeDetails = useCallback(() => {
    setSelected(null);
    // Closing a handled request removes the button that opened the drawer.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) queueLink.current?.focus();
    });
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    let active: AbortController | undefined;
    async function read() {
      window.clearTimeout(timer);
      if (document.hidden || active) return;
      const delay = retryAt.current - Date.now();
      if (delay > 0) {
        timer = window.setTimeout(read, delay);
        return;
      }
      const controller = new AbortController();
      active = controller;
      const timeout = window.setTimeout(() => controller.abort(), 20_000);
      try {
        // Only request customer details while the inbox is open.
        const query = open ? "status=open&limit=8" : "view=open-count";
        const response = await fetch(`/api/management/requests?${query}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (active !== controller) return;
        if (response.status === 401 || response.status === 403) {
          setRows(null);
          setSelected(null);
          setTotal(null);
        }
        if (response.status === 429) retryAt.current = Date.now() + 60_000;
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (active !== controller) return;
        if (
          !Number.isSafeInteger(data.totalCount) ||
          data.totalCount < 0 ||
          (open && !Array.isArray(data.rows))
        )
          throw new Error();
        setTotal(data.totalCount);
        if (open) setRows(data.rows);
        setFailure(null);
      } catch {
        if (active === controller)
          setFailure(retryAt.current > Date.now() ? "limited" : "unavailable");
      } finally {
        window.clearTimeout(timeout);
        if (active === controller) {
          active = undefined;
          if (!document.hidden)
            timer = window.setTimeout(
              read,
              Math.max(45_000, retryAt.current - Date.now()),
            );
        }
      }
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) void read();
    }
    timer = window.setTimeout(read, 0);
    window.addEventListener(REQUEST_UPDATED, refresh);
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", read);
    return () => {
      window.clearTimeout(timer);
      active?.abort();
      active = undefined;
      window.removeEventListener(REQUEST_UPDATED, refresh);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", read);
    };
  }, [open, pathname, revision, refresh]);

  const label = total ? `${title} (${total})` : title;
  const date = new Intl.DateTimeFormat(he ? "he-IL" : "en-IL", {
    timeZone: "Asia/Jerusalem",
    dateStyle: "medium",
    timeStyle: "short",
  });
  return (
    <>
      <IconAction
        className={styles.trigger}
        label={
          failure
            ? `${label} · ${he ? "העדכון נכשל" : "Refresh failed"}`
            : label
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          setOpen(true);
        }}
      >
        <MessageSquareText size={19} aria-hidden="true" />
        {total || failure ? (
          <span className={styles.badge} aria-hidden="true">
            {total ? (total > 99 ? "99+" : total) : "!"}
          </span>
        ) : null}
      </IconAction>
      <Drawer
        open={open}
        side="end"
        onClose={close}
        title={title}
        closeLabel={he ? "סגירה" : "Close"}
      >
        <div className={styles.panel}>
          <Link
            ref={queueLink}
            className="mgmt-button mgmt-button--secondary"
            href={withLocale(locale, "admin/requests") + "?status=open"}
            prefetch={false}
            onClick={close}
          >
            {he ? "כל הפניות הפתוחות" : "All open requests"}
          </Link>
          {failure ? (
            <div role="alert" className={styles.summary}>
              {failure === "limited"
                ? he
                  ? "העדכון יתחדש אוטומטית בעוד דקה."
                  : "Messages will refresh automatically in a minute."
                : he
                  ? "לא ניתן לעדכן את ההודעות."
                  : "Messages could not be refreshed."}
              {failure !== "limited" && (
                <button
                  type="button"
                  className="mgmt-button mgmt-button--secondary"
                  onClick={refresh}
                >
                  {he ? "ניסיון חוזר" : "Retry"}
                </button>
              )}
            </div>
          ) : (
            <p role="status" className={styles.muted}>
              {!rows
                ? he
                  ? "טוען הודעות…"
                  : "Loading messages…"
                : !total
                  ? he
                    ? "אין פניות פתוחות."
                    : "No open requests."
                  : he
                    ? `פניות פתוחות: ${total} · החדשות ביותר תחילה`
                    : `${total} open · Newest first`}
            </p>
          )}
          {rows?.length ? (
            <ul className={inbox.list}>
              {rows.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className={inbox.message}
                    onClick={(event) => {
                      event.currentTarget.focus({ preventScroll: true });
                      setSelected(row);
                    }}
                    aria-haspopup="dialog"
                  >
                    <span className={inbox.heading}>
                      <strong>
                        <bdi>{row.customer.name}</bdi>
                      </strong>
                      <StatusBadge status={row.status}>
                        {requestStatusLabels[row.status as RequestStatus]?.[
                          locale
                        ] ?? row.status}
                      </StatusBadge>
                    </span>
                    <span className={inbox.preview} dir="auto">
                      {row.message}
                    </span>
                    <time className={styles.muted} dateTime={row.created_at}>
                      {date.format(new Date(row.created_at))}
                    </time>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </Drawer>
      {selected && (
        <MessageDetails
          row={selected}
          selfId={selfId}
          selfName={selfName}
          locale={locale}
          onClose={closeDetails}
        />
      )}
    </>
  );
}
