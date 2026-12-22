"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  CalendarRange,
  Download,
  FilePlus2,
  Files,
  Table2,
  ArrowDown,
  CreditCard,
  ListChecks,
  Server,
} from "lucide-react";
import { BusinessIdentity } from "./business-identity";
import ui from "./integrations.module.css";
import { FormField, PageHeader, useConfirmDialog } from "../ui";
import {
  DocumentPreviewTester,
  StoredDraftPreviewLinks,
  DocumentSnapshotDetails,
  DocumentCreatedAt,
} from "./document-previews";
import { parseMoneyInput } from "@/lib/commerce/money";
import {
  ActionButton,
  CommerceNav,
  CommercePage,
  type CommerceNotice,
  CommerceRow,
  RecordTable,
  RefreshAction,
  SectionCard,
  SectionFeedback,
  SectionState,
  StatusText,
  operationKey,
  useCommerceAccess,
  useCommerceSection,
} from "./commerce-common";
import styles from "./commerce.module.css";
import { WebsitePaymentWorkspace } from "./website-payment-workspace";
import { AnimatedMetricValue } from "@/components/motion/animated-number";

type Locale = "he" | "en";
const text = (row: CommerceRow | null | undefined, key: string) => {
  const value = row?.[key];
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "—";
};
const currencyAmount = (agorot: unknown, currency: unknown, locale: Locale) => {
  if (typeof agorot !== "number" || !Number.isSafeInteger(agorot)) return "—";
  try {
    return new Intl.NumberFormat(locale === "he" ? "he-IL" : "en-IL", {
      style: "currency",
      currency: typeof currency === "string" ? currency : "ILS",
    }).format(agorot / 100);
  } catch {
    return `₪ ${(agorot / 100).toFixed(2)}`;
  }
};
const reportLabel = (key: string, locale: Locale) => {
  const labels: Record<string, { he: string; en: string }> = {
    from: { he: "מתאריך", en: "Period from" },
    to: { he: "עד תאריך", en: "Period to" },
    period_from: { he: "מתאריך", en: "Period from" },
    period_to: { he: "עד תאריך", en: "Period to" },
    timezone: { he: "אזור זמן", en: "Timezone" },
    date_basis: { he: "בסיס תאריך", en: "Date basis" },
    orders_count: { he: "מספר הזמנות", en: "Orders count" },
    orders_total_agorot: {
      he: "סך הזמנות ברוטו (₪)",
      en: "Orders gross total (ILS)",
    },
    expenses_count: { he: "מספר הוצאות", en: "Expenses count" },
    expenses_gross_agorot: {
      he: "סך הוצאות ברוטו (₪)",
      en: "Expenses gross total (ILS)",
    },
    provider_captured_agorot: {
      he: "גבייה מאומתת דרך ספק (₪)",
      en: "Provider captured (ILS)",
    },
    sandbox_captured_agorot: {
      he: "גבייה בסביבת בדיקה — לא כסף אמיתי (₪)",
      en: "Sandbox captured — test funds, not real money (ILS)",
    },
    manual_recorded_agorot: {
      he: "תשלומים חיצוניים שנרשמו (₪)",
      en: "Manual recorded tenders (ILS)",
    },
    refunds_succeeded_agorot: {
      he: "החזרים שאומתו (₪)",
      en: "Verified refunds (ILS)",
    },
    settlement_gross_agorot: {
      he: "ברוטו בסליקה (₪)",
      en: "Settlement gross (ILS)",
    },
    settlement_fee_agorot: {
      he: "עמלות סליקה (₪)",
      en: "Settlement fees (ILS)",
    },
    settlement_net_agorot: { he: "נטו בסליקה (₪)", en: "Settlement net (ILS)" },
    exceptions_count: { he: "חריגים לבדיקה", en: "Exceptions to review" },
    outbox_pending_count: {
      he: "השפעות ממתינות",
      en: "Pending outbox effects",
    },
    scope: { he: "היקף נתונים", en: "Data scope" },
    operations_scope: { he: "היקף תפעולי", en: "Operations scope" },
    collection_date_basis: {
      he: "בסיס תאריך גבייה",
      en: "Collection date basis",
    },
    refund_date_basis: { he: "בסיס תאריך החזר", en: "Refund date basis" },
    settlement_date_basis: {
      he: "בסיס תאריך סליקה",
      en: "Settlement date basis",
    },
  };
  return labels[key]?.[locale] ?? key.replaceAll("_", " ");
};

