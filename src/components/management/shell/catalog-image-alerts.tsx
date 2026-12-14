"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import Link from "@/components/motion/motion-link";
import { withLocale, type Locale } from "@/lib/i18n";
import type { ProductImageOutcome } from "@/lib/catalog/product-image-health";
import { ConfirmationDialog, Dialog, IconAction } from "../ui";
import styles from "./catalog-image-alerts.module.css";

type Finding = {
  product_id: string;
  name_he: string | null;
  name_en: string | null;
  gallery_position: number | null;
  source_key: string;
  host: string | null;
  outcome: Exclude<ProductImageOutcome, "ok">;
  http_status: number | null;
};

type Report = {
  issue_count: number;
  total_sources: number;
  unchecked_sources: number;
  last_checked_at: string | null;
  checked: number;
  issues: Finding[];
};

const reasons: Record<Finding["outcome"], Record<Locale, string>> = {
  missing: {
    en: "The image could not be found. Replace it in Media.",
    he: "התמונה לא נמצאה. יש להחליף אותה באזור המדיה.",
  },
  access_denied: {
    en: "The image host refused access. Upload an approved replacement.",
    he: "שרת התמונות סירב לבקשה. יש להעלות תמונה חלופית מאושרת.",
  },
  invalid_image: {
    en: "This URL returned a page or invalid image. Replace it with an image file.",
    he: "הקישור החזיר דף או קובץ תמונה לא תקין. יש להחליף אותו בקובץ תמונה.",
  },
  source_not_allowed: {
    en: "This source is outside the approved catalog image list. Upload an approved replacement.",
    he: "מקור התמונה אינו ברשימת המקורות המאושרים. יש להעלות תמונה חלופית מאושרת.",
  },
  upstream_error: {
    en: "The image server returned an error. Recheck before replacing the image.",
    he: "שרת התמונות החזיר שגיאה. כדאי לבדוק שוב לפני החלפת התמונה.",
  },
  unreachable: {
    en: "The image host could not be reached. Recheck before replacing the image.",
    he: "לא ניתן היה להגיע לשרת התמונות. כדאי לבדוק שוב לפני החלפת התמונה.",
  },
};

const pageSize = 20;

