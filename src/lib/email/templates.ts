import type { Locale } from "@/lib/i18n";

export type TransactionalEmail =
  | {
      kind: "enquiry_received";
      locale: Locale;
      data: { name: string; reference: string };
    }
  | {
      kind: "checkout_recorded";
      locale: Locale;
      data: {
        name: string;
        reference: string;
        totalMinor: number;
        currency: string;
      };
    }
  | {
      kind: "password_changed";
      locale: Locale;
      data: { name: string; changedAt: string };
    };

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

const copy = {
  en: {
    enquiry: {
      subject: "We received your enquiry — MIRO",
      title: "Your enquiry was received",
      body: (name: string, reference: string) =>
        `Hello ${name}, we recorded your enquiry (${reference}). A team member will review it. This message does not confirm a price, stock or delivery date.`,
      note: "If you did not send this enquiry, reply to this message so we can review it.",
    },
    checkout: {
      subject: "Your order was recorded — MIRO",
      title: "Your order was recorded",
      body: (name: string, reference: string, total: string) =>
        `Hello ${name}, we recorded order ${reference} for ${total}. The order is not a completed online payment unless the payment step confirms it.`,
      note: "Keep this reference for any question about the order.",
    },
    password: {
      subject: "Your MIRO account password changed",
      title: "Your account password changed",
      body: (name: string, changedAt: string) =>
        `Hello ${name}, the password for your MIRO account changed on ${changedAt}.`,
      note: "If you did not make this change, contact MIRO immediately through the website contact page.",
    },
  },
  he: {
    enquiry: {
      subject: "קיבלנו את הפנייה שלך — MIRO",
      title: "הפנייה שלך התקבלה",
      body: (name: string, reference: string) =>
        `שלום ${name}, רשמנו את הפנייה שלך (${reference}). איש צוות יבדוק אותה. הודעה זו אינה מאשרת מחיר, מלאי או מועד אספקה.`,
      note: "אם לא שלחת את הפנייה, השב להודעה זו כדי שנוכל לבדוק אותה.",
    },
    checkout: {
      subject: "ההזמנה שלך נרשמה — MIRO",
      title: "ההזמנה שלך נרשמה",
      body: (name: string, reference: string, total: string) =>
        `שלום ${name}, רשמנו את ההזמנה ${reference} בסך ${total}. ההזמנה אינה תשלום מקוון שהושלם אלא אם שלב התשלום אישר זאת.`,
      note: "שמור את מספר ההזמנה לכל שאלה בנוגע להזמנה.",
    },
    password: {
      subject: "סיסמת החשבון שלך ב-MIRO שונתה",
      title: "סיסמת החשבון שונתה",
      body: (name: string, changedAt: string) =>
        `שלום ${name}, הסיסמה לחשבון MIRO שלך שונתה בתאריך ${changedAt}.`,
      note: "אם לא ביצעת את השינוי, צור קשר עם MIRO מיד דרך עמוד יצירת הקשר באתר.",
    },
  },
} as const;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatAmount(locale: Locale, minor: number, currency: string): string {
  if (!Number.isSafeInteger(minor) || minor < 0)
    throw new RangeError(
      "Email amounts must be non-negative integer minor units",
    );
  return new Intl.NumberFormat(locale === "he" ? "he-IL" : "en-IL", {
    style: "currency",
    currency,
  }).format(minor / 100);
}

/** Pure bilingual renderer. It never sends email and never trusts raw HTML. */
export function renderTransactionalEmail(
  email: TransactionalEmail,
): RenderedEmail {
  const t = copy[email.locale];
  let subject: string;
  let title: string;
  let body: string;
  let note: string;
  if (email.kind === "enquiry_received") {
    subject = t.enquiry.subject;
    title = t.enquiry.title;
    body = t.enquiry.body(email.data.name, email.data.reference);
    note = t.enquiry.note;
  } else if (email.kind === "checkout_recorded") {
    subject = t.checkout.subject;
    title = t.checkout.title;
    body = t.checkout.body(
      email.data.name,
      email.data.reference,
      formatAmount(email.locale, email.data.totalMinor, email.data.currency),
    );
    note = t.checkout.note;
  } else {
    subject = t.password.subject;
    title = t.password.title;
    body = t.password.body(email.data.name, email.data.changedAt);
    note = t.password.note;
  }
  const dir = email.locale === "he" ? "rtl" : "ltr";
  const html = [
    `<!doctype html><html lang="${email.locale}" dir="${dir}"><body>`,
    `<h1>${escapeHtml(title)}</h1>`,
    `<p>${escapeHtml(body)}</p>`,
    `<p><small>${escapeHtml(note)}</small></p>`,
    `<p>MIRO Group</p>`,
    `</body></html>`,
  ].join("");
  return {
    subject,
    text: `${title}\n\n${body}\n\n${note}\n\nMIRO Group`,
    html,
  };
}
