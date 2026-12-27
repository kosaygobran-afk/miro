import Link from "@/components/motion/motion-link";
import { AuthIntro } from "@/components/auth/auth-intro";
import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LiveAuthForm } from "@/components/auth/live-auth-form";
import { isLocale, withLocale, type Locale } from "@/lib/i18n";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({
    locale,
    namespace: "metadata.forgotPassword",
  });
  return pageMetadata({
    locale,
    path: "forgot-password",
    title: t("title"),
    description: t("description"),
    noIndex: true,
  });
}

export default async function ForgotPasswordPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "he";
  const t = await getTranslations({ locale, namespace: "pages.auth" });

  return (
    <section className="miro-section miro-auth-page">
      <div className="miro-container">
        <div className="miro-auth-panel miro-card p-6">
          <AuthIntro
            mode="forgot"
            eyebrow={t("noticeTitle")}
            title={t("forgot-password.title")}
            subtitle={t("forgot-password.subtitle")}
            guidance={
              locale === "he"
                ? "אם קיים חשבון בכתובת הדוא״ל שתזינו, נשלח אליה קישור לאיפוס הסיסמה."
                : "Enter your email. If it matches an account, we’ll send a link to reset your password."
            }
          />
          <LiveAuthForm
            locale={locale}
            mode="forgot"
            fields={[
              {
                name: "email",
                label: t("forgot-password.form.email"),
                type: "email",
              },
            ]}
            submitLabel={t("forgot-password.form.submit")}
            initialNotice={
              locale === "he"
                ? "אם קיים חשבון, נשלח אליו הוראות שחזור."
                : "We will send recovery instructions if an account exists."
            }
          />
          <Link
            className="mt-4 block text-sm text-accent-text hover:underline"
            href={withLocale(locale, "login")}
          >
            <ArrowLeft
              size={16}
              className="auth-action-icon rtl:rotate-180"
              aria-hidden="true"
            />
            {t("login.title")}
          </Link>
        </div>
      </div>
    </section>
  );
}
