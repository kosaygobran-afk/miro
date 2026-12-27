"use client";

import { useState } from "react";
import Link from "@/components/motion/motion-link";
import { useAnimationSettings } from "@/components/motion/animation-provider";
import { getDirection, withLocale, type Locale } from "@/lib/i18n";
import { useRecoveryEmail } from "@/lib/recovery-email";
import { authErrorMessage } from "@/lib/auth-feedback";
import {
  Mail,
  Loader2,
  ArrowLeft,
  RotateCcw,
  CheckCircle2,
  XCircle,
} from "lucide-react";

interface CheckEmailClientProps {
  locale: Locale;
  email: string;
  title: string;
  subtitle: string;
  stepsInbox: string;
  stepsSpam: string;
  stepsClick: string;
  resendLabel: string;
  sentAgain: string;
  differentEmail: string;
  backToLogin: string;
}

export function CheckEmailClient({
  locale,
  email: initialEmail,
  title,
  subtitle,
  stepsInbox,
  stepsSpam,
  stepsClick,
  resendLabel,
  sentAgain,
  differentEmail,
  backToLogin,
}: CheckEmailClientProps) {
  const email = useRecoveryEmail("check-email", initialEmail);
  const enhanced = useAnimationSettings().appearanceVersion === "2";
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const handleResend = async () => {
    if (!email) return;
    setResending(true);
    setResendMessage(null);

    try {
      const response = await fetch("/api/auth/resend-reset", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, locale }),
      });
      const data = await response.json();

      if (!response.ok || data.success !== true) {
        setResendMessage({
          type: "error",
          text:
            typeof data.message === "string"
              ? data.message
              : response.status === 400 && typeof data.error === "string"
                ? data.error
                : authErrorMessage(locale, null, "resendFailed"),
        });
      } else {
        setResendMessage({
          type: "success",
          text: sentAgain,
        });
      }
    } catch {
      setResendMessage({
        type: "error",
        text: authErrorMessage(locale, null, "resendFailed"),
      });
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="auth-check-email p-8 text-center" suppressHydrationWarning>
      {enhanced ? (
        <>
          <div className="auth-intro">
            <span className="auth-symbol" aria-hidden="true">
              <Mail size={24} />
            </span>
            <h1 className="text-2xl font-black">{title}</h1>
            <p className="text-muted-foreground">
              {locale === "he"
                ? "אם כתובת הדוא״ל משויכת לחשבון, יישלח אליה קישור לאיפוס הסיסמה."
                : "If the address matches an account, you’ll receive a password reset link."}
            </p>
          </div>
          <ol className="auth-email-steps" role="list">
            {[stepsInbox, stepsSpam, stepsClick].map((step, index) => (
              <li key={step}>
                <span aria-hidden="true">{index + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <div className="mx-auto mb-6 relative">
            <div className="w-20 h-20 mx-auto rounded-2xl bg-primary/10 flex items-center justify-center animate-pulse">
              <Mail className="w-10 h-10 text-accent-text" />
            </div>
            {/* Orbiting dots animation */}
            <div className="absolute inset-0 -inset-4 flex items-center justify-center pointer-events-none">
              <div className="w-32 h-32 border-2 border-primary/20 rounded-full animate-spin" />
            </div>
            <div className="absolute inset-0 -inset-8 flex items-center justify-center pointer-events-none">
              <div
                className="w-40 h-40 border-2 border-primary/10 rounded-full animate-spin reverse"
                style={{ animationDuration: "3s" }}
              />
            </div>
          </div>

          <h1 className="text-2xl font-black mb-2">{title}</h1>
          <p className="text-muted-foreground mb-6">{subtitle}</p>

          <div className="space-y-3 text-sm text-muted-foreground mb-6 p-4 bg-surface-muted rounded-xl">
            <p className="flex items-center justify-center gap-2">
              <span
                className="w-2 h-2 rounded-full bg-primary animate-bounce"
                style={{ animationDelay: "0ms" }}
              />
              <span>{stepsInbox}</span>
            </p>
            <p className="flex items-center justify-center gap-2">
              <span
                className="w-2 h-2 rounded-full bg-primary animate-bounce"
                style={{ animationDelay: "150ms" }}
              />
              <span>{stepsSpam}</span>
            </p>
            <p className="flex items-center justify-center gap-2">
              <span
                className="w-2 h-2 rounded-full bg-primary animate-bounce"
                style={{ animationDelay: "300ms" }}
              />
              <span>{stepsClick}</span>
            </p>
          </div>
        </>
      )}

      {/* Resend Section */}
      <div className="auth-resend border-t border-border-subtle pt-6">
        <p className="text-sm text-muted-foreground mb-4">
          {enhanced && !email
            ? locale === "he"
              ? "כדי לקבל קישור חדש, הזינו שוב את כתובת הדוא״ל."
              : "Enter your email again to request a new link."
            : locale === "he"
              ? "לא קיבלת את המייל?"
              : "Didn't receive the email?"}
        </p>
        <div className="flex flex-col gap-3">
          <button
            onClick={handleResend}
            disabled={resending || !email}
            aria-busy={resending}
            className="miro-button miro-button-secondary w-full gap-2"
          >
            {resending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{locale === "he" ? "שולח..." : "Sending..."}</span>
              </>
            ) : (
              <>
                <RotateCcw className="w-4 h-4" />
                <span>{resendLabel}</span>
              </>
            )}
          </button>

          {resendMessage && (
            <p
              className={`text-sm flex items-center justify-center gap-2 ${
                resendMessage.type === "success"
                  ? "text-success-text"
                  : "text-error-text"
              }`}
              role="status"
              data-feedback={resendMessage.type}
              dir={getDirection(locale)}
            >
              {resendMessage.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0" />
              )}
              {resendMessage.text}
            </p>
          )}

          <Link
            className="text-sm text-accent-text hover:underline flex items-center justify-center gap-1"
            href={withLocale(locale, "forgot-password")}
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
            <span>{differentEmail}</span>
          </Link>
        </div>
      </div>

      <Link
        className="mt-6 block text-sm text-accent-text hover:underline"
        href={withLocale(locale, "login")}
      >
        {backToLogin}
      </Link>
    </div>
  );
}
