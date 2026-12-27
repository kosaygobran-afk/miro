"use client";

import { FormEvent, useEffect, useId, useRef, useState } from "react";
import { useAnimationSettings } from "@/components/motion/animation-provider";
import Link from "@/components/motion/motion-link";
import { RevealImage as Image } from "@/components/ui/reveal-image";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  LockKeyhole,
  Pencil,
  ReceiptText,
  Send,
  ShoppingBag,
  Store,
  Truck,
  UserRound,
} from "lucide-react";
import { useCart } from "@/features/cart/cart-context";
import { cartCopy } from "@/features/cart/cart-copy";
import { withLocale } from "@/lib/i18n";
import { isAllowedProductImageSource } from "@/lib/catalog/product-image-source";
import { CartSkeleton } from "./cart-skeleton";
import {
  cartLineId,
  cartUnitTotal,
  checkoutCartLines,
  checkoutRequestCart,
  MAX_CHECKOUT_LINES,
  formatCartPrice as formatPrice,
} from "./cart-items";

type CheckoutFields = {
  name: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  notes: string;
  company: string;
};

const initialFields: CheckoutFields = {
  name: "",
  email: "",
  phone: "",
  address: "",
  city: "",
  postalCode: "",
  notes: "",
  company: "",
};

function RequestReference({
  reference,
  he,
}: {
  reference: string;
  he: boolean;
}) {
  const [feedback, setFeedback] = useState<"copied" | "manual" | null>(null);
  async function copyReference() {
    try {
      await navigator.clipboard.writeText(reference);
      setFeedback("copied");
    } catch {
      setFeedback("manual");
    }
  }
  return (
    <div className="sf-request-reference">
      <p>
        {he ? "מספר פנייה" : "Request reference"}
        <bdi dir="ltr">{reference}</bdi>
      </p>
      <button
        type="button"
        className="miro-button miro-button-secondary"
        onClick={copyReference}
      >
        {feedback === "copied" ? (
          <Check size={16} aria-hidden="true" />
        ) : (
          <Copy size={16} aria-hidden="true" />
        )}
        <span role="status">
          {feedback === "copied"
            ? he
              ? "הועתק"
              : "Copied"
            : he
              ? "העתקת המספר"
              : "Copy reference"}
        </span>
      </button>
      {feedback === "manual" ? (
        <p role="status">
          {he
            ? "בחרו את מספר הפנייה והעתיקו אותו ידנית."
            : "Select the reference and copy it manually."}
        </p>
      ) : null}
    </div>
  );
}

type OnlineSelection = {
  key: string;
  revision: number;
  items: {
    variant_id: string;
    quantity: number;
    line_id?: string;
    offer_id?: string;
    parent_line_id?: string;
    offer_revision?: number;
  }[];
};

async function readOnlineSelection(
  locale: "he" | "en",
  items: ReturnType<typeof checkoutCartLines>,
  key: string,
  signal?: AbortSignal,
): Promise<OnlineSelection | null> {
  const response = await fetch("/api/commerce/eligibility", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ locale, items }),
    signal,
  });
  if (!response.ok) throw new Error("Checkout eligibility unavailable");
  const result = await response.json();
  if (result.eligible === false) return null;
  if (
    result.eligible !== true ||
    !Number.isSafeInteger(result.policy_revision) ||
    result.policy_revision < 0 ||
    !Array.isArray(result.items) ||
    result.items.length === 0
  )
    throw new Error("Checkout eligibility unavailable");
  return { key, items: result.items, revision: result.policy_revision };
}

