"use client";

import {
  CreditCard,
  LockKeyhole,
  MessageSquareText,
  RefreshCw,
  Smartphone,
  Store,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import Link from "@/components/motion/motion-link";
import { useAnimationSettings } from "@/components/motion/animation-provider";
import { formatAgorot, MAX_AGOROT } from "@/lib/commerce/money";
import type { PaymentMethod } from "@/lib/commerce/payments";
import type {
  HostedMethod,
  PaymentCollection,
} from "@/lib/commerce/payment-policy";
import type { checkoutItemsDto } from "@/lib/commerce/checkout-dto";
import { PaymentSummary } from "./payment-summary";
import styles from "./payment.module.css";

export type CheckoutStatus = {
  intent: {
    id: string;
    status: string;
    total_agorot: number;
    discount_agorot: number;
    vat_agorot: number;
    remaining_agorot: number;
    revision: number;
    channel: "pos" | "website";
    read_only_expired: boolean;
    order_number: string | null;
    currency: string;
    expires_at: string;
    order_id: string | null;
  };
  resume_pos_url: string | null;
  attempts: {
    id: string;
    state: string;
    method: string;
    amount_agorot: number;
    idempotency_key: string;
  }[];
  items: ReturnType<typeof checkoutItemsDto>;
  collection: PaymentCollection;
};
type AmbiguousLeg = {
  intentId: string;
  method: PaymentMethod;
  count: number;
  amount: number;
  revision?: number;
  key: string;
  selector: string;
};
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNRESOLVED_STATES = new Set([
  "created",
  "pending",
  "unknown",
  "authorized",
  "exception",
]);
const RESOLVED_STATES = new Set([
  "captured",
  "declined",
  "voided",
  "partially_refunded",
  "refunded",
]);

function isAgorot(value: number) {
  return Number.isSafeInteger(value) && value >= 0 && value <= MAX_AGOROT;
}

function isCollection(value: PaymentCollection) {
  if (
    !value ||
    ![null, "PayPlus", "MIRO test"].includes(value.provider) ||
    ![null, "mock", "sandbox"].includes(value.test_mode) ||
    !Array.isArray(value.methods) ||
    value.methods.some(
      (method) => method !== "credit_card" && method !== "bit",
    ) ||
    new Set(value.methods).size !== value.methods.length ||
    !Array.isArray(value.card_installments) ||
    value.card_installments.some(
      (count, index, counts) =>
        !Number.isInteger(count) ||
        count < 1 ||
        count > 24 ||
        (index > 0 && count <= counts[index - 1]),
    ) ||
    (value.methods.includes("credit_card")
      ? value.card_installments[0] !== 1
      : value.card_installments.length !== 0)
  )
    return false;
  return value.can_start === true
    ? value.reason === "available" &&
        value.methods.length > 0 &&
        value.provider !== null
    : value.can_start === false &&
        value.methods.length === 0 &&
        ["unavailable", "closed"].includes(value.reason);
}

/** A successful HTTP response for a different intent is never authority to collect. */
export function isPaymentPageStatus(
  value: unknown,
  intentId: string,
): value is CheckoutStatus {
  if (!value || typeof value !== "object") return false;
  const data = value as CheckoutStatus;
  const intent = data.intent;
  return Boolean(
    intent &&
    intent.id === intentId &&
    intent.currency === "ILS" &&
    ["pos", "website"].includes(intent.channel) &&
    typeof intent.read_only_expired === "boolean" &&
    typeof intent.status === "string" &&
    isAgorot(intent.total_agorot) &&
    isAgorot(intent.vat_agorot) &&
    intent.vat_agorot <= intent.total_agorot &&
    isAgorot(intent.discount_agorot) &&
    isAgorot(intent.remaining_agorot) &&
    intent.remaining_agorot <= intent.total_agorot &&
    Number.isSafeInteger(intent.revision) &&
    intent.revision >= 0 &&
    typeof intent.expires_at === "string" &&
    Number.isFinite(Date.parse(intent.expires_at)) &&
    (intent.status === "paid"
      ? typeof intent.order_id === "string" &&
        UUID_PATTERN.test(intent.order_id) &&
        typeof intent.order_number === "string" &&
        intent.order_number.trim().length > 0 &&
        intent.remaining_agorot === 0
      : intent.order_id === null && intent.order_number === null) &&
    Array.isArray(data.attempts) &&
    data.attempts.every(
      (attempt) =>
        attempt &&
        typeof attempt.state === "string" &&
        typeof attempt.idempotency_key === "string" &&
        typeof attempt.method === "string" &&
        Number.isSafeInteger(attempt.amount_agorot) &&
        attempt.amount_agorot > 0 &&
        attempt.amount_agorot <= MAX_AGOROT,
    ) &&
    Array.isArray(data.items) &&
    data.items.length <= 100 &&
    data.items.every(
      (item) =>
        item &&
        Number.isSafeInteger(item.line_no) &&
        item.line_no > 0 &&
        Number.isSafeInteger(item.quantity) &&
        item.quantity > 0 &&
        item.quantity <= 10_000 &&
        isAgorot(item.gross_agorot) &&
        isAgorot(item.discount_agorot) &&
        [item.product_name_he, item.product_name_en, item.sku_snapshot].every(
          (text) => text === null || typeof text === "string",
        ),
    ) &&
    isCollection(data.collection) &&
    (data.collection.revision === null
      ? intent.channel !== "website" || !data.collection.can_start
      : Number.isSafeInteger(data.collection.revision) &&
        data.collection.revision >= 0),
  );
}
export function isAmbiguousPaymentLeg(
  value: unknown,
  intentId: string,
): value is AmbiguousLeg {
  if (!value || typeof value !== "object") return false;
  const leg = value as AmbiguousLeg;
  return (
    leg.intentId === intentId &&
    ["credit_card", "bit", "apple_pay", "google_pay"].includes(leg.method) &&
    Number.isInteger(leg.count) &&
    leg.count >= 1 &&
    leg.count <= 24 &&
    (leg.method === "credit_card" || leg.count === 1) &&
    Number.isSafeInteger(leg.amount) &&
    leg.amount > 0 &&
    leg.amount <= MAX_AGOROT &&
    (leg.revision === undefined ||
      (Number.isSafeInteger(leg.revision) && leg.revision >= 0)) &&
    typeof leg.key === "string" &&
    UUID_PATTERN.test(leg.key) &&
    leg.selector === `${leg.method}:${leg.count}:${leg.amount}`
  );
}

function hasUnresolvedAttempt(status: CheckoutStatus): boolean {
  return status.attempts.some(
    (attempt) =>
      UNRESOLVED_STATES.has(attempt.state) ||
      !RESOLVED_STATES.has(attempt.state),
  );
}
export function isPaymentPageCollectable(status: CheckoutStatus): boolean {
  return (
    status.collection.can_start &&
    status.collection.methods.length > 0 &&
    !status.intent.read_only_expired &&
    !status.intent.order_id &&
    ["reserved", "awaiting_payment", "partially_paid"].includes(
      status.intent.status,
    ) &&
    status.intent.remaining_agorot > 0 &&
    !hasUnresolvedAttempt(status)
  );
}

export function hasSamePaymentTerms(
  shown: CheckoutStatus,
  fresh: CheckoutStatus,
) {
  return (
    shown.intent.revision === fresh.intent.revision &&
    shown.intent.total_agorot === fresh.intent.total_agorot &&
    shown.intent.remaining_agorot === fresh.intent.remaining_agorot &&
    shown.collection.revision === fresh.collection.revision &&
    shown.collection.provider === fresh.collection.provider &&
    shown.collection.test_mode === fresh.collection.test_mode &&
    shown.collection.methods.join() === fresh.collection.methods.join() &&
    shown.collection.card_installments.join() ===
      fresh.collection.card_installments.join()
  );
}

export function PaymentPageClient({
  locale,
  intentId,
}: {
  locale: "he" | "en";
  intentId: string;
}) {
  const he = locale === "he";
  const enhanced = useAnimationSettings().appearanceVersion === "2";
  const localeRef = useRef(he);
  useLayoutEffect(() => {
    localeRef.current = he;
  }, [he]);
  const [status, setStatus] = useState<CheckoutStatus | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [verified, setVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [installments, setInstallments] = useState(1);
  const [selection, setSelection] = useState<HostedMethod | null>(null);
  const [linkToken, setLinkToken] = useState("");
  const [ambiguousLeg, setAmbiguousLeg] = useState<AmbiguousLeg | null>(null);
  const ambiguousRef = useRef<AmbiguousLeg | null>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const focusAlert = useRef(false);
  useLayoutEffect(() => {
    if (error && focusAlert.current) {
      focusAlert.current = false;
      alertRef.current?.focus();
    }
  }, [error]);
  const submittingRef = useRef(false);
  const verifiedRef = useRef(false);
  const keys = useRef<Record<string, string>>({});
  const controller = useRef<AbortController | null>(null);
  const retryAfter = useRef(0);
  const contextRef = useRef({ intentId, generation: 0 });
  useLayoutEffect(() => {
    controller.current?.abort();
    contextRef.current = {
      intentId,
      generation: contextRef.current.generation + 1,
    };
    keys.current = {};
    ambiguousRef.current = null;
    submittingRef.current = false;
    verifiedRef.current = false;
    retryAfter.current = 0;
  }, [intentId]);

  const clearAmbiguity = useCallback(() => {
    ambiguousRef.current = null;
    setAmbiguousLeg(null);
    try {
      sessionStorage.removeItem(`miro.payment.keys.${intentId}.uncertain`);
    } catch {
      // The in-memory state still reflects the result.
    }
  }, [intentId]);

  const load = useCallback(
    async (quiet = false): Promise<CheckoutStatus | null> => {
      if (
        contextRef.current.intentId !== intentId ||
        Date.now() < retryAfter.current ||
        (quiet && controller.current)
      )
        return null;
      const generation = contextRef.current.generation;
      controller.current?.abort();
      const current = new AbortController();
      controller.current = current;
      if (!quiet) {
        verifiedRef.current = false;
        setVerified(false);
        setLoading(true);
      }
      const isCurrent = () =>
        !current.signal.aborted &&
        contextRef.current.intentId === intentId &&
        contextRef.current.generation === generation;
      try {
        const response = await fetch(`/api/commerce/intents/${intentId}`, {
          cache: "no-store",
          signal: current.signal,
        });
        if (isCurrent() && response.status === 429) {
          const seconds = Number(response.headers.get("Retry-After"));
          retryAfter.current = Date.now() + 1000 * (seconds > 0 ? seconds : 60);
        }
        const data: unknown = await response.json().catch(() => null);
        if (!response.ok || !isPaymentPageStatus(data, intentId))
          throw new Error("unavailable");
        if (!isCurrent()) return null;
        const uncertain = ambiguousRef.current;
        if (uncertain) {
          // Absence can race a still-running write: retain that exact leg/key until its attempt is observed.
          const attempt = data.attempts.find(
            (entry) => entry.idempotency_key === uncertain.key,
          );
          if (
            attempt &&
            (attempt.method !== uncertain.method ||
              attempt.amount_agorot !== uncertain.amount)
          )
            throw new Error("operation_conflict");
          if (
            attempt &&
            ["captured", "declined", "voided"].includes(attempt.state)
          ) {
            clearAmbiguity();
          }
        }
        verifiedRef.current = true;
        setVerified(true);
        setStatus(data);
        setLinkToken("");
        if (!quiet) setError("");
        return data;
      } catch {
        if (isCurrent()) {
          verifiedRef.current = false;
          setVerified(false);
          setStatus(null);
          setError(
            localeRef.current
              ? "לא ניתן לאמת את מצב התשלום. בדקו את המצב; אין לנסות חיוב נוסף לפני אימות."
              : "Payment status could not be verified. Check status; another charge stays blocked until verification.",
          );
        }
        return null;
      } finally {
        if (isCurrent()) {
          controller.current = null;
          setLoading(false);
        }
      }
    },
    [clearAmbiguity, intentId],
  );

  useEffect(() => {
    let cancelled = false;
    const generation = contextRef.current.generation;
    const token = new URLSearchParams(window.location.hash.slice(1)).get(
      "token",
    );
    queueMicrotask(() => {
      if (cancelled || contextRef.current.generation !== generation) return;
      if (token && /^[0-9a-f]{64}$/.test(token))
        window.history.replaceState(null, "", window.location.pathname);
      setStatus(null);
      setError("");
      setLoading(true);
      setVerified(false);
      setSubmitting(false);
      setInstallments(1);
      setSelection(null);
      setLinkToken("");
      setAmbiguousLeg(null);
      try {
        const saved: unknown = JSON.parse(
          sessionStorage.getItem(`miro.payment.keys.${intentId}.uncertain`) ??
            "null",
        );
        if (isAmbiguousPaymentLeg(saved, intentId)) {
          ambiguousRef.current = saved;
          setAmbiguousLeg(saved);
          setInstallments(saved.count);
        }
      } catch {
        /* storage is optional; this mounted tab keeps its in-memory key */
      }
      if (token && /^[0-9a-f]{64}$/.test(token)) {
        setLinkToken(token);
        setLoading(false);
      } else void load();
    });
    return () => {
      cancelled = true;
      controller.current?.abort();
    };
  }, [intentId, load]);

  async function claimLink() {
    if (
      !linkToken ||
      submittingRef.current ||
      contextRef.current.intentId !== intentId
    )
      return;
    const generation = contextRef.current.generation;
    submittingRef.current = true;
    setSubmitting(true);
    verifiedRef.current = false;
    setVerified(false);
    try {
      const response = await fetch("/api/commerce/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent_id: intentId, token: linkToken }),
      });
      if (contextRef.current.generation !== generation) return;
      if (!response.ok) throw new Error("unavailable");
      setLinkToken("");
      await load();
    } catch {
      if (contextRef.current.generation === generation) {
        setStatus(null);
        setError(
          he
            ? "הקישור אינו זמין או שתוצאת הפתיחה אינה ידועה. פנו לעסק לפני תשלום."
            : "This link is unavailable or its opening result is unknown. Contact the business before payment.",
        );
      }
    } finally {
      if (contextRef.current.generation === generation) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  }
  const currentStatus = status?.intent.id === intentId ? status : null;
  const final =
    currentStatus &&
    ["paid", "cancelled", "expired"].includes(currentStatus.intent.status);
  useEffect(() => {
    if (linkToken || final) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && !submittingRef.current)
        void load(true);
    }, 10_000);
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted && !submittingRef.current) void load(true);
    };
    window.addEventListener("pageshow", restore);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pageshow", restore);
    };
  }, [linkToken, final, load]);
  const unresolved = currentStatus
    ? hasUnresolvedAttempt(currentStatus)
    : false;
  const newPaymentBlocked =
    !verified ||
    !currentStatus ||
    !isPaymentPageCollectable(currentStatus) ||
    (ambiguousLeg !== null &&
      (ambiguousLeg.amount !== currentStatus.intent.remaining_agorot ||
        ambiguousLeg.revision !== currentStatus.intent.revision));

  async function start(method: HostedMethod) {
    if (
      submittingRef.current ||
      !verifiedRef.current ||
      !currentStatus ||
      !isPaymentPageCollectable(currentStatus) ||
      contextRef.current.intentId !== intentId
    )
      return;
    const generation = contextRef.current.generation;
    submittingRef.current = true;
    setSubmitting(true);
    setError("");
    function showReview() {
      setSelection(null);
      setInstallments(1);
      focusAlert.current = true;
      setError(
        he
          ? "פרטי התשלום השתנו. יש לבדוק את ההזמנה המעודכנת."
          : "Payment details changed. Review the updated order before continuing.",
      );
    }
    try {
      // Always query authority at the user action boundary, never rely on a previous render/poll.
      const fresh = await load();
      if (
        !fresh ||
        contextRef.current.generation !== generation ||
        !isPaymentPageCollectable(fresh)
      )
        return;
      const uncertain = ambiguousRef.current;
      const count =
        uncertain?.count ?? (method === "credit_card" ? installments : 1);
      if (
        !hasSamePaymentTerms(currentStatus, fresh) ||
        !fresh.collection.methods.includes(method) ||
        (method === "credit_card" &&
          !fresh.collection.card_installments.includes(count))
      ) {
        showReview();
        return;
      }
      const amount = fresh.intent.remaining_agorot;
      const selector = `${method}:${count}:${amount}`;
      if (
        uncertain &&
        (uncertain.intentId !== intentId ||
          uncertain.method !== method ||
          uncertain.amount !== amount ||
          uncertain.revision !== fresh.intent.revision ||
          uncertain.selector !== selector)
      ) {
        setError(
          he
            ? "קיים ניסיון שלא הוכרע. יש לבדוק את אותו תשלום לפני שינוי אמצעי או סכום."
            : "An unresolved request exists. Reconcile that same payment before changing its method or amount.",
        );
        return;
      }
      const storageKey = `miro.payment.keys.${intentId}`;
      try {
        const saved: unknown = JSON.parse(
          sessionStorage.getItem(storageKey) ?? "{}",
        );
        if (saved && typeof saved === "object" && !Array.isArray(saved))
          for (const [key, value] of Object.entries(saved))
            if (typeof value === "string" && UUID_PATTERN.test(value))
              keys.current[key] ??= value;
      } catch {
        /* in-memory fallback */
      }
      const previous = fresh.attempts.find(
        (attempt) => attempt.idempotency_key === keys.current[selector],
      );
      if (
        !uncertain &&
        previous &&
        ["declined", "voided"].includes(previous.state)
      )
        delete keys.current[selector];
      const freshKey = !uncertain && !keys.current[selector];
      keys.current[selector] =
        uncertain?.key ?? keys.current[selector] ?? crypto.randomUUID();
      const leg: AmbiguousLeg = {
        intentId,
        method,
        count,
        amount,
        revision: fresh.intent.revision,
        selector,
        key: keys.current[selector],
      };
      ambiguousRef.current = leg;
      setAmbiguousLeg(leg);
      verifiedRef.current = false;
      setVerified(false);
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(keys.current));
        sessionStorage.setItem(`${storageKey}.uncertain`, JSON.stringify(leg));
      } catch {
        /* in-memory fallback */
      }
      const response = await fetch("/api/commerce/attempts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intent_id: intentId,
          expected_intent_revision: fresh.intent.revision,
          expected_policy_revision: fresh.collection.revision ?? undefined,
          method,
          installments: count,
          amount_agorot: amount,
          locale,
          idempotency_key: leg.key,
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        redirect_url?: string;
        code?: string;
      } | null;
      if (contextRef.current.generation !== generation) return;
      if (
        freshKey &&
        !response.ok &&
        data?.code &&
        [
          "checkout_review_required",
          "online_checkout_unavailable",
          "payment_method_unavailable",
          "installments_unavailable",
        ].includes(data.code)
      ) {
        // These rejections precede the financial write. A key already used in
        // an earlier request still requires normal reconciliation.
        clearAmbiguity();
        delete keys.current[selector];
        try {
          sessionStorage.setItem(storageKey, JSON.stringify(keys.current));
        } catch {
          // The in-memory key is already cleared.
        }
        const updated = await load();
        if (updated && contextRef.current.generation === generation)
          showReview();
        return;
      }
      if (!response.ok || !data?.redirect_url) throw new Error("unknown");
      const redirect = new URL(data.redirect_url, window.location.origin);
      if (
        redirect.protocol !== "https:" &&
        !(
          redirect.protocol === "http:" &&
          redirect.origin === window.location.origin
        )
      )
        throw new Error("invalid_redirect");
      window.location.assign(redirect.href);
    } catch {
      if (contextRef.current.generation === generation) {
        setError(
          he
            ? "לא התקבלה תוצאת חיוב ודאית. בדקו את המצב לפני ניסיון נוסף."
            : "No definite payment outcome was returned. Check status before another attempt.",
        );
        await load();
      }
    } finally {
      if (contextRef.current.generation === generation) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  }

  const methods = currentStatus?.collection.methods ?? [];
  const cardCounts = currentStatus?.collection.card_installments ?? [];
  const preferredMethod = ambiguousLeg?.method ?? selection;
  const method =
    preferredMethod === "credit_card" || preferredMethod === "bit"
      ? methods.includes(preferredMethod)
        ? preferredMethod
        : undefined
      : methods[0];
  const count = ambiguousLeg?.count ?? installments;
  const validCount = method !== "credit_card" || cardCounts.includes(count);
  const canChoose = currentStatus && isPaymentPageCollectable(currentStatus);
  const confirmed = currentStatus?.intent.status === "paid";
  const checking = currentStatus && unresolved;
  const expired =
    currentStatus?.intent.read_only_expired ||
    currentStatus?.intent.status === "expired";
  const cancelled = currentStatus?.intent.status === "cancelled";
  const needsReview =
    currentStatus?.intent.status === "exception" ||
    currentStatus?.attempts.some(
      ({ state }) =>
        !RESOLVED_STATES.has(state) &&
        !["created", "pending", "authorized"].includes(state),
    );
  const outcome = confirmed
    ? he
      ? "התשלום אושר"
      : "Payment confirmed"
    : needsReview
      ? he
        ? "לא הצלחנו לאמת את התוצאה. אין לשלם שוב."
        : "We could not confirm the result. Please do not pay again."
      : checking
        ? he
          ? "התשלום בבדיקה. אין לשלם שוב."
          : "Checking your payment. Please do not pay again."
        : cancelled
          ? he
            ? "הבקשה בוטלה"
            : "Request cancelled"
          : expired
            ? he
              ? "תוקף בקשת התשלום פג"
              : "Payment request expired"
            : he
              ? "התשלום המקוון אינו זמין"
              : "Online payment unavailable";
  const fallback = currentStatus && !canChoose && !confirmed;
  return (
    <section className={styles.page} dir={he ? "rtl" : "ltr"}>
      <div className={styles.layout}>
        {currentStatus?.collection.test_mode ? (
          <p className={styles.testBanner}>
            <strong>
              {he ? "בדיקה בלבד · ללא חיוב" : "Test only · No charge"}
            </strong>
            <span>
              {currentStatus.collection.test_mode === "mock"
                ? he
                  ? "הדמיה מקומית"
                  : "Local simulation"
                : he
                  ? "סביבת הבדיקה של ספק התשלום"
                  : "Payment provider sandbox"}
            </span>
          </p>
        ) : null}
        <h1>
          {enhanced ? <LockKeyhole size={22} aria-hidden="true" /> : null}
          {he ? "תשלום מאובטח" : "Secure payment"}
        </h1>
        <div
          role="status"
          className={fallback || submitting ? styles.announcement : undefined}
        >
          {submitting
            ? he
              ? "עמוד התשלום המאובטח נפתח…"
              : "Opening secure payment…"
            : loading && !currentStatus
              ? he
                ? "מצב התשלום בבדיקה…"
                : "Checking payment status…"
              : fallback || confirmed
                ? outcome
                : null}
        </div>
        {error ? (
          <p ref={alertRef} role="alert" tabIndex={-1} className={styles.error}>
            {error}
          </p>
        ) : null}
        <div className={styles.panels} data-summary={Boolean(currentStatus)}>
          {currentStatus ? (
            <PaymentSummary
              status={currentStatus}
              locale={locale}
              showBalance={Boolean(canChoose || checking)}
            />
          ) : null}
          <section
            className={styles.panel}
            aria-busy={loading && !currentStatus}
            aria-label={he ? "אפשרויות תשלום" : "Payment options"}
          >
            {linkToken ? (
              <button
                type="button"
                className={styles.primary}
                disabled={submitting}
                onClick={() => void claimLink()}
              >
                {he ? "פתיחת בקשת התשלום" : "Open payment request"}
              </button>
            ) : null}
            {confirmed && currentStatus ? (
              <p>
                {he ? "הזמנה" : "Order"}{" "}
                <bdi dir="ltr">{currentStatus.intent.order_number}</bdi>
              </p>
            ) : null}
            {fallback && !checking ? (
              <p>
                {he
                  ? "אפשר לפנות למירו לקבלת עזרה בהשלמת ההזמנה."
                  : "Contact MIRO for help with this order."}
              </p>
            ) : null}
            {canChoose ? (
              <>
                {ambiguousLeg ? (
                  <p className={styles.warning}>
                    {he
                      ? "הבקשה הקודמת טרם אומתה. בדקו את המצב לפני שינוי התשלום."
                      : "The previous request is unresolved. Check its status before changing the payment."}
                  </p>
                ) : null}
                <fieldset
                  className={styles.methods}
                  disabled={submitting || Boolean(ambiguousLeg)}
                >
                  <legend>
                    {he ? "בחירת אמצעי תשלום" : "Choose a payment method"}
                  </legend>
                  {methods.map((entry) => {
                    const Icon =
                      entry === "credit_card" ? CreditCard : Smartphone;
                    return (
                      <label key={entry} className={styles.method}>
                        <Icon aria-hidden="true" size={22} />
                        <bdi>
                          {entry === "bit"
                            ? "bit"
                            : he
                              ? "כרטיס אשראי"
                              : "Credit card"}
                        </bdi>
                        <input
                          type="radio"
                          name="payment-method"
                          value={entry}
                          checked={method === entry}
                          onChange={() => {
                            setSelection(entry);
                            setInstallments(1);
                          }}
                        />
                      </label>
                    );
                  })}
                </fieldset>
                {method === "credit_card" && cardCounts.length > 1 ? (
                  <label className={styles.terms}>
                    <span>{he ? "מספר תשלומים" : "Installments"}</span>
                    <select
                      value={validCount ? count : ""}
                      disabled={submitting || Boolean(ambiguousLeg)}
                      onChange={(event) =>
                        setInstallments(Number(event.target.value))
                      }
                    >
                      {!validCount ? (
                        <option value="" disabled>
                          {he
                            ? "בחירת מספר תשלומים"
                            : "Choose installment count"}
                        </option>
                      ) : null}
                      {cardCounts.map((entry) => (
                        <option key={entry} value={entry}>
                          {entry === 1
                            ? he
                              ? "תשלום אחד"
                              : "Single payment"
                            : entry}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {method ? (
                  <button
                    type="button"
                    className={styles.primary}
                    disabled={newPaymentBlocked || submitting || !validCount}
                    onClick={() => void start(method)}
                  >
                    <LockKeyhole aria-hidden="true" size={20} />
                    <span>
                      {he ? "המשך ל־" : "Continue to "}
                      <bdi>{currentStatus.collection.provider}</bdi>
                      {" · "}
                      <bdi dir="ltr">
                        {formatAgorot(
                          currentStatus.intent.remaining_agorot,
                          locale,
                        )}
                      </bdi>
                    </span>
                  </button>
                ) : null}
                <p className={styles.hint}>
                  {he
                    ? "אישור התשלום מתבצע באתר של ספק התשלום."
                    : "You’ll confirm payment on the provider’s page."}
                </p>
              </>
            ) : null}
            <div className={styles.actions}>
              {!confirmed && !linkToken ? (
                <button
                  type="button"
                  onClick={() => void load()}
                  disabled={submitting}
                >
                  {enhanced ? <RefreshCw size={16} aria-hidden="true" /> : null}
                  {he ? "בדיקת מצב" : "Check status"}
                </button>
              ) : null}
              <Link href={`/${locale}/contact`}>
                {enhanced ? (
                  <MessageSquareText size={16} aria-hidden="true" />
                ) : null}
                {he ? "יצירת קשר עם מירו" : "Contact MIRO"}
              </Link>
              {currentStatus?.resume_pos_url === "/admin/pos" ? (
                <Link href={`/${locale}/admin/pos?resume=1`}>
                  {enhanced ? <Store size={16} aria-hidden="true" /> : null}
                  {he
                    ? "חזרה לקופה ובדיקת המכירה"
                    : "Return to POS and check sale"}
                </Link>
              ) : (
                <Link href={`/${locale}/store`}>
                  {enhanced ? <Store size={16} aria-hidden="true" /> : null}
                  {he ? "חזרה לחנות" : "Back to store"}
                </Link>
              )}
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
