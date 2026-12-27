"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  ClipboardPlus,
  LoaderCircle,
  Save,
  Send,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "@/components/motion/use-motion-router";
import { invalidateAccountSession } from "@/lib/account-session";

export function AccountForms({
  owner,
  locale,
  name,
  phone,
}: {
  owner: string;
  locale: "he" | "en";
  name: string;
  phone: string;
}) {
  const he = locale === "he";
  const [length, setLength] = useState(0);
  const requestHelp = useId();
  const requestLength = useId();
  return (
    <section
      className="account-forms grid gap-6 lg:grid-cols-2"
      aria-label={
        he ? "ניהול החשבון ופניות שירות" : "Profile and service requests"
      }
    >
      <SubmissionForm
        owner={owner}
        locale={locale}
        action="profile"
        title={he ? "פרטי החשבון" : "Your profile"}
        icon={UserRound}
        submitLabel={he ? "שמירת פרטים" : "Save profile"}
      >
        <label className="block">
          {he ? "שם מלא" : "Full name"}
          <input
            className="miro-input"
            name="full_name"
            defaultValue={name}
            required
            maxLength={100}
            autoComplete="name"
            dir="auto"
          />
        </label>
        <label className="block">
          <span>
            {he ? "טלפון" : "Phone"}{" "}
            <span className="account-web-hint">
              {he ? "(לא חובה)" : "(optional)"}
            </span>
          </span>
          <input
            className="miro-input"
            name="phone"
            type="tel"
            defaultValue={phone}
            maxLength={30}
            autoComplete="tel"
            dir="ltr"
          />
        </label>
      </SubmissionForm>
      <SubmissionForm
        owner={owner}
        locale={locale}
        action="request"
        title={he ? "פניית שירות חדשה" : "New service request"}
        icon={ClipboardPlus}
        submitLabel={he ? "שליחת פנייה" : "Submit request"}
        onReset={() => setLength(0)}
      >
        <p id={requestHelp} className="text-sm text-muted-foreground">
          {he
            ? "הפנייה תישמר בחשבון ותהיה זמינה לצוות השירות. אין להזין סיסמאות או קודי אבטחה."
            : "Your request is saved to your account for the service team. Do not include passwords or security codes."}
        </p>
        <label className="block">
          <span className="account-request-label">
            {he ? "איך נוכל לעזור?" : "How can we help?"}
            <span id={requestLength} className="account-web-hint">
              {length < 10 ? (
                he ? (
                  "לפחות 10 תווים"
                ) : (
                  "10 characters minimum"
                )
              ) : (
                <bdi dir="ltr">{length.toLocaleString(locale)} / 4,000</bdi>
              )}
            </span>
          </span>
          <textarea
            className="miro-input"
            name="message"
            required
            minLength={10}
            maxLength={4000}
            rows={4}
            dir="auto"
            aria-describedby={`${requestHelp} ${requestLength}`}
            onChange={(event) => setLength(event.currentTarget.value.length)}
          />
        </label>
      </SubmissionForm>
    </section>
  );
}

function SubmissionForm({
  owner,
  locale,
  action,
  title,
  icon: Icon,
  submitLabel,
  children,
  onReset,
}: {
  owner: string;
  locale: "he" | "en";
  action: "profile" | "request";
  title: string;
  icon: LucideIcon;
  submitLabel: string;
  children: ReactNode;
  onReset?: () => void;
}) {
  const he = locale === "he";
  const router = useRouter();
  const statusId = useId();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const ActionIcon = action === "profile" ? Save : Send;
  const pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
    },
    [],
  );
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const form = event.currentTarget;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage("");
    setSaved(false);
    try {
      const response = await fetch("/api/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...Object.fromEntries(new FormData(form)),
          locale,
          owner,
        }),
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(15000),
        ]),
      });
      if (response.status === 409) {
        setMessage(
          he
            ? "החשבון השתנה. רעננו את העמוד לפני שמירה."
            : "The account changed. Reload this page before saving.",
        );
        return;
      }
      if (!response.ok || (await response.json())?.ok !== true)
        throw new Error();
      if (pending.current !== controller) return;
      setSaved(true);
      setMessage(he ? "נשמר בהצלחה." : "Saved successfully.");
      if (action === "request") form.reset();
      else invalidateAccountSession("profile");
      router.refresh();
    } catch {
      if (pending.current !== controller) return;
      // A lost response may follow a committed write. Do not automatically resubmit requests.
      setMessage(
        action === "request"
          ? he
            ? "לא ניתן לאשר שהפנייה נשמרה. בדקו את היסטוריית הפניות לפני שליחה נוספת."
            : "We could not confirm the save. Check request history before submitting again."
          : he
            ? "לא ניתן לשמור. נסו שוב."
            : "Could not save. Please try again.",
      );
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <form
      onSubmit={save}
      onReset={onReset}
      className="miro-card account-form space-y-4 p-6"
      aria-busy={busy}
      aria-describedby={statusId}
      aria-labelledby={`account-${action}-title`}
    >
      <h2
        id={`account-${action}-title`}
        className="text-xl font-black account-panel-title"
      >
        <Icon size={22} aria-hidden="true" />
        {title}
      </h2>
      <input type="hidden" name="action" value={action} />
      <fieldset disabled={busy} className="space-y-4 min-w-0">
        {children}
      </fieldset>
      <button
        className="miro-button miro-button-primary"
        disabled={busy}
        aria-describedby={statusId}
      >
        {busy && (
          <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />
        )}
        {!busy && (
          <ActionIcon
            size={17}
            aria-hidden="true"
            className="account-action-icon"
          />
        )}
        {busy ? (he ? "שומר…" : "Saving…") : submitLabel}
      </button>
      <p
        id={statusId}
        role="status"
        data-saved={saved}
        className="account-form-status text-sm text-muted-foreground"
      >
        {message}
      </p>
    </form>
  );
}
