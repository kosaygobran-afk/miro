"use client";

import { invalidateAccountSession } from "@/lib/account-session";
import { useRouter } from "@/components/motion/use-motion-router";
import { useAnimationSettings } from "@/components/motion/animation-provider";
import {
  LoaderCircle,
  LockKeyhole,
  LogIn,
  Mail,
  UserRoundPlus,
} from "lucide-react";
import { useState } from "react";
import { getDirection, withLocale, type Locale } from "@/lib/i18n";
import { authErrorMessage } from "@/lib/auth-feedback";
import { createClient } from "@/lib/supabase/client";
import { passwordRecoveryRedirect } from "@/lib/password-recovery";
import {
  clearRecoveryEmail,
  rememberRecoveryEmail,
} from "@/lib/recovery-email";
import { PasswordField } from "./password-field";

export function LiveAuthForm({
  locale,
  mode,
  fields,
  submitLabel,
  initialNotice,
  userEmail,
}: {
  locale: Locale;
  mode: "login" | "signup" | "forgot" | "reset";
  fields: Array<{ name: string; label: string; type: string }>;
  submitLabel: string;
  initialNotice: string;
  userEmail?: string;
}) {
  const configured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
  const [message, setMessage] = useState(
    configured
      ? initialNotice
      : locale === "he"
        ? "הכניסה לחשבון אינה זמינה כרגע."
        : "Account access is currently unavailable.",
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [passwordUpdated, setPasswordUpdated] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const { appearanceVersion } = useAnimationSettings();
  const SubmitIcon = isSubmitting
    ? LoaderCircle
    : { login: LogIn, signup: UserRoundPlus, forgot: Mail, reset: LockKeyhole }[
        mode
      ];
  const router = useRouter();

  async function finishReset() {
    try {
      const { error } = await createClient().auth.signOut();
      if (error) throw error;
    } catch {
      setMessage(
        locale === "he"
          ? "הסיסמה עודכנה. לא ניתן לאשר את ההתנתקות. נסו להתנתק שוב."
          : "Password updated. We could not confirm logout. Try logging out again.",
      );
      return;
    }
    invalidateAccountSession();
    if (userEmail) rememberRecoveryEmail("login", userEmail);
    else clearRecoveryEmail();
    router.replace(withLocale(locale, "login"));
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setSucceeded(false);

    const formData = new FormData(event.currentTarget);
    const values = Object.fromEntries(formData.entries()) as Record<
      string,
      string
    >;
    const email = (values.email ?? "").trim();
    const password = values.password ?? "";
    const confirmPassword = values.confirmPassword ?? "";
    const name = (values.name ?? "").trim();

    try {
      if (passwordUpdated) {
        await finishReset();
        return;
      }
      const supabase = createClient();

      if (mode === "login") {
        if (!email || !password) {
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
          setMessage(authErrorMessage(locale, error));
          return;
        }

        setSucceeded(true);
        setMessage(
          locale === "he"
            ? "התחברת בהצלחה. מעביר אותך לחשבון..."
            : "Signed in successfully. Redirecting to your account...",
        );
        window.location.assign(withLocale(locale, "workspace"));
        return;
      }

      if (mode === "signup") {
        if (!email || !password || !name) {
          setMessage(
            locale === "he"
              ? 'יש להזין שם, דוא"ל וסיסמה.'
              : "Please enter your name, email and password.",
          );
          return;
        }

        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/${locale}/account`,
            data: {
              full_name: name,
            },
          },
        });

        if (error) {
          setMessage(authErrorMessage(locale, error));
          return;
        }

        setSucceeded(true);
        if (data.user && !data.session) {
          setMessage(
            locale === "he"
              ? 'המשתמש נוצר. בדוק את דוא"ל שלך לאישור הרשמה.'
              : "Account created. Please check your email to confirm sign-up.",
          );
          return;
        }

        setMessage(
          locale === "he" ? "נרשמת בהצלחה." : "Signed up successfully.",
        );
        invalidateAccountSession();
        router.push(withLocale(locale, "account"));
        router.refresh();
        return;
      }

      if (mode === "forgot") {
        if (!email) {
          setMessage(
            locale === "he"
              ? 'יש להזין דוא"ל לשחזור הסיסמה.'
              : "Please enter an email address to reset your password.",
          );
          return;
        }

        // Provide redirectTo so the recovery link goes to our callback with next=/reset-password
        const redirectTo = passwordRecoveryRedirect(
          window.location.origin,
          locale,
        );
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo,
        });

        if (error) {
          setMessage(authErrorMessage(locale, error));
          return;
        }

        rememberRecoveryEmail("check-email", email);
        router.push(withLocale(locale, "check-email"));
        return;
      }

      if (!password || !confirmPassword || password !== confirmPassword) {
        setMessage(
          locale === "he"
            ? confirmPassword
              ? "הסיסמאות אינן תואמות."
              : "יש להזין סיסמה חדשה."
            : confirmPassword
              ? "Passwords do not match."
              : "Please enter a new password.",
        );
        return;
      }

      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setMessage(authErrorMessage(locale, error));
        return;
      }

      setMessage(
        locale === "he"
          ? "הסיסמה עודכנה בהצלחה."
          : "Password updated successfully.",
      );

      // Only retry sign-out after a successful password change.
      setPasswordUpdated(true);
      await finishReset();
    } catch (error) {
      setMessage(authErrorMessage(locale, error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      {!passwordUpdated &&
        fields.map((field) => {
          if (
            ((mode === "signup" && field.name === "password") ||
              (mode === "reset" && appearanceVersion === "2")) &&
            field.type === "password"
          ) {
            return (
              <PasswordField
                key={field.name}
                locale={locale}
                label={field.label}
                name={field.name}
                autoComplete="new-password"
                minLength={8}
                hint={
                  mode === "signup" && appearanceVersion === "2"
                    ? locale === "he"
                      ? "8 תווים לפחות"
                      : "At least 8 characters"
                    : undefined
                }
              />
            );
          }
          const autoCompleteValue =
            field.type === "password"
              ? mode === "login"
                ? "current-password"
                : "new-password"
              : field.name;

          return (
            <label key={field.name} className="block">
              <span className="mb-2 block font-bold text-foreground">
                {field.label}
              </span>
              <input
                className="miro-input"
                type={field.type}
                dir={field.type === "email" ? "ltr" : undefined}
                name={field.name}
                autoComplete={autoCompleteValue}
                required
                minLength={
                  field.type === "password" && mode !== "login" ? 8 : undefined
                }
              />
            </label>
          );
        })}

      <button
        type="submit"
        className="miro-button miro-button-primary w-full disabled:cursor-not-allowed disabled:opacity-70"
        disabled={isSubmitting || !configured}
        aria-live="polite"
      >
        <SubmitIcon
          size={18}
          className={
            isSubmitting ? "auth-action-icon animate-spin" : "auth-action-icon"
          }
          aria-hidden="true"
        />
        {isSubmitting
          ? locale === "he"
            ? "מעבד..."
            : "Processing..."
          : passwordUpdated
            ? locale === "he"
              ? "ניסיון התנתקות נוסף"
              : "Retry logout"
            : submitLabel}
      </button>

      <p
        role="status"
        data-feedback={
          message === initialNotice ? "idle" : succeeded ? "success" : "error"
        }
        dir={getDirection(locale)}
        className="rounded-lg border border-border-subtle bg-surface-muted p-3 text-sm text-muted-foreground"
      >
        {message}
      </p>
    </form>
  );
}
