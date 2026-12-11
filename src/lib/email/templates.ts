import type { Locale } from "@/lib/i18n";

export type RequestEmailStatus =
  "new" | "in_progress" | "waiting_customer" | "closed";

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
    }
  | {
      kind: "registration_confirmed";
      locale: Locale;
      data: { name: string };
    }
  | {
      kind: "password_reset_requested";
      locale: Locale;
    }
  | {
      kind: "request_status_changed";
      locale: Locale;
      data: { name: string; reference: string; status: RequestEmailStatus };
    }
  | {
      kind: "support_received";
      locale: Locale;
      data: { name: string; reference: string };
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
      subject: "Your checkout request was recorded — MIRO",
      title: "Your checkout request was recorded",
      body: (name: string, reference: string, total: string) =>
        `Hello ${name}, we recorded request ${reference} with an estimated subtotal of ${total}. No payment was collected. Our team will review the request before confirming an order.`,
      note: "Keep this reference for any question about your request.",
    },
    password: {
      subject: "Your MIRO account password changed",
      title: "Your account password changed",
      body: (name: string, changedAt: string) =>
        `Hello ${name}, the password for your MIRO account changed on ${changedAt}.`,
      note: "If you did not make this change, contact MIRO immediately through the website contact page.",
    },
    registration: {
      subject: "Your MIRO registration is complete",
      title: "Welcome to MIRO",
      body: (name: string) =>
        `Hello ${name}, your MIRO account has been confirmed.`,
      note: "You can sign in to view your account and saved products.",
    },
    reset: {
      subject: "A password reset was requested for your MIRO account",
      title: "MIRO password reset request",
      body: "We received a request to reset your MIRO password.",
      note: "If you requested this change, follow the secure recovery instructions from the sign-in page. Otherwise, you can ignore this message.",
    },
    status: {
      subject: "Your MIRO request was updated",
      title: "Request status updated",
      labels: {
        new: "Received",
        in_progress: "In progress",
        waiting_customer: "Awaiting your reply",
        closed: "Closed",
      },
      body: (name: string, reference: string, status: string) =>
        `Hello ${name}, request ${reference} is now marked ${status}.`,
      note: "If you have questions, contact MIRO and include this reference.",
    },
    support: {
      subject: "MIRO support received your message",
      title: "Support message received",
      body: (name: string, reference: string) =>
        `Hello ${name}, we recorded your support message (${reference}).`,
      note: "Keep this reference to follow up through the contact page.",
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
      subject: "בקשת הרכישה שלך נרשמה — MIRO",
      title: "בקשת הרכישה שלך נרשמה",
      body: (name: string, reference: string, total: string) =>
        `שלום ${name}, רשמנו את הבקשה ${reference} בסכום משוער של ${total}. לא נגבה תשלום. הצוות יבדוק את הבקשה לפני אישור הזמנה.`,
      note: "שמור את מספר הבקשה לכל שאלה בנוגע לבקשה.",
    },
    password: {
      subject: "סיסמת החשבון שלך ב-MIRO שונתה",
      title: "סיסמת החשבון שונתה",
      body: (name: string, changedAt: string) =>
        `שלום ${name}, הסיסמה לחשבון MIRO שלך שונתה בתאריך ${changedAt}.`,
      note: "אם לא ביצעת את השינוי, צור קשר עם MIRO מיד דרך עמוד יצירת הקשר באתר.",
    },
    registration: {
      subject: "ההרשמה שלך ל-MIRO הושלמה",
      title: "ברוכים הבאים ל-MIRO",
      body: (name: string) => `שלום ${name}, חשבון ה-MIRO שלך אומת.`,
      note: "אפשר להיכנס לחשבון כדי לצפות במוצרים ששמרת.",
    },
    reset: {
      subject: "התקבלה בקשה לאיפוס סיסמת MIRO",
      title: "בקשה לאיפוס סיסמת MIRO",
      body: "קיבלנו בקשה לאיפוס סיסמת החשבון שלך ב-MIRO.",
      note: "אם ביקשת את השינוי, יש לפעול לפי הוראות השחזור המאובטחות בעמוד הכניסה. אחרת, אפשר להתעלם מההודעה.",
    },
    status: {
      subject: "הבקשה שלך ל-MIRO עודכנה",
      title: "מצב הבקשה עודכן",
      labels: {
        new: "התקבלה",
        in_progress: "בטיפול",
        waiting_customer: "ממתינה לתשובתך",
        closed: "נסגרה",
      },
      body: (name: string, reference: string, status: string) =>
        `שלום ${name}, בקשה ${reference} מסומנת כעת: ${status}.`,
      note: "לשאלות אפשר לפנות ל-MIRO עם מספר הבקשה.",
    },
    support: {
      subject: "צוות התמיכה של MIRO קיבל את הודעתך",
      title: "הודעת התמיכה התקבלה",
      body: (name: string, reference: string) =>
        `שלום ${name}, רשמנו את הודעת התמיכה שלך (${reference}).`,
      note: "שמור את מספר הפנייה למעקב דרך עמוד יצירת הקשר.",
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
  } else if (email.kind === "password_changed") {
    subject = t.password.subject;
    title = t.password.title;
    body = t.password.body(email.data.name, email.data.changedAt);
    note = t.password.note;
  } else if (email.kind === "registration_confirmed") {
    ({ subject, title, note } = t.registration);
    body = t.registration.body(email.data.name);
  } else if (email.kind === "password_reset_requested") {
    ({ subject, title, body, note } = t.reset);
  } else if (email.kind === "request_status_changed") {
    ({ subject, title, note } = t.status);
    body = t.status.body(
      email.data.name,
      email.data.reference,
      t.status.labels[email.data.status],
    );
  } else {
    ({ subject, title, note } = t.support);
    body = t.support.body(email.data.name, email.data.reference);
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
