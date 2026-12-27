import Link from "@/components/motion/motion-link";
import { AuthIntro } from "@/components/auth/auth-intro";
import { LogIn } from "lucide-react";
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
  const t = await getTranslations({ locale, namespace: "metadata.signup" });
  return pageMetadata({
    locale,
    path: "signup",
    title: t("title"),
    description: t("description"),
    noIndex: true,
  });
}

export default async function SignupPage({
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
            mode="signup"
            eyebrow={t("noticeTitle")}
            title={t("signup.title")}
            subtitle={t("signup.subtitle")}
            guidance={
              locale === "he"
                ? "שמרו מוצרים ברשימת המשאלות, עקבו אחרי הזמנות ושלחו פניות לצוות השירות."
                : "Save products to your wishlist, review orders and send requests to the service team."
            }
          />
          <LiveAuthForm
            locale={locale}
            mode="signup"
            fields={[
              { name: "name", label: t("signup.form.name"), type: "text" },
              { name: "email", label: t("signup.form.email"), type: "email" },
              {
                name: "password",
                label: t("signup.form.password"),
                type: "password",
              },
            ]}
            submitLabel={t("signup.form.submit")}
            initialNotice={
              locale === "he"
                ? "צרו חשבון לניהול הפרטים ופניות השירות שלכם."
                : "Create your account to manage your profile and service requests."
            }
          />
          <Link
            className="miro-button miro-button-secondary mt-4 w-full"
            href={withLocale(locale, "login")}
          >
            <LogIn size={18} className="auth-action-icon" aria-hidden="true" />
            {t("login.title")}
          </Link>
        </div>
      </div>
    </section>
  );
}
