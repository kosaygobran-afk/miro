import Link from "@/components/motion/motion-link";
import { getTranslations } from "next-intl/server";
import { withLocale, type Locale } from "@/lib/i18n";

interface LegalSection {
  title: string;
  body: string;
}

/**
 * Shared shell for owner-review legal drafts. It deliberately contains no
 * approved legal claims: every page states that the content is a draft and
 * lists the facts the business/legal owner must confirm before publication.
 */
export async function LegalDraftPage({
  locale,
  page,
}: {
  locale: Locale;
  page:
    | "privacy"
    | "terms"
    | "accessibility"
    | "shipping"
    | "returns"
    | "warranty"
    | "payment"
    | "support";
}) {
  const t = await getTranslations({ locale, namespace: `pages.${page}` });
  const shared = await getTranslations({
    locale,
    namespace: "pages.legalDraft",
  });
  const sections = t.raw("sections") as LegalSection[];
  const reviewItems = shared.raw("reviewItems") as string[];
  return (
    <section className="miro-section miro-page-shell">
      <div className="miro-container">
        <article className="miro-page-panel miro-page-panel-narrow customer-policy">
          <p className="text-sm font-black uppercase tracking-[0.35em] text-accent-text">
            {shared("eyebrow")}
          </p>
          <h1 className="text-4xl font-black">{t("title")}</h1>
          <p className="max-w-3xl text-lg text-muted-foreground">
            {t("content")}
          </p>
          <div
            role="note"
            className="mt-6 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-7"
          >
            <strong className="block">{shared("noticeTitle")}</strong>
            <span>{shared("notice")}</span>
          </div>
          <div className="customer-policy-sections mt-10 space-y-8">
            {sections.map((section) => (
              <section key={section.title} className="space-y-3">
                <h2 className="text-2xl font-bold">{section.title}</h2>
                <p className="max-w-3xl leading-8 text-muted-foreground">
                  {section.body}
                </p>
              </section>
            ))}
          </div>
          <section className="mt-10 space-y-3">
            <h2 className="text-2xl font-bold">{shared("reviewTitle")}</h2>
            <ul className="list-disc space-y-2 ps-6 leading-8 text-muted-foreground">
              {reviewItems.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
          <p className="mt-10 text-sm text-muted-foreground">
            {shared("contactPrefix")}{" "}
            <Link
              className="font-bold text-accent-text underline underline-offset-4"
              href={withLocale(locale, "contact")}
            >
              {shared("contactCta")}
            </Link>
            .
          </p>
        </article>
      </div>
    </section>
  );
}
