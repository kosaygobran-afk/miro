import Link from "@/components/motion/motion-link";
import { getTranslations } from "next-intl/server";
import { withLocale, type Locale } from "@/lib/i18n";
import { FileText, List, ClipboardCheck } from "lucide-react";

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
    <section className="miro-section miro-page-shell buyer-policy-page">
      <div className="miro-container">
        <article className="miro-page-panel miro-page-panel-narrow customer-policy">
          <p className="text-sm font-black uppercase tracking-[0.35em] text-accent-text">
            <FileText data-buyer-web size={17} aria-hidden="true" />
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
          <div className="buyer-policy-body">
            <nav
              className="buyer-index"
              data-buyer-web
              aria-label={locale === "he" ? "בעמוד זה" : "On this page"}
            >
              <strong>
                <List size={17} aria-hidden="true" />
                {locale === "he" ? "בעמוד זה" : "On this page"}
              </strong>
              <ol>
                {sections.map((section, index) => (
                  <li key={section.title}>
                    <a href={`#policy-${index + 1}`}>
                      <span aria-hidden="true">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      {section.title}
                    </a>
                  </li>
                ))}
                <li>
                  <a href="#policy-review">
                    <ClipboardCheck size={17} aria-hidden="true" />
                    {shared("reviewTitle")}
                  </a>
                </li>
              </ol>
            </nav>
            <div className="customer-policy-sections mt-10 space-y-8">
              {sections.map((section, index) => (
                <section
                  key={section.title}
                  id={`policy-${index + 1}`}
                  tabIndex={-1}
                  className="space-y-3"
                >
                  <h2 className="text-2xl font-bold">{section.title}</h2>
                  <p className="max-w-3xl leading-8 text-muted-foreground">
                    {section.body}
                  </p>
                </section>
              ))}
              <section
                id="policy-review"
                tabIndex={-1}
                className="mt-10 space-y-3"
              >
                <h2 className="text-2xl font-bold">{shared("reviewTitle")}</h2>
                <ul className="list-disc space-y-2 ps-6 leading-8 text-muted-foreground">
                  {reviewItems.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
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
