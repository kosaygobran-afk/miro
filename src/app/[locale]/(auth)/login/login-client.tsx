"use client";

import { useState } from "react";
import { getDirection, withLocale, type Locale } from "@/lib/i18n";
import { clearRecoveryEmail, useRecoveryEmail } from "@/lib/recovery-email";
import { authErrorMessage } from "@/lib/auth-feedback";
import { createClient } from "@/lib/supabase/client";
import {
  Mail,
  CheckCircle2,
  AlertCircle,
  LoaderCircle,
  LogIn,
} from "lucide-react";
import { PasswordField } from "@/components/auth/password-field";

type LoginStatus = "idle" | "submitting" | "success" | "error";

interface LoginClientProps {
  locale: Locale;
  prefilledEmail?: string;
  returnToCheckout?: boolean;
  emailLabel: string;
  passwordLabel: string;
  submitLabel: string;
}

export function LoginClient({
  locale,
  prefilledEmail: initialEmail,
  returnToCheckout,
  emailLabel,
  passwordLabel,
  submitLabel,
}: LoginClientProps) {
  const recoveryEmail = useRecoveryEmail("login", initialEmail);
  const [editEmail, setEditEmail] = useState(false);
  const prefilledEmail = editEmail ? "" : recoveryEmail;
  const configured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
  const welcomeMessage =
    locale === "he"
      ? "התחברו באופן מאובטח לחשבון שלכם."
      : "Sign in securely to your account.";
  const unavailableMessage =
    locale === "he"
      ? "הכניסה לחשבון אינה זמינה כרגע."
      : "Account access is currently unavailable.";
  const [status, setStatus] = useState<LoginStatus>(
    configured ? "idle" : "error",
  );
  const [message, setMessage] = useState(
    configured ? welcomeMessage : unavailableMessage,
  );

  const redirectTarget = withLocale(
    locale,
    returnToCheckout ? "workspace?next=checkout" : "workspace",
  );

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus("submitting");
    setMessage(welcomeMessage);

    // Read form fields safely: missing or non-string entries are treated as empty.
    const formData = new FormData(event.currentTarget);
    const emailRaw = formData.get("email");
    const passwordRaw = formData.get("password");
    const email =
      prefilledEmail || (typeof emailRaw === "string" ? emailRaw.trim() : "");
    const password = typeof passwordRaw === "string" ? passwordRaw : "";

    try {
      const supabase = createClient();

      if (!email || !password) {
        setStatus("error");
        setMessage(
          locale === "he"
            ? "יש להזין דואר אלקטרוני וסיסמה."
            : "Please enter both email and password.",
        );
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        setStatus("error");
        setMessage(authErrorMessage(locale, error));
        return;
      }

      clearRecoveryEmail();
      setStatus("success");
      setMessage(
        locale === "he"
          ? "התחברת בהצלחה. מעבירים אותך לעמוד הבא…"
          : "Signed in successfully. Redirecting…",
      );

      // Read the authoritative role on a fresh server request after cookies land.
      window.location.assign(redirectTarget);
    } catch (error) {
      setStatus("error");
      setMessage(authErrorMessage(locale, error));
    }
  };

  const isError = status === "error";
  const isSuccess = status === "success";
  const SubmitIcon = status === "submitting" ? LoaderCircle : LogIn;
  const feedback = isError || isSuccess ? status : "idle";
  const alertIcon = isSuccess ? (
    <CheckCircle2 className="w-4 h-4 shrink-0" />
  ) : null;
  const errorIcon = isError ? (
    <AlertCircle className="w-4 h-4 shrink-0" />
  ) : null;
  const statusClass = isSuccess
    ? "border-success-text/30 bg-success-text/10 text-success-text"
    : isError
      ? "border-error-text/30 bg-error-text/10 text-error-text"
      : "border-border-subtle bg-surface-muted text-muted-foreground";

  // If email is prefilled, show only password field with email display
  if (prefilledEmail) {
    return (
      <form className="space-y-4" onSubmit={handleSubmit}>
        {/* Email Display - Read-only */}
        <div className="space-y-2">
          <label className="block text-sm font-bold text-foreground">
            {emailLabel}
          </label>
          <div className="auth-email-preview flex items-center gap-3 p-3 bg-surface-muted border border-border-subtle rounded-lg">
            <Mail className="w-5 h-5 text-muted-foreground shrink-0" />
            <span className="flex-1 truncate text-start font-medium text-foreground">
              <bdi dir="ltr">{prefilledEmail}</bdi>
            </span>
            <CheckCircle2 className="w-5 h-5 text-success-text shrink-0" />
          </div>
          <p className="text-xs text-muted-foreground">
            {locale === "he"
              ? "הזן רק את הסיסמה החדשה שלך"
              : "Enter only your new password"}
          </p>
          <button
            type="button"
            className="text-sm text-accent-text underline underline-offset-4"
            disabled={status === "submitting"}
            onClick={() => {
              clearRecoveryEmail();
              setEditEmail(true);
            }}
          >
            {locale === "he" ? "הזן כתובת אחרת" : "Enter a different email"}
          </button>
        </div>

        <PasswordField
          locale={locale}
          label={passwordLabel}
          autoComplete="current-password"
          autoFocus
          disabled={status === "submitting"}
        />

        <button
          type="submit"
          className="miro-button miro-button-primary w-full disabled:cursor-not-allowed disabled:opacity-70"
          disabled={status === "submitting" || !configured}
          aria-live="polite"
        >
          <SubmitIcon
            size={18}
            className={
              status === "submitting"
                ? "auth-action-icon animate-spin"
                : "auth-action-icon"
            }
            aria-hidden="true"
          />
          {status === "submitting"
            ? locale === "he"
              ? "מתחבר..."
              : "Signing in..."
            : submitLabel}
        </button>

        {/* Status Message */}
        <div
          role="status"
          data-feedback={feedback}
          dir={getDirection(locale)}
          className={`rounded-lg border p-3 text-sm flex items-center gap-2 transition-all ${statusClass}`}
        >
          {alertIcon}
          {errorIcon}
          <span>{message}</span>
        </div>
      </form>
    );
  }

  // Normal login form with both email and password
  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      <label className="block">
        <span className="mb-2 block font-bold text-foreground">
          {emailLabel}
        </span>
        <input
          className="miro-input"
          type="email"
          dir="ltr"
          autoFocus={editEmail}
          name="email"
          autoComplete="email"
          required
          disabled={status === "submitting"}
        />
      </label>

      <PasswordField
        locale={locale}
        label={passwordLabel}
        autoComplete="current-password"
        disabled={status === "submitting"}
      />

      <button
        type="submit"
        className="miro-button miro-button-primary w-full disabled:cursor-not-allowed disabled:opacity-70"
        disabled={status === "submitting" || !configured}
        aria-live="polite"
      >
        <SubmitIcon
          size={18}
          className={
            status === "submitting"
              ? "auth-action-icon animate-spin"
              : "auth-action-icon"
          }
          aria-hidden="true"
        />
        {status === "submitting"
          ? locale === "he"
            ? "מתחבר..."
            : "Signing in..."
          : submitLabel}
      </button>

      <div
        role="status"
        data-feedback={feedback}
        dir={getDirection(locale)}
        className={`rounded-lg border p-3 text-sm flex items-center gap-2 transition-all ${statusClass}`}
      >
        {alertIcon}
        {errorIcon}
        <span>{message}</span>
      </div>
    </form>
  );
}
