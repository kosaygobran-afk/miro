"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "@/components/motion/motion-link";
import {
  type WebsitePaymentSelection,
  type WebsitePaymentSettings,
  type WebsiteTestMethod,
} from "@/lib/commerce/website-payment-settings";
import { withLocale, type Locale } from "@/lib/i18n";
import {
  ChartNoAxesCombined,
  CreditCard,
  FileText,
  ListChecks,
} from "lucide-react";
import ui from "./integrations.module.css";
import { Notice, StatusBadge, useConfirmDialog } from "../ui";
import {
  RefreshAction,
  SectionCard,
  useCommerceAccess,
} from "./commerce-common";
import styles from "./website-payment-workspace.module.css";

const endpoint = "/api/management/commerce/payment-settings";
const labels = {
  credit_card: { en: "Credit card", he: "כרטיס אשראי" },
  bit: { en: "bit", he: "bit" },
  apple_pay: { en: "Apple Pay", he: "Apple Pay" },
  google_pay: { en: "Google Pay", he: "Google Pay" },
} as const;
const methods = ["credit_card", "bit", "apple_pay", "google_pay"] as const;
const marks = {
  credit_card: "credit-card",
  bit: "bit",
  apple_pay: "apple-pay",
  google_pay: "google-pay",
} as const;
const blockers = {
  settings_unavailable: {
    en: "Database operations · Check that the payment settings migration is applied, then refresh.",
    he: "תפעול מסד הנתונים · יש לוודא שעדכון מסד הנתונים הוחל ולרענן.",
  },
  runtime_unavailable: {
    en: "Engineering · Configure the isolated payment test environment.",
    he: "צוות הפיתוח · יש להגדיר את סביבת הבדיקה המבודדת לתשלומים.",
  },
  merchant_verification_required: {
    en: "Business owner and provider · Verify the merchant and website payment methods in the provider sandbox.",
    he: "בעל העסק וספק התשלומים · יש לאמת את המסוף ואת אמצעי התשלום לאתר בסביבת הבדיקה של הספק.",
  },
  server_checkout_disabled: {
    en: "Engineering · Enable website checkout on the isolated test server.",
    he: "צוות הפיתוח · יש להפעיל את התשלום באתר בשרת הבדיקה המבודד.",
  },
  method_unavailable: {
    en: "Engineering · Check which payment methods the test environment supports.",
    he: "צוות הפיתוח · יש לבדוק אילו אמצעי תשלום זמינים בסביבת הבדיקה.",
  },
  publication_paused: {
    en: "CEO · Review and publish the methods for test checkout.",
    he: "מנכ״ל · יש לבדוק ולפרסם את אמצעי התשלום לסביבת הבדיקה.",
  },
} satisfies Record<
  NonNullable<WebsitePaymentSettings["blocker"]>,
  Record<Locale, string>
>;

type Draft = WebsitePaymentSelection & { expected_revision: number };

function selectionMatches(
  first: WebsitePaymentSelection,
  second: WebsitePaymentSelection,
) {
  return (
    first.paused === second.paused &&
    first.max_card_installments === second.max_card_installments &&
    first.requested_methods.length === second.requested_methods.length &&
    first.requested_methods.every((method) =>
      second.requested_methods.includes(method),
    )
  );
}

