import Link from "@/components/motion/motion-link";
import { AuthIntro } from "@/components/auth/auth-intro";
import { KeyRound, UserRoundPlus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { isLocale, withLocale, type Locale } from "@/lib/i18n";
import { pageMetadata } from "@/lib/seo";
import { LoginClient } from "./login-client";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "metadata.login" });
  return pageMetadata({
    locale,
    path: "login",
    title: t("title"),
    description: t("description"),
    noIndex: true,
  });
}

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ email?: string; next?: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "he";
  const { email, next } = await searchParams;
  const t = await getTranslations({ locale, namespace: "pages.auth" });

  const noticeTitle = t("noticeTitle");
  const loginTitle = t("login.title");
  const loginSubtitle = t("login.subtitle");
  const emailLabel = t("login.form.email");
  const passwordLabel = t("login.form.password");
  const submitLabel = t("login.form.submit");
  const forgotPasswordLabel = t("login.form.forgotPassword");
  const signupTitle = t("signup.title");

  return (
    <section className="miro-section miro-auth-page">
      <div className="miro-container">
        <div className="miro-auth-panel miro-card p-6">
          <AuthIntro
            mode="login"
            eyebrow={noticeTitle}
            title={loginTitle}
            subtitle={loginSubtitle}
            guidance={
              next === "checkout"
                ? locale === "he"
                  ? "היכנסו לחשבון כדי לחזור לסיום ההזמנה."
                  : "Sign in to return to checkout."
                : locale === "he"
                  ? "כאן תוכלו לעקוב אחרי הזמנות ופניות שירות ולחזור למוצרים ששמרתם."
                  : "Track orders and service requests, or pick up where you left off with saved items."
            }
          />
          <LoginClient
            locale={locale}
            prefilledEmail={email}
            returnToCheckout={next === "checkout"}
            emailLabel={emailLabel}
            passwordLabel={passwordLabel}
            submitLabel={submitLabel}
          />
          <div className="auth-links mt-4 flex justify-between gap-3 text-sm">
            <Link
              className="text-accent-text hover:underline"
              href={withLocale(locale, "forgot-password")}
            >
              <KeyRound
                size={17}
                className="auth-action-icon"
                aria-hidden="true"
              />
              {forgotPasswordLabel}
            </Link>
            <Link
              className="text-accent-text hover:underline"
              href={withLocale(locale, "signup")}
            >
              <UserRoundPlus
                size={17}
                className="auth-action-icon"
                aria-hidden="true"
              />
              {signupTitle}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