const reportValue = (key: string, value: unknown, locale: Locale) => {
  const bases: Record<string, { he: string; en: string }> = {
    attempt_created_at: {
      he: "תאריך יצירת ניסיון התשלום",
      en: "Payment attempt creation date",
    },
    last_verified_update_at: {
      he: "מועד עדכון החזר מאומת אחרון",
      en: "Last verified refund update",
    },
    settled_at: { he: "תאריך הסליקה", en: "Settlement date" },
  };
  if (typeof value === "string" && bases[value]) return bases[value][locale];
  if (key === "operations_scope") {
    return locale === "he"
      ? "גבייה מאומתת בסביבת production; sandbox ותשלומים ידניים מוצגים בנפרד. תאריכי הגבייה, ההחזרים והסליקה משתמשים בבסיסים המוצגים. מונה המשימות הממתינות הוא מצב נוכחי. לא כולל chargebacks, דיווחים לרשויות או תנועות בנק שלא נרשמו."
      : "Production-verified collections; sandbox and manually recorded payments are reported separately. Collection, refund and settlement dates use the bases shown. Pending jobs are a current backlog count. Excludes chargebacks, regulatory filings and unrecorded bank movements.";
  }
  return String(value ?? "—");
};
function ReportSummary({
  summary,
  locale,
}: {
  summary?: CommerceRow;
  locale: Locale;
}) {
  const he = locale === "he";
  if (!summary || !Object.keys(summary).length)
    return (
      <p role="status">
        {he ? "לא התקבל סיכום לדוח." : "No report summary available."}
      </p>
    );
  const groups = [
    {
      title: he ? "תקופת הדוח" : "Reporting period",
      keys: ["period_from", "from", "period_to", "to", "timezone"],
    },
    {
      title: he ? "הזמנות והוצאות" : "Orders and expenses",
      keys: [
        "orders_count",
        "orders_total_agorot",
        "expenses_count",
        "expenses_gross_agorot",
      ],
    },
    {
      title: he ? "גבייה והחזרים" : "Collections and refunds",
      keys: [
        "provider_captured_agorot",
        "manual_recorded_agorot",
        "refunds_succeeded_agorot",
        "sandbox_captured_agorot",
      ],
    },
    {
      title: he ? "סליקה" : "Settlements",
      keys: [
        "settlement_gross_agorot",
        "settlement_fee_agorot",
        "settlement_net_agorot",
      ],
    },
    {
      title: he ? "לבדיקה" : "Needs review",
      keys: ["exceptions_count", "outbox_pending_count"],
    },
  ];
  const grouped = new Set(groups.flatMap((group) => group.keys));
  groups.push({
    title: he ? "היקף הדוח ובסיס התאריכים" : "Scope and date basis",
    keys: Object.keys(summary).filter((key) => !grouped.has(key)),
  });
  return (
    <div className={styles.reportSummary}>
      {groups.map(({ title, keys }, index) => {
        const present = keys.filter((key) => Object.hasOwn(summary, key));
        if (!present.length) return null;
        return (
          <section
            key={title}
            className={styles.reportGroup}
            data-wide={index === 0 || index === groups.length - 1 || undefined}
          >
            <h3>{title}</h3>
            <dl className={styles.metricRow}>
              {present.map((key) => {
                const value = summary[key];
                const numeric =
                  key.endsWith("_agorot") || key.endsWith("_count");
                const display = key.endsWith("_agorot")
                  ? currencyAmount(value, "ILS", locale)
                  : reportValue(key, value, locale);
                return (
                  <div
                    key={key}
                    className={styles.metric}
                    data-wide={key.endsWith("scope") || undefined}
                  >
                    <dt className={styles.metricLabel}>
                      {reportLabel(key, locale)}
                    </dt>
                    <dd
                      className={
                        numeric ? styles.metricValue : styles.reportText
                      }
                    >
                      <bdi>
                        {numeric && typeof value === "number" ? (
                          <AnimatedMetricValue value={display} />
                        ) : (
                          display
                        )}
                      </bdi>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        );
      })}
    </div>
  );
}

const paymentMethodLabel = (value: string, locale: Locale) => {
  const labels: Record<string, { he: string; en: string }> = {
    cash: { he: "מזומן", en: "Cash" },
    credit_card: { he: "כרטיס אשראי", en: "Credit card" },
    bit: { he: "Bit", en: "Bit" },
    bank_transfer: { he: "העברה בנקאית", en: "Bank transfer" },
    check: { he: "המחאה", en: "Check" },
    other: { he: "אחר", en: "Other" },
  };
  return labels[value]?.[locale] ?? value;
};
const collectionKindLabel = (value: string, locale: Locale) => {
  const labels: Record<string, { he: string; en: string }> = {
    provider_collected: { he: "נגבה דרך ספק", en: "Provider collected" },
    manual_recorded: {
      he: "תשלום חיצוני שנרשם",
      en: "External payment recorded",
    },
    manual: { he: "תשלום חיצוני שנרשם", en: "External payment recorded" },
  };
  return (
    labels[value]?.[locale] ??
    (value === "—" ? value : value.replaceAll("_", " "))
  );
};
const documentTypeLabel = (value: string, locale: Locale) => {
  const labels: Record<string, { he: string; en: string }> = {
    quote: { he: "הצעת מחיר", en: "Quote" },
    proforma: { he: "חשבון עסקה", en: "Pro forma" },
    receipt: { he: "קבלה", en: "Receipt" },
    invoice: { he: "חשבונית", en: "Invoice" },
    transaction_invoice: { he: "חשבונית עסקה", en: "Transaction invoice" },
    tax_invoice: { he: "חשבונית מס", en: "Tax invoice" },
    invoice_receipt: { he: "חשבונית מס קבלה", en: "Tax invoice receipt" },
    tax_invoice_receipt: { he: "חשבונית מס קבלה", en: "Tax invoice receipt" },
    credit_note: { he: "הודעת זיכוי", en: "Credit note" },
    correction: { he: "מסמך תיקון", en: "Correction" },
  };
  return labels[value]?.[locale] ?? value;
};

const readinessLabels: Record<string, { he: string; en: string }> = {
  provider: { he: "ספק תשלומים", en: "Payment provider" },
  environment: { he: "סביבה", en: "Environment" },
  verification: { he: "אימות", en: "Verification" },
  configured: { he: "מוגדר", en: "Configured" },
  public_checkout_enabled: {
    he: "תשלום מקוון ללקוחות",
    en: "Public online checkout",
  },
  production_approved: { he: "אישור ייצור", en: "Production approval" },
  fiscal_approved: { he: "אישור פיסקאלי", en: "Fiscal approval" },
  official_issuance_enabled: {
    he: "הנפקת מסמכים רשמית",
    en: "Official document issuance",
  },
  gateway_enabled: { he: "שער תשלומים פעיל", en: "Gateway enabled" },
  app_origin: { he: "כתובת האתר", en: "Application origin" },
  provider_configuration: {
    he: "הגדרת ספק",
    en: "Provider configuration",
  },
  blocked_payment_provider_not_configured: {
    he: "טרם הוגדר ספק תשלומים",
    en: "Payment provider setup required",
  },
  blocked_payment_configuration_invalid: {
    he: "נדרש תיקון בהגדרות ספק התשלומים",
    en: "Payment provider configuration needs review",
  },
  blocked_mock_provider_not_allowed: {
    he: "ספק הבדיקה דורש סביבה מבודדת",
    en: "Mock provider requires an isolated environment",
  },
  blocked_production_collection_not_approved: {
    he: "נדרש אישור לגבייה בייצור",
    en: "Production collection requires approval",
  },
  blocked_document_process_not_ready: {
    he: "נדרש אישור לתהליך הנפקת המסמכים",
    en: "Document issuance process requires approval",
  },
  fiscal_issuance_approved: {
    he: "אישור הנפקה פיסקאלית",
    en: "Fiscal issuance approval",
  },
  hostedCard: { he: "כרטיס אשראי מתארח", en: "Hosted card" },
  bit: { he: "bit", en: "bit" },
  credit_card: { he: "כרטיס אשראי", en: "Credit card" },
  applePay: { he: "Apple Pay", en: "Apple Pay" },
  googlePay: { he: "Google Pay", en: "Google Pay" },
  apple_pay: { he: "Apple Pay", en: "Apple Pay" },
  google_pay: { he: "Google Pay", en: "Google Pay" },
  installments: { he: "תשלומים", en: "Installments" },
  authorizeCapture: { he: "אישור וחיוב", en: "Authorize & capture" },
  partialRefund: { he: "החזר חלקי", en: "Partial refund" },
  tokenizedRecurring: { he: "חיוב חוזר", en: "Tokenized recurring" },
  settlementLookup: { he: "קריאת סליקה", en: "Settlement lookup" },
  wallets: { he: "ארנקים דיגיטליים", en: "Digital wallets" },
  emvTerminal: { he: "מסוף EMV", en: "EMV terminal" },
  tapOnPhone: { he: "תשלום בטלפון", en: "Tap on phone" },
  masavDirectDebit: { he: "הוראת קבע מסב", en: "MASAV direct debit" },
  noObligo: { he: "ללא אובליגו", en: "No-obligo" },
  hostedSessionCancellation: {
    he: "ביטול סשן מתארח",
    en: "Hosted session cancellation",
  },
  currencies: { he: "מטבעות", en: "Currencies" },
  methods: { he: "אמצעי תשלום", en: "Payment methods" },
  queue: { he: "תור משימות", en: "Job queue" },
};

function readinessLabel(key: string, locale: Locale) {
  return (
    readinessLabels[key]?.[locale] ??
    (locale === "he" ? "פרט לא זמין" : "Detail unavailable")
  );
}

function localTimestamp(value: unknown, locale: Locale) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value)))
    return "—";
  return new Intl.DateTimeFormat(locale === "he" ? "he-IL" : "en-IL", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Jerusalem",
  }).format(new Date(value));
}

