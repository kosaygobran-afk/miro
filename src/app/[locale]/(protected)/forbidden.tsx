import { getLocale } from "next-intl/server";
import { withLocale } from "@/lib/i18n";

export default async function Forbidden() {
  const locale = (await getLocale()) === "en" ? "en" : "he";
  const he = locale === "he";

  return (
    <section className="miro-container py-12" aria-labelledby="access-title">
      <div className="miro-page-panel miro-page-panel-narrow">
        <h1 id="access-title" className="text-2xl font-bold">
          {he ? "הגישה מוגבלת" : "Access restricted"}
        </h1>
        <p className="my-4">
          {he
            ? "לחשבון שלך אין הרשאה להיכנס לאזור הזה."
            : "Your account doesn’t have permission to open this area."}
        </p>
        {/* A document navigation leaves the active authorization boundary. */}
        <a
          className="miro-button miro-button-primary"
          href={withLocale(locale, "account")}
        >
          {he ? "חזרה לחשבון שלי" : "Back to my account"}
        </a>
      </div>
    </section>
  );
}