async function readSettings(
  signal?: AbortSignal,
): Promise<WebsitePaymentSettings> {
  const response = await fetch(endpoint, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Payment settings unavailable");
  return response.json();
}

export function WebsitePaymentWorkspace({
  locale,
  queueAvailable,
}: {
  locale: Locale;
  queueAvailable: boolean;
}) {
  const access = useCommerceAccess();
  const canEdit = access.allowed("manageIntegrations");
  const t = (en: string, he: string) => (locale === "he" ? he : en);
  const [settings, setSettings] = useState<WebsitePaymentSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pendingReview, setPendingReview] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<
    "saved" | "conflict" | "uncertain" | "rejected" | null
  >(null);
  const locked = useRef(false);

  const { confirm, dialogNode } = useConfirmDialog();

  useEffect(() => {
    const controller = new AbortController();
    void readSettings(controller.signal).then(
      (next) => {
        if (!controller.signal.aborted) {
          setSettings(next);
          setLoading(false);
        }
      },
      () => {
        if (!controller.signal.aborted) {
          setLoadFailed(true);
          setLoading(false);
        }
      },
    );
    return () => controller.abort();
  }, []);

  const current = loadFailed ? null : (settings?.publication ?? null);
  const blocked = settings?.blocker;
  const editable = blocked === null || blocked === "publication_paused";
  const stale =
    draft && current && draft.expected_revision !== current.revision;
  const busy = saving || loading;
  const inDraft = t("In draft", "נכלל בטיוטה");
  const excluded = t("Excluded", "מחוץ לטיוטה");
  const published = settings?.effective_methods ?? [];

  async function refresh() {
    if (locked.current || loading) return;
    locked.current = true;
    setLoading(true);
    try {
      const next = await readSettings();
      setSettings(next);
      setLoadFailed(false);
      if (pendingReview && next.publication) {
        setPendingReview(null);
        if (
          next.publication.revision > pendingReview.expected_revision &&
          selectionMatches(next.publication, pendingReview)
        ) {
          setDraft(null);
          setNotice("saved");
        } else {
          setNotice("conflict");
        }
      }
    } catch {
      setLoadFailed(true);
    } finally {
      locked.current = false;
      setLoading(false);
    }
  }

  function setMethod(method: WebsiteTestMethod, checked: boolean) {
    if (!draft) return;
    const nextMethods = checked
      ? [...draft.requested_methods, method]
      : draft.requested_methods.filter((value) => value !== method);
    setDraft({
      ...draft,
      requested_methods: nextMethods,
      max_card_installments: nextMethods.includes("credit_card")
        ? draft.max_card_installments
        : 1,
    });
  }

  function describe(selection: WebsitePaymentSelection) {
    return (
      <>
        {selection.paused
          ? t("Paused", "מושהה")
          : t("Test checkout", "תשלום לבדיקה")}
        {selection.requested_methods.map((method) => (
          <span key={method}>
            {" "}
            · <bdi>{labels[method][locale]}</bdi>
          </span>
        ))}
        {selection.requested_methods.includes("credit_card") ? (
          <span>
            {" "}
            · {t("Card installments up to", "מספר תשלומים מרבי בכרטיס")}{" "}
            <bdi>{selection.max_card_installments}</bdi>
          </span>
        ) : null}
      </>
    );
  }

  async function review(selection: Draft) {
    if (!current || !canEdit || locked.current || busy || pendingReview) return;
    locked.current = true;
    setSaving(true);
    try {
      const approved = await confirm({
        title: selection.paused
          ? t("Pause new test payments?", "להשהות תשלומי בדיקה חדשים?")
          : t("Publish test checkout?", "לפרסם תשלום לבדיקה?"),
        description: (
          <>
            <span>
              {t("Current", "כעת")} · {describe(current)}
            </span>
            <br />
            <span>
              {t("After publishing", "לאחר הפרסום")} · {describe(selection)}
            </span>
            <br />
            <span>
              {t(
                "Payments already started can still be confirmed.",
                "עדיין ניתן לאשר תשלומים שכבר החלו.",
              )}
            </span>
          </>
        ),
        confirmLabel: selection.paused
          ? t("Pause checkout", "השהיית התשלום")
          : t("Publish settings", "פרסום ההגדרות"),
        cancelLabel: t("Cancel", "ביטול"),
        closeLabel: t("Close", "סגירה"),
      });
      if (!approved) return;
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(selection),
      });
      if (response.status === 409) {
        setNotice("conflict");
        setPendingReview(selection);
        return;
      }
      if (!response.ok) {
        if (response.status >= 500) throw new Error("Publication unconfirmed");
        setNotice("rejected");
        return;
      }
      const next = (await response.json()) as WebsitePaymentSettings;
      if (
        !next.publication ||
        next.publication.revision !== selection.expected_revision + 1 ||
        !selectionMatches(next.publication, selection)
      )
        throw new Error("Publication unconfirmed");
      setSettings(next);
      setDraft(null);
      setNotice("saved");
    } catch {
      setPendingReview(selection);
      setNotice("uncertain");
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }

  const notes = {
    saved: t("Payment settings published.", "הגדרות התשלום פורסמו."),
    conflict: t(
      "Refresh the published settings, then compare your changes before publishing again.",
      "יש לרענן את ההגדרות שפורסמו ולהשוות את השינויים לפני פרסום נוסף.",
    ),
    uncertain: t(
      "The publication result is unknown. Refresh to verify the saved settings before trying again.",
      "תוצאת הפרסום אינה ידועה. יש לרענן ולאמת את ההגדרות שנשמרו לפני ניסיון נוסף.",
    ),
    rejected: t(
      "The payment settings were rejected. Check your access and try refreshing.",
      "הגדרות התשלום נדחו. יש לבדוק את ההרשאה ולרענן.",
    ),
  };

  return (
    <SectionCard
      title={
        <span id="payments" tabIndex={-1} className={ui.heading}>
          <CreditCard aria-hidden size={22} />
          {t("Online payments", "תשלומים מקוונים")}
        </span>
      }
      actions={
        <RefreshAction
          locale={locale}
          describedBy="payments"
          loading={busy}
          onRefresh={() => void refresh()}
        />
      }
    >
      <div
        aria-busy={loading}
        className={styles.workspace}
        data-website-payment-settings
      >
        {loadFailed ? (
          <Notice tone="warning">
            {t(
              "Payment diagnostics are unavailable.",
              "נתוני התשלומים אינם זמינים.",
            )}
          </Notice>
        ) : null}
        {notice ? (
          <Notice
            tone={notice === "saved" ? "success" : "warning"}
            onDismiss={() => setNotice(null)}
            dismissLabel={t("Dismiss", "סגירה")}
          >
            {notes[notice]}
          </Notice>
        ) : null}
        <div className={styles.summary}>
          <StatusBadge
            tone={
              loading
                ? "neutral"
                : !settings || loadFailed
                  ? "warning"
                  : published.length
                    ? "info"
                    : "neutral"
            }
          >
            {loading
              ? t("Checking…", "בבדיקה…")
              : !settings || loadFailed
                ? t("Storefront status unknown", "מצב החנות אינו ידוע")
                : published.length
                  ? t("Test checkout", "תשלום לבדיקה")
                  : t("Requests only", "בקשות הזמנה בלבד")}
          </StatusBadge>
          {settings && !loadFailed ? (
            <>
              <span>
                {settings.provider ? (
                  <bdi>{settings.provider}</bdi>
                ) : (
                  t("Provider unavailable", "ספק התשלומים אינו זמין")
                )}
                {settings.environment ? (
                  <> · {t("Sandbox", "סביבת בדיקה")}</>
                ) : null}
              </span>
              <span>
                {t("Last checked", "בדיקה אחרונה")} ·{" "}
                <bdi>
                  {new Intl.DateTimeFormat(
                    locale === "he" ? "he-IL" : "en-IL",
                    {
                      dateStyle: "short",
                      timeStyle: "short",
                      timeZone: "Asia/Jerusalem",
                    },
                  ).format(new Date(settings.checked_at))}
                </bdi>{" "}
                · {t("Israel time", "שעון ישראל")}
              </span>
            </>
          ) : null}
        </div>
        {settings && !loadFailed ? (
          <div className={styles.columns}>
            <fieldset
              className={styles.methods}
              disabled={busy || Boolean(pendingReview) || Boolean(stale)}
            >
              <legend>
                {t("Website payment methods", "אמצעי תשלום באתר")}
              </legend>
              {methods.map((method) => {
                const implemented =
                  method === "credit_card" || method === "bit";
                const effective = implemented && published.includes(method);
                const requested =
                  implemented && current?.requested_methods.includes(method);
                const available =
                  implemented && settings.available_methods.includes(method);
                return (
                  <div key={method} className={styles.method}>
                    <Image
                      alt=""
                      className={
                        method === "google_pay"
                          ? styles.googleMark
                          : styles.mark
                      }
                      src={`/images/payment-methods/${marks[method]}.svg`}
                      width={method === "google_pay" ? 98 : 68}
                      height={method === "google_pay" ? 66 : 36}
                      unoptimized
                    />
                    <div>
                      <strong>
                        <bdi>{labels[method][locale]}</bdi>
                      </strong>
                      <p>
                        {!implemented
                          ? t(
                              "Unavailable · Integration and verification required",
                              "לא זמין · נדרשים חיבור ואימות מול הספק",
                            )
                          : effective
                            ? t("Website test checkout", "תשלום לבדיקה באתר")
                            : requested
                              ? t(
                                  "Requested · unavailable",
                                  "התבקש · אינו זמין",
                                )
                              : t("Website · off", "אתר · כבוי")}
                      </p>
                      {method === "credit_card" &&
                      settings.card_installments.length > 0 ? (
                        <p>
                          {t("Installment counts", "אפשרויות תשלומים")} ·{" "}
                          <bdi>{settings.card_installments.join(", ")}</bdi>
                        </p>
                      ) : null}
                    </div>
                    {draft && available ? (
                      <label className={styles.toggle}>
                        <input
                          type="checkbox"
                          aria-label={labels[method][locale]}
                          checked={draft.requested_methods.includes(method)}
                          onChange={(event) =>
                            setMethod(method, event.target.checked)
                          }
                        />
                        {draft.requested_methods.includes(method)
                          ? inDraft
                          : excluded}
                      </label>
                    ) : null}
                  </div>
                );
              })}
              {draft?.requested_methods.includes("credit_card") && editable ? (
                <label className={styles.limit}>
                  {t("Maximum card installments", "מספר תשלומים מרבי בכרטיס")}
                  <select
                    value={draft.max_card_installments}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        max_card_installments: Number(event.target.value),
                      })
                    }
                  >
                    {Array.from(
                      { length: settings.max_available_card_installments },
                      (_, index) => index + 1,
                    ).map((count) => (
                      <option key={count} value={count}>
                        {count}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </fieldset>
            <div className={styles.actions}>
              <h3 className={ui.groupTitle}>
                {t("Test checkout settings", "הגדרות תשלום לבדיקה")}
              </h3>
              <p>
                {blocked
                  ? (blockers[blocked]?.[locale] ??
                    t(
                      "Refresh to check availability.",
                      "יש לרענן לבדיקת הזמינות.",
                    ))
                  : t(
                      "The published methods are available on the isolated test storefront.",
                      "אמצעי התשלום שפורסמו זמינים בחנות הבדיקה המבודדת.",
                    )}
              </p>
              {current?.updated_at ? (
                <p>
                  {t("Published revision", "גרסה שפורסמה")} ·{" "}
                  <bdi>{current.revision}</bdi>
                </p>
              ) : null}
              {canEdit && current ? (
                <>
                  {stale ? (
                    <p role="status">
                      {t(
                        "The publication changed while you were editing.",
                        "הפרסום השתנה במהלך העריכה.",
                      )}
                    </p>
                  ) : null}
                  {draft ? (
                    <>
                      {stale ? (
                        <button
                          type="button"
                          className="mgmt-button mgmt-button--secondary"
                          disabled={busy || Boolean(pendingReview)}
                          onClick={() =>
                            setDraft({
                              ...draft,
                              expected_revision: current.revision,
                            })
                          }
                        >
                          {t(
                            "Compare with latest revision",
                            "השוואה לגרסה העדכנית",
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="mgmt-button mgmt-button--primary"
                          disabled={
                            !editable ||
                            busy ||
                            Boolean(pendingReview) ||
                            draft.requested_methods.length === 0
                          }
                          onClick={() => void review(draft)}
                        >
                          {t("Review changes", "בדיקת השינויים")}
                        </button>
                      )}
                      <button
                        type="button"
                        className="mgmt-button mgmt-button--secondary"
                        disabled={busy}
                        onClick={() => setDraft(null)}
                      >
                        {t("Discard draft", "ביטול הטיוטה")}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="mgmt-button mgmt-button--primary"
                      disabled={!editable || busy || Boolean(pendingReview)}
                      onClick={() =>
                        setDraft({
                          expected_revision: current.revision,
                          paused: false,
                          requested_methods: [...current.requested_methods],
                          max_card_installments: current.max_card_installments,
                        })
                      }
                    >
                      {t("Edit test methods", "עריכת אמצעי תשלום לבדיקה")}
                    </button>
                  )}
                  {!current.paused ? (
                    <button
                      type="button"
                      className="mgmt-button mgmt-button--secondary"
                      disabled={busy || Boolean(pendingReview)}
                      onClick={() =>
                        void review({
                          expected_revision: current.revision,
                          paused: true,
                          requested_methods: current.requested_methods,
                          max_card_installments: current.max_card_installments,
                        })
                      }
                    >
                      {t("Pause new payments", "השהיית תשלומים חדשים")}
                    </button>
                  ) : null}
                </>
              ) : null}
            </div>
          </div>
        ) : null}
        <div className={styles.links}>
          <a href="#payment-diagnostics">
            <ListChecks size={17} aria-hidden />
            {queueAvailable
              ? t("Queue diagnostics", "נתוני תור העיבוד")
              : t(
                  "Queue status unknown · View diagnostics",
                  "מצב התור אינו ידוע · צפייה בנתונים",
                )}
          </a>
          <Link href={withLocale(locale, "admin/commerce-reports")}>
            <ChartNoAxesCombined size={17} aria-hidden />
            {t("Commerce reports", "דוחות מסחר")}
          </Link>
          <Link href={withLocale(locale, "admin/documents")}>
            <FileText size={17} aria-hidden />
            {t("Documents and previews", "מסמכים ותצוגות מקדימות")}
          </Link>
        </div>
      </div>
      {dialogNode}
    </SectionCard>
  );
}