export function CheckoutPageClient({ locale }: { locale: "he" | "en" }) {
  const { items, subtotal, hydrated, clearCart, account, saving, syncIssue } =
    useCart();
  const copy = cartCopy[locale];
  const he = locale === "he";
  const enhanced = useAnimationSettings().appearanceVersion === "2";
  const formId = useId();
  const owner = account?.id ?? null;
  const [draft, setDraft] = useState<{
    owner: string | null;
    changes: Partial<CheckoutFields>;
  }>({ owner, changes: {} });
  const fields = {
    ...initialFields,
    ...account?.contact,
    ...(draft.owner === owner ? draft.changes : {}),
  };
  const [fulfillment, setFulfillment] = useState<"delivery" | "pickup">(
    "delivery",
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ requestId: string | null } | null>(
    null,
  );
  const inFlight = useRef(false);
  const eligibilityKey = JSON.stringify([
    owner,
    locale,
    fulfillment,
    checkoutCartLines(items),
  ]);
  const lineLimitExceeded =
    checkoutCartLines(items).length > MAX_CHECKOUT_LINES;
  const [onlineSelection, setOnlineSelection] =
    useState<OnlineSelection | null>(null);
  const selectedCheckout =
    fulfillment === "delivery" && onlineSelection?.key === eligibilityKey
      ? onlineSelection
      : null;
  const onlineItems = selectedCheckout?.items ?? null;
  const paymentKey = useRef<string | null>(null);
  const requestAttempt = useRef<{
    key: string;
    payload: string;
    owner: string | null;
  } | null>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const MethodIcon = fulfillment === "delivery" ? Truck : Store;
  const SubmitIcon = onlineItems ? LockKeyhole : Send;
  const emailValid = /^\S+@\S+\.\S+$/.test(fields.email.trim());

  function validationProps(name: keyof CheckoutFields) {
    if (!enhanced) return {};
    const invalid =
      (error === copy.requiredError && !fields[name].trim()) ||
      (error === copy.emailError && name === "email" && !emailValid);
    return invalid
      ? { "aria-invalid": true, "aria-describedby": `${formId}-error` }
      : {};
  }

  useEffect(() => {
    if (
      !hydrated ||
      !items.length ||
      lineLimitExceeded ||
      fulfillment === "pickup"
    )
      return;
    const controller = new AbortController();
    void readOnlineSelection(
      locale,
      checkoutCartLines(items),
      eligibilityKey,
      controller.signal,
    )
      .then((selection) => {
        if (!controller.signal.aborted) setOnlineSelection(selection);
      })
      .catch(() => {
        if (!controller.signal.aborted) setOnlineSelection(null);
      });
    return () => controller.abort();
  }, [hydrated, items, eligibilityKey, locale, lineLimitExceeded, fulfillment]);

  function setField(name: keyof CheckoutFields, value: string) {
    setDraft((current) => ({
      owner,
      changes: {
        ...(current.owner === owner ? current.changes : {}),
        [name]: value,
      },
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || saving || items.length === 0) return;
    if (lineLimitExceeded) {
      setError(copy.tooManyLines);
      requestAnimationFrame(() => statusRef.current?.focus());
      return;
    }

    const required = [
      fields.name,
      fields.email,
      fields.phone,
      ...(fulfillment === "delivery" ? [fields.address, fields.city] : []),
    ];
    if (required.some((value) => !value.trim())) {
      setError(copy.requiredError);
      requestAnimationFrame(() => statusRef.current?.focus());
      return;
    }
    if (!emailValid) {
      setError(copy.emailError);
      requestAnimationFrame(() => statusRef.current?.focus());
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      if (selectedCheckout) {
        paymentKey.current ??= crypto.randomUUID();
        const response = await fetch("/api/commerce/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            locale,
            idempotency_key: paymentKey.current,
            items: selectedCheckout.items,
            expected_policy_revision: selectedCheckout.revision,
            expected_owner: owner,
            customer_snapshot: {
              name: fields.name.trim(),
              email: fields.email.trim(),
              phone: fields.phone.trim(),
              address: [fields.address, fields.city, fields.postalCode]
                .filter(Boolean)
                .join(", "),
            },
          }),
        });
        const result = await response.json();
        if (
          response.status === 409 &&
          result.code === "checkout_account_changed"
        )
          throw new Error(
            locale === "he"
              ? "החשבון השתנה. רעננו את העמוד ובדקו את הסל לפני השליחה."
              : "Your account changed. Refresh this page and review your cart before submitting.",
          );
        if (
          (response.status === 503 &&
            result.code === "online_checkout_unavailable") ||
          (response.status === 409 &&
            result.code === "checkout_review_required")
        ) {
          // The server rejected this operation before creating a reservation.
          // Update the available action and wait for another explicit submit.
          const updated =
            response.status === 503
              ? null
              : await readOnlineSelection(
                  locale,
                  checkoutCartLines(items),
                  eligibilityKey,
                ).catch(() => undefined);
          if (updated !== undefined) {
            setOnlineSelection((current) =>
              current === selectedCheckout ? updated : current,
            );
            throw new Error(
              updated
                ? locale === "he"
                  ? "אפשרויות התשלום השתנו. יש לעיין בפרטים המעודכנים לפני המשך."
                  : "Payment options changed. Review the updated checkout before continuing."
                : locale === "he"
                  ? "התשלום המקוון אינו זמין כרגע. אפשר לשלוח בקשת הזמנה."
                  : "Online payment is currently unavailable. You can send a checkout request.",
            );
          }
        }
        if (!response.ok || typeof result.next_url !== "string")
          throw new Error(
            locale === "he"
              ? "לא ניתן להכין תשלום. בדקו את המצב לפני ניסיון נוסף."
              : "Payment could not be prepared. Check its status before trying again.",
          );
        window.location.assign(result.next_url);
        return;
      }
      const submission = {
        name: fields.name,
        email: fields.email,
        phone: fields.phone,
        message:
          fields.notes.trim() ||
          (locale === "he"
            ? `בקשת הזמנה עבור ${items.length} מוצרים`
            : `Checkout request for ${items.length} products`),
        locale,
        source: "checkout_page",
        expectedOwner: owner,
        company: fields.company,
        cart: checkoutRequestCart(items),
        fulfillment,
        ...(fulfillment === "delivery"
          ? {
              shipping: {
                address: fields.address,
                city: fields.city,
                postalCode: fields.postalCode,
              },
            }
          : {}),
      };
      const payload = JSON.stringify(submission);
      if (
        requestAttempt.current?.payload !== payload ||
        requestAttempt.current.owner !== owner
      ) {
        requestAttempt.current = { key: crypto.randomUUID(), payload, owner };
      }
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...submission,
          submissionId: requestAttempt.current.key,
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
        requestId?: string;
      } | null;
      if (
        !response.ok ||
        body?.ok !== true ||
        typeof body.requestId !== "string"
      ) {
        throw new Error(body?.message || copy.unavailable);
      }
      clearCart(items, owner);
      setReceipt({ requestId: body.requestId });
      requestAnimationFrame(() => statusRef.current?.focus());
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : copy.unavailable,
      );
      requestAnimationFrame(() => statusRef.current?.focus());
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  if (!hydrated) {
    return syncIssue ? null : <CartSkeleton locale={locale} checkout />;
  }

  if (receipt) {
    return (
      <div className="sf-checkout-page">
        <div
          className="miro-container sf-checkout-success"
          ref={statusRef}
          tabIndex={-1}
        >
          <CheckCircle2 size={44} aria-hidden="true" />
          <h1>{copy.successTitle}</h1>
          <p>{copy.successText}</p>
          {receipt.requestId && enhanced ? (
            <RequestReference reference={receipt.requestId} he={he} />
          ) : receipt.requestId ? (
            <p className="break-all">
              {locale === "he" ? "מספר פנייה" : "Request reference"}{" "}
              <bdi>{receipt.requestId}</bdi>
            </p>
          ) : null}
          <Link
            href={withLocale(locale, enhanced ? "store" : "")}
            className="miro-button miro-button-primary"
          >
            {copy.backToStore}
            {enhanced ? (
              <ArrowRight
                className="sf-shopping-arrow"
                size={17}
                aria-hidden="true"
              />
            ) : null}
          </Link>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="sf-checkout-page">
        <div className="miro-container sf-cart-empty">
          <ShoppingBag size={38} aria-hidden="true" />
          <h1>{copy.emptyTitle}</h1>
          <p>{copy.emptyText}</p>
          <Link
            href={withLocale(locale, enhanced ? "store" : "")}
            className="miro-button miro-button-primary"
          >
            {copy.browse}
            {enhanced ? (
              <ArrowRight
                className="sf-shopping-arrow"
                size={17}
                aria-hidden="true"
              />
            ) : null}
          </Link>
        </div>
      </div>
    );
  }

  const guestNote = !account ? (
    <p className="sf-checkout-guest">
      {he ? "אפשר להמשיך כאורחים או " : "You can continue as a guest or "}
      <Link
        href={withLocale(locale, "login?next=checkout")}
        className="miro-inline-link"
      >
        {he ? "להתחבר ולהמשיך בקופה" : "sign in and return to checkout"}
      </Link>
    </p>
  ) : null;

  return (
    <div className="sf-checkout-page">
      <div className="miro-container">
        <header className="sf-cart-heading" data-headline-group>
          <span
            className="sf-cart-heading-icon"
            aria-hidden="true"
            data-headline-icon
          >
            <ShoppingBag size={24} />
          </span>
          <div>
            <h1>
              {onlineItems
                ? locale === "he"
                  ? "קופה"
                  : "Checkout"
                : copy.checkoutTitle}
            </h1>
            {!onlineItems ? (
              <p>
                {enhanced
                  ? he
                    ? "נבדוק את המלאי בשליחה וניצור איתכם קשר לאישור הזמינות והמחיר הסופי."
                    : "We’ll check stock when you submit and contact you to confirm availability and the final price."
                  : copy.checkoutIntro}
              </p>
            ) : null}
            {!enhanced ? guestNote : null}
            {onlineItems ? (
              <p>
                {locale === "he"
                  ? "המוצרים מתאימים לתשלום מקוון. הסכום והמלאי ייבדקו שוב לפני חיוב."
                  : "These items support online payment. Price and stock are checked again before collection."}
              </p>
            ) : null}
          </div>
          {enhanced ? guestNote : null}
        </header>

        {lineLimitExceeded ? (
          <p className="sf-cart-limit-note" role="status">
            {copy.tooManyLines}
          </p>
        ) : null}

        <div className="sf-checkout-layout sf-checkout-layout--review">
          <form
            id={formId}
            className="sf-checkout-form"
            onSubmit={handleSubmit}
            noValidate
          >
            {error ? (
              <div
                ref={statusRef}
                tabIndex={-1}
                id={`${formId}-error`}
                className="sf-checkout-error"
                role="alert"
              >
                {error}
              </div>
            ) : null}

            <fieldset disabled={submitting}>
              <legend>
                {enhanced ? <UserRound size={18} aria-hidden="true" /> : null}
                {copy.contact}
              </legend>
              <div className="sf-checkout-fields">
                <label>
                  <span>{copy.name}</span>
                  <input
                    className="miro-input"
                    autoComplete="name"
                    {...validationProps("name")}
                    maxLength={120}
                    required
                    value={fields.name}
                    onChange={(event) => setField("name", event.target.value)}
                  />
                </label>
                <label>
                  <span>{copy.email}</span>
                  <input
                    className="miro-input"
                    type="email"
                    autoComplete="email"
                    {...validationProps("email")}
                    maxLength={254}
                    required
                    value={fields.email}
                    onChange={(event) => setField("email", event.target.value)}
                  />
                </label>
                <label>
                  <span>{copy.phone}</span>
                  <input
                    className="miro-input"
                    type="tel"
                    autoComplete="tel"
                    {...validationProps("phone")}
                    maxLength={30}
                    required
                    value={fields.phone}
                    onChange={(event) => setField("phone", event.target.value)}
                  />
                </label>
              </div>
            </fieldset>

            <fieldset className="sf-checkout-fulfillment" disabled={submitting}>
              <legend>
                {enhanced ? <MethodIcon size={18} aria-hidden="true" /> : null}
                {copy.fulfillment}
              </legend>
              <div className="sf-checkout-fields">
                <label className="sf-checkout-wide sf-checkout-delivery-choice">
                  <span>{copy.fulfillmentMethod}</span>
                  <span className="sf-checkout-method">
                    <select
                      className="miro-input"
                      value={fulfillment}
                      onChange={(event) =>
                        setFulfillment(
                          event.target.value === "pickup"
                            ? "pickup"
                            : "delivery",
                        )
                      }
                    >
                      <option value="delivery">{copy.delivery}</option>
                      <option value="pickup">{copy.pickup}</option>
                    </select>
                    <ChevronDown size={16} aria-hidden="true" />
                  </span>
                </label>
                {fulfillment === "delivery" ? (
                  <>
                    <label className="sf-checkout-wide sf-checkout-street">
                      <span>{copy.address}</span>
                      <input
                        className="miro-input"
                        autoComplete="street-address"
                        {...validationProps("address")}
                        maxLength={240}
                        required
                        value={fields.address}
                        onChange={(event) =>
                          setField("address", event.target.value)
                        }
                      />
                    </label>
                    <label>
                      <span>{copy.city}</span>
                      <input
                        className="miro-input"
                        autoComplete="address-level2"
                        {...validationProps("city")}
                        maxLength={120}
                        required
                        value={fields.city}
                        onChange={(event) =>
                          setField("city", event.target.value)
                        }
                      />
                    </label>
                    <label>
                      <span>
                        {copy.postalCode}
                        {enhanced ? (
                          <span className="sf-checkout-optional">
                            {he ? " (לא חובה)" : " (optional)"}
                          </span>
                        ) : null}
                      </span>
                      <input
                        className="miro-input"
                        autoComplete="postal-code"
                        maxLength={20}
                        value={fields.postalCode}
                        onChange={(event) =>
                          setField("postalCode", event.target.value)
                        }
                      />
                    </label>
                  </>
                ) : (
                  <p className="sf-checkout-wide">{copy.pickupNote}</p>
                )}
                {!onlineItems ? (
                  <label className="sf-checkout-wide">
                    <span>{copy.notes}</span>
                    <textarea
                      className="miro-input"
                      maxLength={1000}
                      value={fields.notes}
                      onChange={(event) =>
                        setField("notes", event.target.value)
                      }
                    />
                  </label>
                ) : null}
              </div>
            </fieldset>

            <div className="sf-checkout-honeypot" aria-hidden="true">
              <label>
                Company
                <input
                  tabIndex={-1}
                  autoComplete="off"
                  value={fields.company}
                  onChange={(event) => setField("company", event.target.value)}
                />
              </label>
            </div>
          </form>

          <aside className="sf-checkout-summary">
            {enhanced ? (
              <div className="sf-checkout-review-heading">
                <h2>
                  <ReceiptText size={19} aria-hidden="true" />
                  {copy.summary}
                </h2>
                <Link href={withLocale(locale, "cart")}>
                  <Pencil size={15} aria-hidden="true" />
                  {he ? "עריכת הסל" : "Edit cart"}
                </Link>
              </div>
            ) : (
              <h2>{copy.summary}</h2>
            )}
            <ul>
              {items.map((item, index) => (
                <li key={cartLineId(item)}>
                  {enhanced ? (
                    <span className="sf-checkout-thumbnail" aria-hidden="true">
                      {isAllowedProductImageSource(item.imageUrl) ? (
                        <Image
                          src={item.imageUrl}
                          loading={index < 3 ? "eager" : "lazy"}
                          alt=""
                          fill
                          sizes="44px"
                          className="sf-cart-item-image"
                          unoptimized={item.imageUrl
                            .toLowerCase()
                            .includes(".svg")}
                        />
                      ) : (
                        <ShoppingBag size={20} />
                      )}
                    </span>
                  ) : null}
                  <span>
                    <bdi>{item.name}</bdi>{" "}
                    <bdi dir="ltr" className="sf-checkout-quantity">
                      × {item.quantity}
                    </bdi>
                    {item.optionalOffers?.map((offer) => (
                      <small className="sf-checkout-option" key={offer.id}>
                        + {offer.label || offer.name}:{" "}
                        {formatPrice(offer.unitPrice, locale, "—")} ×{" "}
                        {item.quantity}
                      </small>
                    ))}
                  </span>
                  <strong>
                    <bdi>
                      {formatPrice(
                        cartUnitTotal(item) * item.quantity,
                        locale,
                        "—",
                      )}
                    </bdi>
                  </strong>
                </li>
              ))}
            </ul>
            <div className="sf-checkout-total">
              <span>{copy.subtotal}</span>
              <strong>
                <bdi>{formatPrice(subtotal, locale, "—")}</bdi>
              </strong>
            </div>
            {enhanced ? (
              <p className="sf-checkout-fulfillment-note">
                <MethodIcon size={17} aria-hidden="true" />
                {fulfillment === "pickup"
                  ? copy.pickupNote
                  : he
                    ? "דמי משלוח, אם יחולו, ייכללו במחיר הסופי שיאושר."
                    : "The confirmed total will include any delivery charges."}
              </p>
            ) : (
              <p>{copy.estimateNote}</p>
            )}
          </aside>
          <div className="sf-checkout-actions">
            <button
              type="submit"
              form={formId}
              className="miro-button miro-button-primary sf-checkout-submit"
              disabled={submitting || saving || lineLimitExceeded}
            >
              {enhanced ? <SubmitIcon size={17} aria-hidden="true" /> : null}
              {submitting
                ? copy.submitting
                : onlineItems
                  ? locale === "he"
                    ? "מעבר לבדיקת התשלום"
                    : "Review secure payment"
                  : copy.submit}
            </button>
            {!onlineItems ? (
              <p className="sf-checkout-payment-note">
                <LockKeyhole size={16} aria-hidden="true" />
                {copy.noPayment}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
