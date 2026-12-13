"use client";

import { useEffect, useRef } from "react";
import { formatAgorot } from "@/lib/commerce/money";
import type { CheckoutStatus } from "./payment-page-client";
import styles from "./payment.module.css";

export function PaymentSummary({
  status,
  locale,
  showBalance,
}: {
  status: CheckoutStatus;
  locale: "he" | "en";
  showBalance: boolean;
}) {
  const { intent, items } = status;
  const he = locale === "he";
  const paid = intent.status === "paid";
  const partial = showBalance && intent.remaining_agorot < intent.total_agorot;
  const money = (amount: number) => (
    <bdi dir="ltr">{formatAgorot(amount, locale)}</bdi>
  );
  const quantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const panel = useRef<HTMLElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const disclosureChanged = useRef(false);
  useEffect(() => {
    const width = panel.current?.closest(`.${styles.layout}`)?.clientWidth;
    if (width && width >= 960 && details.current && !disclosureChanged.current)
      details.current.open = true;
  }, []);

  return (
    <section
      ref={panel}
      className={styles.panel}
      aria-labelledby="payment-summary-title"
    >
      <h2 id="payment-summary-title">
        {paid
          ? he
            ? "סכום ששולם"
            : "Amount paid"
          : partial
            ? he
              ? "יתרה לתשלום"
              : "Remaining balance"
            : showBalance
              ? he
                ? "סכום לתשלום"
                : "Amount due"
              : he
                ? "סכום ההזמנה"
                : "Order total"}
      </h2>
      <p className={styles.amount}>
        {money(
          showBalance && !paid ? intent.remaining_agorot : intent.total_agorot,
        )}
      </p>
      <dl className={styles.totals}>
        {partial ? (
          <div>
            <dt>{he ? "כבר שולם" : "Already paid"}</dt>
            <dd>{money(intent.total_agorot - intent.remaining_agorot)}</dd>
          </div>
        ) : null}
        {partial ? (
          <div>
            <dt>{he ? "סכום ההזמנה" : "Order total"}</dt>
            <dd>{money(intent.total_agorot)}</dd>
          </div>
        ) : null}
        <div>
          <dt>{he ? "מע״מ כלול" : "Included VAT"}</dt>
          <dd>{money(intent.vat_agorot)}</dd>
        </div>
        {intent.discount_agorot > 0 ? (
          <div>
            <dt>{he ? "הנחה כלולה" : "Included discount"}</dt>
            <dd>{money(intent.discount_agorot)}</dd>
          </div>
        ) : null}
      </dl>
      {!paid ? (
        <p className={styles.hint}>
          {he ? "תוקף השמירה" : "Reservation expires"}{" "}
          <bdi>
            <time dateTime={intent.expires_at}>
              {new Intl.DateTimeFormat(he ? "he-IL" : "en-IL", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "Asia/Jerusalem",
              }).format(new Date(intent.expires_at))}
            </time>
          </bdi>{" "}
          {he ? "(שעון ישראל)" : "(Israel time)"}
        </p>
      ) : null}
      {items.length ? (
        <details ref={details} className={styles.details}>
          <summary
            onClick={() => {
              disclosureChanged.current = true;
            }}
          >
            {he ? "פרטי ההזמנה" : "Order details"} · <bdi>{quantity}</bdi>{" "}
            {he
              ? quantity === 1
                ? "פריט"
                : "פריטים"
              : quantity === 1
                ? "item"
                : "items"}
          </summary>
          <ul className={styles.items}>
            {items.map((item) => (
              <li key={item.line_no}>
                <div>
                  <bdi>
                    {(he
                      ? (item.product_name_he ?? item.product_name_en)
                      : (item.product_name_en ?? item.product_name_he)) ??
                      (he ? "פריט" : "Item")}
                  </bdi>
                  {" × "}
                  <bdi>{item.quantity}</bdi>
                  {item.sku_snapshot ? (
                    <small>
                      <bdi dir="ltr">{item.sku_snapshot}</bdi>
                    </small>
                  ) : null}
                  {item.discount_agorot > 0 ? (
                    <small>
                      {he ? "הנחה כלולה" : "Included discount"}{" "}
                      {money(item.discount_agorot)}
                    </small>
                  ) : null}
                </div>
                <span>{money(item.gross_agorot)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