export function CatalogImageAlerts({ locale }: { locale: Locale }) {
  const he = locale === "he";
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [failed, setFailed] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [page, setPage] = useState(0);
  const [legacyImage, setLegacyImage] = useState<Finding | null>(null);
  const [repairError, setRepairError] = useState(false);
  const [removing, setRemoving] = useState(false);
  const removalInFlight = useRef(false);
  const offset = useRef(0);
  const active = useRef<AbortController | null>(null);
  const blockedUntil = useRef(0);
  const title = he ? "התראות תמונות" : "Image alerts";
  const count = report?.issue_count ?? 0;
  const label = count ? `${title} (${count})` : title;

  const load = useCallback(
    async ({
      scan = false,
      recheck = false,
      nextOffset = offset.current,
    } = {}) => {
      if (
        active.current ||
        removalInFlight.current ||
        Date.now() < blockedUntil.current
      )
        return null;
      const controller = new AbortController();
      active.current = controller;
      if (scan) setScanning(true);
      try {
        const response = await fetch(
          `/api/management/catalog-image-health?offset=${nextOffset}${recheck ? "&recheck=1" : ""}`,
          {
            method: scan ? "POST" : "GET",
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (response.status === 429) blockedUntil.current = Date.now() + 60_000;
        if (!response.ok) throw new Error("image_health_unavailable");
        let data: Report = await response.json();
        if (controller.signal.aborted) return null;
        let displayedOffset = nextOffset;
        if (nextOffset > 0 && nextOffset >= data.issue_count) {
          const firstPage = await fetch(
            "/api/management/catalog-image-health",
            {
              cache: "no-store",
              signal: controller.signal,
            },
          );
          if (!firstPage.ok) throw new Error("image_health_unavailable");
          data = await firstPage.json();
          displayedOffset = 0;
        }
        if (controller.signal.aborted) return null;
        offset.current = displayedOffset;
        setPage(displayedOffset / pageSize);
        setReport(data);
        setFailed(false);
        return data;
      } catch {
        if (!controller.signal.aborted) setFailed(true);
        return null;
      } finally {
        if (active.current === controller) active.current = null;
        if (!controller.signal.aborted && scan) setScanning(false);
      }
    },
    [],
  );

  useEffect(() => {
    let live = true;
    let timer: number;
    async function run() {
      if (!live) return;
      const data =
        document.visibilityState === "visible"
          ? await load({ scan: true })
          : null;
      if (live)
        timer = window.setTimeout(
          run,
          data?.unchecked_sources || data?.checked === 12 ? 10_000 : 120_000,
        );
    }
    if (document.visibilityState === "visible") {
      timer = window.setTimeout(async () => {
        await load();
        if (live) timer = window.setTimeout(run, 2_000);
      }, 0);
    }
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(timer);
      timer = window.setTimeout(run, 1_000);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      active.current?.abort();
      active.current = null;
    };
  }, [load]);

  const close = useCallback(() => setOpen(false), []);

  async function removeLegacyImage() {
    if (!legacyImage || removalInFlight.current) return;
    removalInFlight.current = true;
    setRemoving(true);
    setRepairError(false);
    active.current?.abort();
    active.current = null;
    setScanning(false);
    try {
      const query = new URLSearchParams({
        product_id: legacyImage.product_id,
        source_key: legacyImage.source_key,
      });
      const response = await fetch(
        `/api/management/catalog-image-health?${query}`,
        { method: "DELETE" },
      );
      if (response.status === 429) blockedUntil.current = Date.now() + 60_000;
      if (!response.ok) setRepairError(true);
    } catch {
      setRepairError(true);
    } finally {
      removalInFlight.current = false;
      setRemoving(false);
      setLegacyImage(null);
      void load();
    }
  }

  return (
    <>
      <IconAction
        className={styles.trigger}
        label={label}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setOpen(true);
          void load();
        }}
      >
        <Bell size={19} aria-hidden="true" />
        {count > 0 || failed ? (
          <span aria-hidden="true" className={styles.badge}>
            {count ? (count > 99 ? "99+" : count) : "!"}
          </span>
        ) : null}
      </IconAction>
      <Dialog
        open={open}
        onClose={close}
        title={title}
        closeLabel={he ? "סגירה" : "Close"}
      >
        <div className={styles.panel}>
          {repairError ? (
            <p role="alert">
              {he
                ? "לא ניתן לאמת שהקישור הוסר. בדקו את המצב לפני ניסיון נוסף."
                : "The legacy link removal could not be confirmed. Review its current status before retrying."}
            </p>
          ) : null}
          {failed ? (
            <p role="alert">
              {he
                ? "לא ניתן לעדכן את בדיקות התמונות כרגע."
                : "Image checks could not be refreshed."}
            </p>
          ) : null}
          <div className={styles.summary}>
            <p role="status">
              {scanning
                ? he
                  ? "בודק תמונות…"
                  : "Checking images…"
                : report
                  ? he
                    ? `נבדקו ${report.total_sources - report.unchecked_sources} מתוך ${report.total_sources} מקורות תמונה`
                    : `Checked ${report.total_sources - report.unchecked_sources} of ${report.total_sources} image sources`
                  : !failed
                    ? he
                      ? "טוען את מצב התמונות…"
                      : "Loading image status…"
                    : null}
            </p>
            <button
              className="miro-button miro-button-secondary"
              type="button"
              disabled={scanning}
              onClick={() =>
                void load({ scan: true, recheck: true, nextOffset: 0 })
              }
            >
              {he ? "בדיקה עכשיו" : "Check now"}
            </button>
          </div>
          {report?.last_checked_at ? (
            <p className={styles.muted}>
              {he ? "בדיקה אחרונה" : "Last check"}{" "}
              <bdi>
                {new Intl.DateTimeFormat(he ? "he-IL" : "en-IL", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "Asia/Jerusalem",
                }).format(new Date(report.last_checked_at))}
              </bdi>
            </p>
          ) : null}
          {report && count === 0 && report.unchecked_sources === 0 ? (
            <p>
              {he
                ? "לא נמצאו בעיות בתמונות שנבדקו."
                : "The checked images have no reported issues."}
            </p>
          ) : null}
          {report?.issues.length ? (
            <ul className={styles.findings}>
              {report.issues.map((item) => (
                <li key={`${item.product_id}:${item.source_key}`}>
                  <Link
                    href={`${withLocale(locale, `admin/products/${item.product_id}`)}?section=media`}
                    prefetch={false}
                    onClick={close}
                  >
                    <bdi>
                      {(he
                        ? item.name_he || item.name_en
                        : item.name_en || item.name_he) ??
                        (he ? "מוצר" : "Product")}
                    </bdi>
                  </Link>
                  <p>{reasons[item.outcome][locale]}</p>
                  <p className={styles.muted}>
                    {item.gallery_position === null
                      ? he
                        ? "תמונה ישנה"
                        : "Legacy image"
                      : he
                        ? `תמונה ${item.gallery_position} בגלריה`
                        : `Gallery image ${item.gallery_position}`}
                    {item.host ? (
                      <>
                        {" "}
                        · <bdi dir="ltr">{item.host}</bdi>
                      </>
                    ) : null}
                    {item.http_status ? (
                      <>
                        {" "}
                        · <bdi dir="ltr">HTTP {item.http_status}</bdi>
                      </>
                    ) : null}
                  </p>
                  {item.gallery_position === null ? (
                    <button
                      className="miro-button miro-button-secondary"
                      type="button"
                      onClick={() => setLegacyImage(item)}
                    >
                      {he ? "הסרת קישור ישן" : "Remove legacy link"}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {count > pageSize ? (
            <div className={styles.summary}>
              <button
                type="button"
                className="miro-button miro-button-secondary"
                disabled={page === 0}
                onClick={() => void load({ nextOffset: (page - 1) * pageSize })}
              >
                {he ? "הקודם" : "Previous"}
              </button>
              <bdi>
                {page + 1} / {Math.ceil(count / pageSize)}
              </bdi>
              <button
                type="button"
                className="miro-button miro-button-secondary"
                disabled={(page + 1) * pageSize >= count}
                onClick={() => void load({ nextOffset: (page + 1) * pageSize })}
              >
                {he ? "הבא" : "Next"}
              </button>
            </div>
          ) : null}
        </div>
      </Dialog>
      <ConfirmationDialog
        open={legacyImage !== null}
        onConfirm={() => void removeLegacyImage()}
        onCancel={() => setLegacyImage(null)}
        title={
          he ? "להסיר את הקישור לתמונה הישנה?" : "Remove the legacy image link?"
        }
        description={
          he
            ? "אפשר להעלות תמונה חלופית דרך לשונית המדיה של המוצר."
            : "You can upload a replacement in the product’s Media tab."
        }
        confirmLabel={he ? "הסרת קישור" : "Remove link"}
        cancelLabel={he ? "ביטול" : "Cancel"}
        closeLabel={he ? "סגירה" : "Close"}
        tone="danger"
        busy={removing}
      />
    </>
  );
}