function ReadinessPanel({
  readiness,
  locale,
  canRequeue,
  onNotice,
  onRequeued,
}: {
  readiness: CommerceRow;
  locale: Locale;
  canRequeue: boolean;
  onNotice: (notice: CommerceNotice | null) => void;
  onRequeued: () => void;
}) {
  const he = locale === "he";
  const [requeueDraft, setRequeueDraft] = useState<{
    jobId: string;
    reason: string;
  } | null>(null);
  const [requeueing, setRequeueing] = useState(false);
  const failures = Array.isArray(readiness.failures)
    ? readiness.failures.filter(
        (item): item is CommerceRow =>
          typeof item === "object" && item !== null,
      )
    : [];
  const requeue = async (outboxId: string) => {
    if (!canRequeue || requeueing || requeueDraft?.jobId !== outboxId) return;
    const reason = requeueDraft.reason.trim();
    if (reason.length < 3) return;
    setRequeueing(true);
    onNotice(null);
    try {
      const response = await fetch("/api/management/commerce/outbox", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ outbox_id: outboxId, reason }),
      });
      if (response.status >= 500) throw new Error("unknown");
      if (!response.ok) {
        onNotice({
          tone: "danger",
          text: he ? "החזרה לתור נכשלה." : "The requeue request failed.",
        });
        return;
      }
      setRequeueDraft(null);
      onNotice({
        tone: "success",
        text: he ? "המשימה הוחזרה לתור." : "Job returned to the queue.",
      });
      onRequeued();
    } catch {
      setRequeueDraft(null);
      onNotice({
        tone: "warning",
        text: he
          ? "תוצאת הפעולה אינה ודאית. בדקו את התור לפני ניסיון נוסף."
          : "The outcome is uncertain. Check the queue before trying again.",
      });
      onRequeued();
    } finally {
      setRequeueing(false);
    }
  };
  const capabilities =
    readiness.capabilities && typeof readiness.capabilities === "object"
      ? (readiness.capabilities as CommerceRow)
      : null;
  const limits =
    readiness.limits && typeof readiness.limits === "object"
      ? (readiness.limits as CommerceRow)
      : null;
  const checks = Array.isArray(readiness.checks)
    ? readiness.checks.filter(
        (item): item is CommerceRow =>
          typeof item === "object" && item !== null,
      )
    : [];
  const queue =
    readiness.queue && typeof readiness.queue === "object"
      ? (readiness.queue as CommerceRow)
      : null;
  const capabilityRows = Object.entries(capabilities ?? {}).filter(
    ([, value]) => typeof value === "string",
  );
  if (capabilities?.wallets && typeof capabilities.wallets === "object") {
    capabilityRows.push(
      ...Object.entries(capabilities.wallets).filter(
        ([, value]) => typeof value === "string",
      ),
    );
  }
  if (capabilities?.noObligo && typeof capabilities.noObligo === "object") {
    capabilityRows.push([
      "noObligo",
      (capabilities.noObligo as CommerceRow).state,
    ]);
  }
  const fields = [
    "provider",
    "environment",
    "verification",
    "configured",
    "public_checkout_enabled",
    "production_approved",
    "fiscal_approved",
    "official_issuance_enabled",
  ] as const;
  return (
    <div className={styles.stack}>
      <dl className={ui.metrics}>
        {fields.map((key) => (
          <div key={key}>
            <dt className={styles.subtle}>{readinessLabel(key, locale)}</dt>
            <dd>
              {key === "provider" && readiness.provider === "payplus" ? (
                <bdi>PayPlus</bdi>
              ) : key === "provider" && readiness.provider === "mock" ? (
                <bdi>{he ? "ספק הבדיקה של מירו" : "MIRO test"}</bdi>
              ) : key === "environment" &&
                readiness.environment === "sandbox" ? (
                <span>{he ? "סביבת בדיקה" : "Sandbox"}</span>
              ) : key === "environment" &&
                readiness.environment === null &&
                readiness.configured === false ? (
                <span>{he ? "אין סביבה פעילה" : "No active environment"}</span>
              ) : typeof readiness[key] === "boolean" ? (
                <StatusText
                  value={readiness[key] ? "enabled" : "disabled"}
                  locale={locale}
                />
              ) : (
                <StatusText value={readiness[key]} locale={locale} />
              )}
            </dd>
          </div>
        ))}
      </dl>
      {checks.length > 0 && (
        <div>
          <h3 className={ui.groupTitle}>
            <ListChecks size={18} aria-hidden />
            {he ? "בדיקות תצורה" : "Configuration checks"}
          </h3>
          <ul className={ui.lines}>
            {checks.map((item) => (
              <li key={String(item.key)} className={ui.line}>
                <span>{readinessLabel(String(item.key), locale)}</span>
                <StatusText value={item.state} locale={locale} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {capabilityRows.length > 0 && (
        <details className={ui.details}>
          <summary>{he ? "יכולות הספק" : "Provider capabilities"}</summary>
          <dl className={ui.lines}>
            {capabilityRows.map(([key, value]) => (
              <div key={key} className={ui.line}>
                <dt>
                  <bdi>{readinessLabel(key, locale)}</bdi>
                </dt>
                <dd>
                  <StatusText value={value} locale={locale} />
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      {limits ? (
        <details className={ui.details}>
          <summary>{he ? "מגבלות ספק" : "Provider limits"}</summary>
          <dl className={ui.metrics}>
            <div>
              <dt className={styles.subtle}>
                {readinessLabel("currencies", locale)}
              </dt>
              <dd>
                {Array.isArray(limits.currencies)
                  ? limits.currencies.join(", ")
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className={styles.subtle}>
                {readinessLabel("methods", locale)}
              </dt>
              <dd>
                {Array.isArray(limits.methods)
                  ? limits.methods.map((method, index) => (
                      <span key={String(method)}>
                        {index ? ", " : ""}
                        <bdi>{readinessLabel(String(method), locale)}</bdi>
                      </span>
                    ))
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className={styles.subtle}>
                {readinessLabel("installments", locale)}
              </dt>
              <dd>
                {limits.installments && typeof limits.installments === "object"
                  ? `${String((limits.installments as CommerceRow).min ?? "—")}–${String((limits.installments as CommerceRow).max ?? "—")}`
                  : he
                    ? "לא זמין"
                    : "Unavailable"}
              </dd>
            </div>
            <div>
              <dt className={styles.subtle}>
                {readinessLabel("hostedSessionCancellation", locale)}
              </dt>
              <dd>
                <StatusText
                  value={limits.hostedSessionCancellation}
                  locale={locale}
                />
              </dd>
            </div>
          </dl>
        </details>
      ) : null}
      {queue ? (
        <div>
          <h3 className={ui.groupTitle}>
            <Server size={18} aria-hidden />
            {he ? "בריאות תור המשימות" : "Job queue health"}
          </h3>
          <dl className={ui.queue}>
            {[
              ["pending", he ? "ממתינות" : "Pending"],
              ["leased", he ? "בטיפול" : "Leased"],
              ["quarantined", he ? "מוסגרות" : "Quarantined"],
              [
                "oldest_pending_age_seconds",
                he ? "גיל הוותיקה (שניות)" : "Oldest pending (seconds)",
              ],
              [
                "next_available_at",
                he ? "הרצה הבאה (שעון ישראל)" : "Next available (Israel time)",
              ],
            ].map(([key, label]) => (
              <div key={key}>
                <dt className={styles.subtle}>{label}</dt>
                <dd>
                  <bdi>
                    {key === "next_available_at"
                      ? localTimestamp(queue[key], locale)
                      : String(queue[key] ?? "—")}
                  </bdi>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        <p className={styles.subtle}>
          {he
            ? "מצב תור המשימות אינו זמין."
            : "Job queue status is unavailable."}
        </p>
      )}
      {failures.length ? (
        <div>
          <h3 className="mb-2 text-sm font-bold">
            {he ? "משימות מוסגרות" : "Quarantined jobs"}
          </h3>
          <ul className="space-y-3">
            {failures.map((failure) => {
              const id = String(failure.id ?? "");
              const reason =
                requeueDraft?.jobId === id ? requeueDraft.reason : "";
              return (
                <li
                  key={id}
                  className="rounded-xl border border-[var(--border-subtle)] p-3 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs" dir="ltr">
                      {id.slice(0, 8)} · {String(failure.effect_type ?? "—")}
                    </span>
                    <span className={styles.subtle}>
                      {String(failure.attempts ?? "—")}/
                      {String(failure.max_attempts ?? "—")} ·{" "}
                      {String(failure.last_error_code ?? "—")}
                    </span>
                  </div>
                  {canRequeue ? (
                    <div className="mt-3 flex flex-wrap items-end gap-2">
                      <label className="flex-1 text-xs">
                        <span className={styles.subtle}>
                          {he ? "סיבת החזרה לתור" : "Requeue reason"}
                        </span>
                        <input
                          className={styles.fieldInput}
                          value={reason}
                          maxLength={500}
                          disabled={requeueing}
                          onChange={(event) =>
                            setRequeueDraft({
                              jobId: id,
                              reason: event.target.value,
                            })
                          }
                        />
                      </label>
                      <ActionButton
                        label={he ? "החזרה לתור" : "Requeue"}
                        kind="danger"
                        disabled={!id || requeueing || reason.trim().length < 3}
                        onClick={() => void requeue(id)}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <p className={styles.helpText}>
            {he
              ? "רק משימה מוסגרת אחת מוחזרת בכל פעם, עם סיבה ותיעוד ביקורת. אין לאפס את כל התור."
              : "One quarantined job is returned at a time with a reason and audit record. Never reset the whole queue."}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function IntegrationsWorkspace({ locale }: { locale: Locale }) {
  const he = locale === "he";
  const access = useCommerceAccess();
  const { rows, payload, loading, error, load } =
    useCommerceSection("integrations");
  const settings = useCommerceSection("settings");
  const [queueNotice, setQueueNotice] = useState<CommerceNotice | null>(null);
  const readiness =
    payload?.runtime ??
    payload?.readiness ??
    settings.payload?.readiness ??
    settings.rows[0]?.readiness;
  const providers = rows.filter((row) => !row.identity);
  const focusPending = useRef(true);

  // The identity form expands above the two deep links after its first read.
  // Do not pull focus back when a later save or refresh completes.
  useEffect(() => {
    if (settings.loading || !focusPending.current) return;
    const frame = requestAnimationFrame(() => {
      focusPending.current = false;
      const id = window.location.hash.slice(1);
      if (
        !["business-identity", "payments", "payment-diagnostics"].includes(id)
      )
        return;
      const heading = document.getElementById(id);
      heading?.scrollIntoView({ block: "start" });
      heading?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [settings.loading]);

  return (
    <section
      className={ui.workspace}
      dir={he ? "rtl" : "ltr"}
      data-integrations
    >
      <PageHeader
        variant="plain"
        title={he ? "זהות עסקית ושילובים" : "Business identity & integrations"}
        subtitle={
          he
            ? "פרטי העסק למסמכים, אמצעי התשלום באתר ומצב החיבורים."
            : "Manage document details and check how the store accepts payments."
        }
        actions={
          <nav
            className={ui.shortcuts}
            aria-label={he ? "מעבר מהיר בעמוד" : "On this page"}
          >
            <a href="#payments">
              <CreditCard size={17} aria-hidden />
              {he ? "תשלומים מקוונים" : "Online payments"}
              <ArrowDown size={14} aria-hidden />
            </a>
            <a href="#payment-diagnostics">
              <Activity size={17} aria-hidden />
              {he ? "מצב המערכת" : "Service status"}
              <ArrowDown size={14} aria-hidden />
            </a>
          </nav>
        }
      />
      <BusinessIdentity settings={settings} locale={locale} />
      <WebsitePaymentWorkspace
        locale={locale}
        queueAvailable={Boolean(payload?.runtime?.queue)}
      />
      <SectionCard
        title={
          <span id="payment-diagnostics" tabIndex={-1} className={ui.heading}>
            <Activity size={22} aria-hidden />
            {he ? "מוכנות ומצב מערכת" : "Readiness and service status"}
          </span>
        }
        actions={
          <RefreshAction
            loading={loading}
            locale={locale}
            describedBy="payment-diagnostics"
            onRefresh={() => void load()}
          />
        }
      >
        <SectionFeedback
          notice={queueNotice}
          setNotice={setQueueNotice}
          locale={locale}
        />
        <SectionState
          loading={loading}
          error={error}
          onRetry={() => void load()}
          locale={locale}
        >
          {readiness && typeof readiness === "object" ? (
            <ReadinessPanel
              readiness={readiness as CommerceRow}
              locale={locale}
              canRequeue={access.allowed("manageIntegrations")}
              onNotice={setQueueNotice}
              onRequeued={() => void load()}
            />
          ) : (
            <p className={styles.subtle}>
              {he
                ? "סטטוס מוכנות לא סופק על ידי השרת."
                : "The server did not provide readiness details."}
            </p>
          )}
          {providers.length > 0 && (
            <div className={ui.providers}>
              <h3 className={ui.groupTitle}>
                {he ? "ספקים רשומים" : "Provider records"}
              </h3>
              {providers.map((row, index) => (
                <div className={ui.line} key={String(row.id ?? index)}>
                  <bdi>
                    {row.name
                      ? text(row, "name")
                      : row.provider === "payplus"
                        ? "PayPlus"
                        : text(row, "provider")}
                  </bdi>
                  {row.mode === "sandbox" && (
                    <span>{he ? "סביבת בדיקה" : "Sandbox"}</span>
                  )}
                  {row.updated_at ? (
                    <bdi>{localTimestamp(row.updated_at, locale)}</bdi>
                  ) : null}
                  <StatusText value={row.status ?? row.state} locale={locale} />
                </div>
              ))}
            </div>
          )}
          <p className={styles.helpText}>
            {he
              ? "גבייה בפועל והנפקת מסמכים מחייבות אישורים נפרדים של העסק והספק והגדרה בשרת. ספק הבדיקה אינו גובה כסף. לביצוע שינויים בפרטי החיבור יש לפנות לצוות הטכני. אין להזין כאן סיסמאות או מפתחות סודיים."
              : "Live payments and document issuance require separate business, provider and server approvals. The test provider never collects money. Ask the technical team to update credentials. Never enter secrets here."}
          </p>
        </SectionState>
      </SectionCard>
      <CommerceNav locale={locale} />
    </section>
  );
}

export function CommerceReadWorkspace({
  locale,
  section,
  variant,
}: {
  locale: Locale;
  section: "documents" | "report";
  variant: "documents" | "reports";
}) {
  const he = locale === "he";
  const access = useCommerceAccess();
  const {
    rows,
    payload,
    loading,
    saving,
    error,
    notice,
    setNotice,
    load,
    runAction,
    renderPager,
  } = useCommerceSection(section);
  const identityData = useCommerceSection("settings", variant === "documents");
  const [selectionId, setSelectionId] = useState<string | null>(null);
  const selection = rows.find((row) => row.id === selectionId);
  const [type, setType] = useState("receipt");
  const [refId, setRefId] = useState("");
  const [orders, setOrders] = useState<CommerceRow[]>([]);
  const [intents, setIntents] = useState<CommerceRow[]>([]);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reportTab, setReportTab] = useState<"summary" | "payments">("summary");
  const invalidRange = Boolean(from && to && from > to);
  const [appliedRange, setAppliedRange] = useState({ from: "", to: "" });
  const changedRange = appliedRange.from !== from || appliedRange.to !== to;
  const refreshReport = async () => {
    if (invalidRange) return;
    const ok = await load({
      ...(from ? { from: new Date(`${from}T00:00:00Z`).toISOString() } : {}),
      ...(to ? { to: new Date(`${to}T23:59:59Z`).toISOString() } : {}),
    });
    if (ok) setAppliedRange({ from, to });
  };
  const selectedDocumentId = selection ? text(selection, "id") : "";
  useEffect(() => {
    if (variant !== "documents") return;
    const controller = new AbortController();
    // This state mirrors the pending read; the result is handled asynchronously below.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSourceLoading(true);
    Promise.all([
      fetch("/api/management/sales?limit=100", {
        cache: "no-store",
        signal: controller.signal,
      }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/management/commerce/intents?limit=100", {
        cache: "no-store",
        signal: controller.signal,
      }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([sales, intentResult]) => {
        if (controller.signal.aborted) return;
        if (
          !sales ||
          !intentResult ||
          !Array.isArray(sales.orders) ||
          !Array.isArray(intentResult.rows)
        ) {
          setSourceError(true);
          setOrders([]);
          setIntents([]);
          return;
        }
        setSourceError(false);
        setOrders(
          Array.isArray(sales?.orders)
            ? sales.orders.filter(
                (r: unknown): r is CommerceRow =>
                  typeof r === "object" && r !== null,
              )
            : [],
        );
        setIntents(
          Array.isArray(intentResult?.rows)
            ? intentResult.rows.filter(
                (r: unknown): r is CommerceRow =>
                  typeof r === "object" && r !== null,
              )
            : [],
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSourceError(true);
          setOrders([]);
          setIntents([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setSourceLoading(false);
      });
    return () => controller.abort();
  }, [variant]);
  const columns = [
    {
      key: "number",
      label: he ? "מספר או מזהה מסמך" : "Number or document ID",
      render: (r: CommerceRow) => (
        <bdi dir="ltr">
          {String(r.display_number ?? r.number ?? r.id ?? "—")}
        </bdi>
      ),
    },
    {
      key: "type",
      label: he ? "סוג" : "Type",
      render: (r: CommerceRow) =>
        documentTypeLabel(
          text(r, "type") !== "—" ? text(r, "type") : text(r, "document_type"),
          locale,
        ),
    },
    {
      key: "created_at",
      label: he ? "נוצר" : "Created",
      render: (r: CommerceRow) => (
        <DocumentCreatedAt value={r.created_at} locale={locale} />
      ),
    },
    {
      key: "amount",
      label: he ? "סכום" : "Amount",
      render: (r: CommerceRow) =>
        typeof r.amount_agorot === "number" ||
        typeof r.total_agorot === "number"
          ? `₪ ${(((r.amount_agorot ?? r.total_agorot) as number) / 100).toFixed(2)}`
          : typeof r.orders_total_agorot === "number" ||
              typeof r.expenses_gross_agorot === "number"
            ? `${he ? "מכירות" : "Sales"} ₪${(((r.orders_total_agorot ?? 0) as number) / 100).toFixed(2)} · ${he ? "הוצאות" : "Expenses"} ₪${(((r.expenses_gross_agorot ?? 0) as number) / 100).toFixed(2)}`
            : "—",
    },
    {
      key: "status",
      label: he ? "מצב" : "Status",
      render: (r: CommerceRow) => (
        <StatusText value={r.status ?? r.state} locale={locale} />
      ),
    },
  ];
  const title =
    variant === "documents"
      ? he
        ? "מסמכים ומספרים"
        : "Documents & numbering"
      : he
        ? "דוחות מסחר"
        : "Commerce reports";
  const exportCsv = () => {
    const safe = (v: unknown) => {
      let value = String(v ?? "");
      if (/^[\u0000-\u0020]*[=+\-@]/.test(value)) value = `'${value}`;
      return `"${value.replaceAll('"', '""')}"`;
    };
    const reportSummary = variant === "reports" ? payload?.summary : undefined;
    const csv =
      reportSummary && Object.keys(reportSummary).length
        ? [
            Object.keys(reportSummary)
              .map((key) => safe(reportLabel(key, locale)))
              .join(","),
            Object.values(reportSummary)
              .map((value, index) => {
                const key = Object.keys(reportSummary)[index];
                return safe(
                  typeof value === "number" && key.endsWith("_agorot")
                    ? (value / 100).toFixed(2)
                    : reportValue(key, value, locale),
                );
              })
              .join(","),
          ].join("\r\n")
        : [
            columns.map((c) => safe(c.label)).join(","),
            ...rows.map((r) =>
              columns
                .map((c) => {
                  const key =
                    c.key === "amount"
                      ? typeof r.amount_agorot === "number"
                        ? "amount_agorot"
                        : typeof r.total_agorot === "number"
                          ? "total_agorot"
                          : "amount"
                      : c.key;
                  const value =
                    key === "amount"
                      ? (r.orders_total_agorot ?? r.expenses_gross_agorot)
                      : r[key];
                  return safe(
                    value === null ||
                      value === undefined ||
                      typeof value === "object"
                      ? ""
                      : typeof value === "number" && key.endsWith("_agorot")
                        ? (value / 100).toFixed(2)
                        : value,
                  );
                })
                .join(","),
            ),
          ].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
    );
    a.download = `miro-${variant}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <CommercePage
      locale={locale}
      title={title}
      subtitle={
        variant === "documents"
          ? he
            ? "פרטי מסמך המקור נשמרים ללא שינוי. הקצאת מספר רשמי דורשת אישור מוכנות מהשרת."
            : "Original documents keep their saved details. Official numbering requires server approval."
          : he
            ? "סקירת מכירות, תשלומים והוצאות. הדוח אינו כולל חישוב רווח נקי או התאמה בנקאית."
            : "Review sales, payments and expenses. This report excludes net profit and bank reconciliation."
      }
      actions={
        reportTab === "summary" ? (
          <RefreshAction
            locale={locale}
            loading={loading || invalidRange}
            onRefresh={() =>
              void (variant === "documents" ? load() : refreshReport())
            }
          />
        ) : null
      }
    >
      <SectionFeedback notice={notice} setNotice={setNotice} locale={locale} />
      <div
        className={variant === "documents" ? styles.documents : styles.stack}
      >
        {variant === "documents" ? (
          <DocumentPreviewTester locale={locale} />
        ) : null}
        {variant === "reports" ? (
          <div
            className={styles.reportTabs}
            role="tablist"
            aria-label={he ? "תצוגת דוח" : "Report view"}
          >
            <button
              type="button"
              role="tab"
              aria-selected={reportTab === "summary"}
              className="mgmt-button mgmt-button--secondary"
              onClick={() => setReportTab("summary")}
            >
              {he ? "סיכום" : "Summary"}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={reportTab === "payments"}
              className="mgmt-button mgmt-button--secondary"
              onClick={() => setReportTab("payments")}
            >
              {he ? "תשלומים והחזרים" : "Payments & refunds"}
            </button>
          </div>
        ) : null}
        <SectionState
          loading={loading || (variant === "documents" && identityData.loading)}
          error={error ?? (variant === "documents" ? identityData.error : null)}
          onRetry={() =>
            void Promise.all([
              variant === "reports" ? refreshReport() : load(),
              variant === "documents"
                ? identityData.load()
                : Promise.resolve(true),
            ])
          }
          locale={locale}
        >
          {variant === "reports" && reportTab === "payments" ? (
            <PaymentsHistory locale={locale} range={appliedRange} />
          ) : (
            <div className={styles.stack}>
              {variant === "reports" ? (
                <SectionCard
                  icon={CalendarRange}
                  title={he ? "טווח הדוח" : "Report range"}
                  actions={
                    <ActionButton
                      icon={<Download size={17} aria-hidden />}
                      label={he ? "הורדת CSV" : "Download CSV"}
                      disabled={invalidRange || changedRange}
                      onClick={exportCsv}
                    />
                  }
                >
                  <div className={`${styles.grid3} ${styles.reportRange}`}>
                    <FormField label={he ? "מתאריך" : "From"}>
                      {(p) => (
                        <input
                          {...p}
                          type="date"
                          className={styles.fieldInput}
                          value={from}
                          aria-invalid={invalidRange || undefined}
                          onChange={(e) => setFrom(e.target.value)}
                        />
                      )}
                    </FormField>
                    <FormField label={he ? "עד תאריך" : "To"}>
                      {(p) => (
                        <input
                          {...p}
                          type="date"
                          className={styles.fieldInput}
                          value={to}
                          aria-invalid={invalidRange || undefined}
                          onChange={(e) => setTo(e.target.value)}
                        />
                      )}
                    </FormField>
                    <ActionButton
                      label={he ? "עדכון" : "Refresh report"}
                      disabled={loading || invalidRange}
                      onClick={() => void refreshReport()}
                    />
                  </div>
                  {invalidRange ? (
                    <p role="alert">
                      {he
                        ? "תאריך הסיום חייב להיות זהה לתאריך ההתחלה או מאוחר ממנו."
                        : "The end date must be on or after the start date."}
                    </p>
                  ) : changedRange ? (
                    <p role="status">
                      {he
                        ? "יש לעדכן את הדוח כדי להחיל את התאריכים החדשים לפני ההורדה."
                        : "Refresh the report to apply the new dates before downloading."}
                    </p>
                  ) : null}
                  <ReportSummary summary={payload?.summary} locale={locale} />
                  {variant === "reports" ? (
                    <p className={styles.helpText}>
                      {he
                        ? "היקף: הזמנות ומכירות, גבייה מאומתת ב-production, sandbox ותשלומים ידניים בנפרד, החזרים מאומתים וסליקות. מספר המשימות הממתינות הוא backlog נוכחי ולא טווח התאריכים. התאריכים מבוססים על יצירת ניסיון תשלום, עדכון החזר מאומת ותאריך סליקה, לפי השורה. לא כולל chargebacks, דיווח לרשויות או תנועות בנק שלא נרשמו; אין להציג כרווח נקי או כהתאמה בנקאית."
                        : "Scope: orders and sales, production-verified collections, sandbox and manual tenders separately, verified refunds, and settlements. Pending jobs are a current backlog count, not a period total. Dates use payment-attempt creation, verified refund update, and settlement date as labeled. Excludes chargebacks, regulatory filings, and unrecorded bank movements; this is not net profit or bank reconciliation."}
                    </p>
                  ) : null}
                </SectionCard>
              ) : (
                <SectionCard
                  className={styles.createDocument}
                  icon={FilePlus2}
                  title={he ? "טיוטת מסמך" : "Document draft"}
                  description={
                    he
                      ? "מספרים לא מוקצים במסך הזה. טיוטה נוצרת רק מהזמנה או כוונת מכירה קיימת."
                      : "This screen does not assign numbers. Drafts can only be created from an existing order or sales intent."
                  }
                >
                  <div className={`${styles.grid3} ${styles.formActionGrid}`}>
                    <FormField label={he ? "סוג מסמך" : "Document type"}>
                      {(p) => (
                        <select
                          {...p}
                          className={styles.fieldSelect}
                          value={type}
                          onChange={(e) => {
                            if (
                              (type === "quote") !==
                              (e.target.value === "quote")
                            )
                              setRefId("");
                            setType(e.target.value);
                          }}
                        >
                          {[
                            ["quote", he ? "הצעת מחיר" : "Quote"],
                            [
                              "transaction_invoice",
                              he ? "חשבונית עסקה" : "Transaction invoice",
                            ],
                            ["tax_invoice", he ? "חשבונית מס" : "Tax invoice"],
                            ["receipt", he ? "קבלה" : "Receipt"],
                            [
                              "tax_invoice_receipt",
                              he ? "חשבונית מס קבלה" : "Tax invoice receipt",
                            ],
                          ].map(([v, label]) => (
                            <option key={v} value={v}>
                              {label}
                            </option>
                          ))}
                        </select>
                      )}
                    </FormField>
                    <FormField
                      label={
                        type === "quote"
                          ? he
                            ? "כוונת מכירה קיימת"
                            : "Existing sales intent"
                          : he
                            ? "הזמנה קיימת"
                            : "Existing order"
                      }
                      required
                    >
                      {(p) => (
                        <select
                          {...p}
                          className={styles.fieldSelect}
                          value={refId}
                          onChange={(e) => setRefId(e.target.value)}
                          disabled={sourceLoading}
                        >
                          <option value="">
                            {sourceLoading
                              ? he
                                ? "טוען…"
                                : "Loading…"
                              : he
                                ? "בחירה מהרשימה"
                                : "Choose a record"}
                          </option>
                          {(type === "quote" ? intents : orders).map((row) => {
                            const id = text(row, "id");
                            const orderNumber = text(row, "order_number");
                            const number =
                              orderNumber !== "—"
                                ? orderNumber
                                : id.slice(0, 8);
                            const snapshot =
                              row.customer_snapshot &&
                              typeof row.customer_snapshot === "object"
                                ? (row.customer_snapshot as CommerceRow)
                                : {};
                            const customerName = text(row, "customer_name");
                            const name =
                              customerName !== "—"
                                ? customerName
                                : text(snapshot, "name") !== "—"
                                  ? text(snapshot, "name")
                                  : text(row, "name");
                            const total =
                              typeof row.total_agorot === "number"
                                ? ` · ₪${((row.total_agorot as number) / 100).toFixed(2)}`
                                : typeof row.total === "number"
                                  ? ` · ₪${row.total.toFixed(2)}`
                                  : "";
                            return (
                              <option
                                key={id}
                                value={id}
                              >{`${number} · ${name}${total}`}</option>
                            );
                          })}
                        </select>
                      )}
                    </FormField>
                    <ActionButton
                      label={he ? "יצירת טיוטת מסמך" : "Create document draft"}
                      kind="primary"
                      disabled={
                        saving ||
                        sourceLoading ||
                        !access.allowed("issueDocuments") ||
                        !refId
                      }
                      onClick={() => {
                        const isUuid =
                          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
                            refId,
                          );
                        if (!isUuid) return;
                        void runAction("document_draft", {
                          [type === "quote" ? "intent_id" : "order_id"]: refId,
                          type,
                          expected_business_revision:
                            Number(identityData.rows[0]?.revision) ||
                            Number(identityData.payload?.revision) ||
                            Number(payload?.readiness?.business_revision) ||
                            Number(payload?.revision) ||
                            0,
                        });
                      }}
                    />
                  </div>
                  {sourceError ? (
                    <p className={styles.helpText} role="alert">
                      {he
                        ? "לא ניתן לטעון הזמנות וכוונות. נסו לרענן את הדף לפני יצירת טיוטה."
                        : "Orders and intents could not be loaded. Refresh before creating a draft."}
                    </p>
                  ) : null}
                  <p className={styles.helpText}>
                    {he
                      ? "מסמכים רשמיים דורשים זהות עסקית ומוכנות לפי השרת. בדקו את הפרטים לפני הקצאת מספר."
                      : "Official documents require business identity and server readiness. Review details before number reservation."}
                  </p>
                </SectionCard>
              )}
              <SectionCard
                icon={variant === "documents" ? Files : Table2}
                title={
                  variant === "documents"
                    ? he
                      ? "מסמכים שהוחזרו"
                      : "Returned documents"
                    : he
                      ? "נתוני הדוח"
                      : "Report data"
                }
              >
                <RecordTable
                  columns={columns}
                  rows={rows}
                  locale={locale}
                  empty={
                    he
                      ? "אין רשומות בטווח שנבחר."
                      : "No records in the selected range."
                  }
                  selectedId={
                    variant === "documents" ? selectedDocumentId : undefined
                  }
                  onSelect={
                    variant === "documents"
                      ? (row) => setSelectionId(String(row.id))
                      : undefined
                  }
                />
                {variant === "documents"
                  ? renderPager(locale, () => setSelectionId(null))
                  : null}
              </SectionCard>
              {variant === "documents" && selection ? (
                <SectionCard
                  title={
                    he ? "פרטי מסמך (צילום מצב)" : "Document details (snapshot)"
                  }
                >
                  <DocumentSnapshotDetails
                    document={selection}
                    locale={locale}
                  />
                  {UUID.test(selectedDocumentId) &&
                  (selection.state ?? selection.status) === "draft" ? (
                    <StoredDraftPreviewLinks
                      id={selectedDocumentId}
                      locale={locale}
                    />
                  ) : null}
                  {selection.readiness === true &&
                  access.allowed("issueDocuments") ? (
                    <ActionButton
                      label={he ? "הקצאת מספר" : "Reserve number"}
                      kind="primary"
                      disabled={saving}
                      onClick={() =>
                        void runAction("document_reserve", {
                          document_id: text(selection, "id"),
                          expected_revision: Number(selection.revision) || 0,
                        })
                      }
                    />
                  ) : (
                    <p className={styles.subtle}>
                      {he
                        ? "השרת לא אישר מוכנות להקצאה רשמית."
                        : "The server has not confirmed readiness for official reservation."}
                    </p>
                  )}
                </SectionCard>
              ) : null}
            </div>
          )}
        </SectionState>
      </div>
    </CommercePage>
  );
}

function PaymentsHistory({
  locale,
  range,
}: {
  locale: Locale;
  range: { from: string; to: string };
}) {
  const he = locale === "he";
  const access = useCommerceAccess();
  const { rows, loading, error, load, renderPager } = useCommerceSection(
    "payments",
    true,
    {
      ...(range.from ? { from: range.from } : {}),
      ...(range.to ? { to: range.to } : {}),
    },
  );
  const [selected, setSelected] = useState<CommerceRow | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [effect, setEffect] = useState<{
    fingerprint: string;
    key: string;
  } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [reconcilingRefundId, setReconcilingRefundId] = useState<string | null>(
    null,
  );
  const reconcilingRefundRef = useRef<string | null>(null);
  const [refundOutcomeUnknown, setRefundOutcomeUnknown] = useState(false);
  // Themed, accessible replacement for the refund-submission confirm().
  const { confirm, dialogNode } = useConfirmDialog();
  const selectPayment = (row: CommerceRow | null) => {
    setSelected(row);
    setAmount("");
    setReason("");
  };
  const refreshPayments = async () => {
    const ok = await load();
    if (ok) {
      selectPayment(null);
      setRefundOutcomeUnknown(false);
    }
  };
  const columns = [
    {
      key: "id",
      label: he ? "תשלום" : "Payment",
      render: (r: CommerceRow) => text(r, "id").slice(0, 8),
    },
    {
      key: "intent_id",
      label: he ? "כוונה" : "Intent",
      render: (r: CommerceRow) => text(r, "intent_id").slice(0, 8),
    },
    {
      key: "method",
      label: he ? "שיטה" : "Method",
      render: (r: CommerceRow) => paymentMethodLabel(text(r, "method"), locale),
    },
    {
      key: "amount_agorot",
      label: he ? "סכום" : "Amount",
      render: (r: CommerceRow) =>
        currencyAmount(r.amount_agorot, r.currency, locale),
    },
    {
      key: "state",
      label: he ? "מצב" : "State",
      render: (r: CommerceRow) => (
        <StatusText value={r.state ?? r.status} locale={locale} />
      ),
    },
    {
      key: "collection_kind",
      label: he ? "מקור גבייה" : "Collection",
      render: (r: CommerceRow) =>
        collectionKindLabel(text(r, "collection_kind"), locale),
    },
    {
      key: "refunds",
      label: he ? "החזרים" : "Refunds",
      render: (r: CommerceRow) =>
        Array.isArray(r.refunds) ? String(r.refunds.length) : "0",
    },
  ];
  const refund = async () => {
    if (!selected || busy) return;
    let cents = 0;
    try {
      cents = parseMoneyInput(amount);
    } catch {
      cents = 0;
    }
    if (!Number.isSafeInteger(cents) || cents <= 0 || !reason.trim()) {
      setNotice(
        he ? "הזינו סכום וסיבה תקינים." : "Enter a valid amount and reason.",
      );
      return;
    }
    const fingerprint = `${text(selected, "id")}:${cents}:${reason.trim()}`;
    const current =
      effect?.fingerprint === fingerprint
        ? effect
        : { fingerprint, key: operationKey() };
    setEffect(current);
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/management/commerce/refunds", {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          attempt_id: text(selected, "id"),
          amount_agorot: cents,
          reason: reason.trim(),
          idempotency_key: current.key,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        if (
          response.status >= 500 ||
          result?.code === "write_unknown" ||
          result?.error === "commerce_unavailable"
        )
          setRefundOutcomeUnknown(true);
        setNotice(
          typeof result?.error === "string"
            ? result.error
            : he
              ? "לא ניתן לרשום החזר."
              : "Refund request failed.",
        );
        return;
      }
      if (result?.state === "succeeded" || result?.ok === true) {
        setNotice(
          he ? "ההחזר אומת בצד השרת." : "Refund was verified by the server.",
        );
        setEffect(null);
        setSelected(null);
        await load();
      } else {
        setRefundOutcomeUnknown(true);
        setNotice(
          he
            ? "ההחזר אינו סופי. בדקו היסטוריה והתאמה לפני פעולה נוספת."
            : "Refund is unresolved. Reconcile history before taking further action.",
        );
      }
    } catch {
      setRefundOutcomeUnknown(true);
      setNotice(
        he
          ? "תוצאת ההחזר אינה ידועה. בדקו היסטוריה לפני ניסיון נוסף."
          : "Refund outcome is unknown. Check history before retrying.",
      );
    } finally {
      setBusy(false);
    }
  };
  const checkRefundStatus = async (refundId: string) => {
    if (
      access.role !== "ceo" ||
      !refundId ||
      busy ||
      reconcilingRefundRef.current
    )
      return;
    reconcilingRefundRef.current = refundId;
    setReconcilingRefundId(refundId);
    setNotice("");
    try {
      const response = await fetch("/api/management/commerce/refunds", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ refund_id: refundId }),
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.state === "succeeded") {
        setNotice(
          he
            ? "מצב ההחזר אומת מול הספק; היסטוריית התשלומים רועננה."
            : "Refund status was verified with the provider; payment history was refreshed.",
        );
        setRefundOutcomeUnknown(false);
        await load();
        setSelected(null);
        return;
      }
      setRefundOutcomeUnknown(true);
      setNotice(
        he
          ? "הספק לא סיפק אישור סופי. ההחזר נשאר לבדיקה; אין לשלוח בקשת החזר נוספת. אפשר לבדוק שוב מאוחר יותר."
          : "The provider did not return final confirmation. The refund remains unresolved; do not submit another refund request. You can check again later.",
      );
    } catch {
      setRefundOutcomeUnknown(true);
      setNotice(
        he
          ? "לא ניתן היה לאמת את מצב ההחזר. אין לשלוח בקשה נוספת; בדקו שוב מאוחר יותר."
          : "Refund status could not be verified. Do not submit another request; check again later.",
      );
    } finally {
      reconcilingRefundRef.current = null;
      setReconcilingRefundId(null);
    }
  };
  return (
    <SectionState
      loading={loading}
      error={error}
      onRetry={() => void refreshPayments()}
      locale={locale}
    >
      {dialogNode}
      {notice ? (
        <p role="status" className={styles.helpText} aria-live="polite">
          {notice}
        </p>
      ) : null}
      <div className={styles.stack}>
        <SectionCard
          title={
            he ? "היסטוריית תשלומים והחזרים" : "Payment and refund history"
          }
          actions={
            <RefreshAction
              locale={locale}
              loading={loading || busy || reconcilingRefundId !== null}
              onRefresh={() => void refreshPayments()}
            />
          }
        >
          <RecordTable
            columns={columns}
            rows={rows}
            locale={locale}
            empty={
              he
                ? "אין תשלומים בטווח שנבחר."
                : "No payments in the selected range."
            }
            onSelect={busy || reconcilingRefundId ? undefined : selectPayment}
          />
          {renderPager(
            locale,
            () => selectPayment(null),
            busy || reconcilingRefundId !== null,
          )}
        </SectionCard>
        {selected
          ? (() => {
              const refunds = Array.isArray(selected.refunds)
                ? selected.refunds.filter(
                    (refund): refund is CommerceRow =>
                      typeof refund === "object" && refund !== null,
                  )
                : [];
              const refundColumns = [
                {
                  key: "id",
                  label: he ? "מזהה החזר" : "Refund",
                  render: (r: CommerceRow) => text(r, "id").slice(0, 8) || "—",
                },
                {
                  key: "amount_agorot",
                  label: he ? "סכום" : "Amount",
                  render: (r: CommerceRow) =>
                    currencyAmount(r.amount_agorot, r.currency, locale),
                },
                {
                  key: "state",
                  label: he ? "מצב" : "State",
                  render: (r: CommerceRow) => (
                    <StatusText value={r.state} locale={locale} />
                  ),
                },
                {
                  key: "reason",
                  label: he ? "סיבה" : "Reason",
                  render: (r: CommerceRow) => (
                    <span dir="auto">{text(r, "reason")}</span>
                  ),
                },
                {
                  key: "provider_refund_uid",
                  label: he ? "אסמכתת ספק" : "Provider reference",
                  render: (r: CommerceRow) => {
                    const value = text(r, "provider_refund_uid");
                    return value === "—" ? value : `…${value.slice(-6)}`;
                  },
                },
                {
                  key: "created_at",
                  label: he ? "נוצר" : "Created",
                  render: (r: CommerceRow) => {
                    const value = text(r, "created_at");
                    const date = new Date(value);
                    return Number.isFinite(date.getTime())
                      ? date.toLocaleString(he ? "he-IL" : "en-IL")
                      : "—";
                  },
                },
                ...(access.role === "ceo"
                  ? [
                      {
                        key: "status_check",
                        label: he ? "בדיקת מצב" : "Status check",
                        render: (r: CommerceRow) => {
                          const state = String(r.state ?? "").toLowerCase();
                          if (
                            !["requested", "pending", "unknown"].includes(state)
                          )
                            return "—";
                          const id = text(r, "id");
                          const checking = reconcilingRefundId === id;
                          return (
                            <ActionButton
                              label={
                                checking
                                  ? he
                                    ? "בודק…"
                                    : "Checking…"
                                  : he
                                    ? "בדיקת מצב ההחזר"
                                    : "Check refund status"
                              }
                              disabled={busy || reconcilingRefundId !== null}
                              onClick={() => void checkRefundStatus(id)}
                            />
                          );
                        },
                      },
                    ]
                  : []),
              ];
              return (
                <SectionCard
                  title={
                    he ? "החזרים לתשלום שנבחר" : "Refunds for selected payment"
                  }
                  description={
                    he
                      ? "מצב ההחזר וסכומו כפי שהוחזרו מהשרת."
                      : "Refund state and amount as returned by the server."
                  }
                >
                  <RecordTable
                    columns={refundColumns}
                    rows={refunds}
                    locale={locale}
                    empty={
                      he
                        ? "לא נרשמו החזרים לתשלום זה."
                        : "No refunds are recorded for this payment."
                    }
                  />
                </SectionCard>
              );
            })()
          : null}
        {selected && access.allowed("refundPayments") ? (
          <SectionCard
            title={he ? "בקשת החזר" : "Request refund"}
            description={
              he
                ? "החזר זמין רק לתשלום ספק מתאים. מצב לא ידוע דורש התאמה לפני פעולה חוזרת."
                : "Refunds require an eligible provider payment. Unknown outcomes must be reconciled before retry."
            }
          >
            <div className={styles.grid2}>
              <FormField
                label={he ? "סכום להחזר (₪)" : "Refund amount (ILS)"}
                required
              >
                {(p) => (
                  <input
                    {...p}
                    className={styles.fieldInput}
                    inputMode="decimal"
                    dir="ltr"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                )}
              </FormField>
              <FormField label={he ? "סיבת ההחזר" : "Refund reason"} required>
                {(p) => (
                  <input
                    {...p}
                    className={styles.fieldInput}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                )}
              </FormField>
            </div>
            <ActionButton
              label={he ? "שליחת בקשת החזר" : "Submit refund request"}
              kind="danger"
              disabled={busy || refundOutcomeUnknown}
              onClick={() => {
                void confirm({
                  title: he
                    ? "לשלוח את בקשת ההחזר לספק?"
                    : "Submit this refund request to the provider?",
                  confirmLabel: he ? "לשלוח לספק" : "Send to provider",
                  cancelLabel: he ? "עדיין לא" : "Not yet",
                  tone: "danger",
                }).then((proceed) => {
                  if (proceed) void refund();
                });
              }}
            />
            {notice ? (
              <p role="status" className={styles.helpText}>
                {notice}
              </p>
            ) : null}
            {refundOutcomeUnknown ? (
              <p role="alert" className={styles.helpText}>
                {he
                  ? "תוצאת ההחזר אינה ידועה. רעננו את היסטוריית התשלומים ובדקו מול הספק לפני בקשה נוספת."
                  : "The refund outcome is unknown. Refresh payment history and reconcile with the provider before another request."}
              </p>
            ) : null}
          </SectionCard>
        ) : null}
      </div>
    </SectionState>
  );
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
