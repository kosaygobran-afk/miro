import { createTranslator } from "next-intl";
import { getMessages, type Locale } from "@/lib/i18n";

export function isAuthRateLimited(
  error: { status?: number; code?: string } | undefined,
) {
  return (
    error?.status === 429 ||
    error?.code === "over_email_send_rate_limit" ||
    error?.code === "over_request_rate_limit"
  );
}

export function authErrorMessage(
  locale: Locale,
  error: unknown,
  fallback: "unexpected" | "resendFailed" = "unexpected",
) {
  const t = createTranslator({
    locale,
    messages: getMessages(locale).pages.auth.feedback,
  });
  const authError =
    error instanceof Error
      ? (error as Error & { code?: string; status?: number })
      : undefined;
  const code = authError?.code;
  if (isAuthRateLimited(authError)) {
    // The SDK carries the provider code but supplies the wait time in plain text.
    const seconds = Number(
      authError?.message.match(/\bafter (\d+) seconds?\b/i)?.[1],
    );
    return Number.isSafeInteger(seconds) && seconds > 0
      ? t("retryAfter", { seconds })
      : t("rateLimited");
  }
  switch (code) {
    case "invalid_credentials":
      return t("invalidCredentials");
    case "email_not_confirmed":
      return t("emailNotConfirmed");
    case "email_address_invalid":
      return t("invalidEmail");
    case "user_already_exists":
    case "email_exists":
      return t("existingAccount");
    case "weak_password":
      return t("weakPassword");
    case "same_password":
      return t("samePassword");
    case "signup_disabled":
      return t("signupUnavailable");
    case "session_expired":
    case "otp_expired":
      return t("expiredSession");
    default:
      return t(fallback);
  }
}
