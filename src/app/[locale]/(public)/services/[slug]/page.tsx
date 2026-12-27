import Link from "@/components/motion/motion-link";
import { notFound } from "next/navigation";
import Image from "next/image";
import { ChevronDown } from "lucide-react";
import { serviceGuide } from "@/components/public/service-guide-copy";
import { getPublicWebsiteImages } from "@/lib/website-images-server";
import { isLocale, withLocale, type Locale } from "@/lib/i18n";
import { pageMetadata } from "@/lib/seo";
import {
  getPublishedServiceBySlug,
  PublishedServicesUnavailable,
} from "@/lib/public-services";
import { ServicesUnavailable } from "@/components/public/services-unavailable";
import { serviceIcons } from "@/lib/service-content";
import {
  ConsultationBand,
  DirectionArrow,
  FeatureCheck,
} from "@/components/public/experience-sections";

type Params = Promise<{ locale: string; slug: string }>;

// This page reads request-time locale/session context through the shared layout.
// New published services must render immediately without a static path list.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Params }) {
  const { locale, slug } = await params;
  let service;
  try {
    service = await getPublishedServiceBySlug(slug);
  } catch (error) {
    if (!(error instanceof PublishedServicesUnavailable)) throw error;
    return pageMetadata({
      locale,
      path: `services/${slug}`,
      title:
        locale === "he"
          ? "השירותים אינם זמינים כרגע"
          : "Services temporarily unavailable",
      noIndex: true,
    });
  }

  if (!service) {
    return pageMetadata({
      locale,
      path: `services/${slug}`,
      title: "Service not found",
      noIndex: true,
    });
  }

  return pageMetadata({
    locale,
    path: `services/${slug}`,
    title:
      locale === "he"
        ? (service.seo_title_he ?? service.name_he)
        : (service.seo_title_en ?? service.name_en),
    description:
      locale === "he"
        ? (service.seo_description_he ??
          service.short_description_he ??
          service.description_he ??
          "")
        : (service.seo_description_en ??
          service.short_description_en ??
          service.description_en ??
          ""),
  });
}

export default async function ServiceDetailPage({
  params,
}: {
  params: Params;
}) {
  const { locale: rawLocale, slug } = await params;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "he";
  const he = locale === "he";

  const websiteImages = getPublicWebsiteImages();
  let service;
  try {
    service = await getPublishedServiceBySlug(slug);
  } catch (error) {
    if (error instanceof PublishedServicesUnavailable)
      return <ServicesUnavailable locale={locale} detail />;
    throw error;
  }

  if (!service) notFound();

  const { guide, Icon: GuideIcon } = serviceGuide(service);
  const Icon = serviceIcons[service.slug] ?? GuideIcon;
  const override = (await websiteImages).overrides[`service-${service.id}`];
  const serviceImage = override ?? service.image_url;

  const description = service[`description_${locale}`]?.trim();
  const summary =
    service[`short_description_${locale}`]?.trim() ||
    description ||
    guide?.[locale][0];
  const features = service.content.features
    ?.map((item) => item[`text_${locale}`].trim())
    .filter(Boolean);
  const steps = service.content.process_steps?.filter(
    (item) => item[`title_${locale}`].trim() || item[`text_${locale}`].trim(),
  );
  const questions = service.content.faq?.filter(
    (item) =>
      item[`question_${locale}`].trim() && item[`answer_${locale}`].trim(),
  );

  return (
    <>
      <section className="miro-container experience-reading buyer-service-detail">
        <nav
          className="experience-breadcrumb"
          aria-label={he ? "פירורי לחם" : "Breadcrumb"}
        >
          <Link href={withLocale(locale, "home")}>{he ? "בית" : "Home"}</Link>
          <span>/</span>
          <Link href={withLocale(locale, "services")}>
            {he ? "שירותים" : "Services"}
          </Link>
          <span>/</span>
          <span aria-current="page">{service[`name_${locale}`]}</span>
        </nav>
        <div className="experience-detail-layout">
          <div className="experience-reading-heading">
            <p className="experience-overline">
              {he
                ? "פתרון שמתחיל בהבנה"
                : "A SOLUTION THAT STARTS WITH UNDERSTANDING"}
            </p>
            <h1>{locale === "he" ? service.name_he : service.name_en}</h1>
            {summary && <p className="experience-description">{summary}</p>}
            {description && description !== summary && (
              <p className="buyer-service-copy">{description}</p>
            )}
            {!!features?.length && (
              <div className="experience-contact-prep">
                <h2>{he ? "מה מביאים בחשבון?" : "What goes into the plan?"}</h2>
                <ul className="experience-checks">
                  {features.map((point, index) => (
                    <FeatureCheck key={`${point}-${index}`}>
                      {point}
                    </FeatureCheck>
                  ))}
                </ul>
              </div>
            )}
            {!!steps?.length && (
              <section className="buyer-service-steps">
                <h2>{he ? "שלבי העבודה" : "How it works"}</h2>
                <ol>
                  {steps.map((step, index) => (
                    <li key={index}>
                      <strong>{step[`title_${locale}`]}</strong>
                      {step[`text_${locale}`] && (
                        <p>{step[`text_${locale}`]}</p>
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {!!questions?.length && (
              <section className="buyer-service-faq">
                <h2>{he ? "שאלות ותשובות" : "Questions and answers"}</h2>
                {questions.map((item, index) => (
                  <details key={index}>
                    <summary>
                      {item[`question_${locale}`]}{" "}
                      <ChevronDown size={18} aria-hidden="true" />
                    </summary>
                    <p>{item[`answer_${locale}`]}</p>
                  </details>
                ))}
              </section>
            )}
            {service.content?.cta && (
              <Link
                href={withLocale(locale, service.content.cta.href)}
                className="experience-text-link mt-6"
              >
                {he ? service.content.cta.text_he : service.content.cta.text_en}
                <DirectionArrow locale={locale} />
              </Link>
            )}
            {!service.content?.cta && (
              <Link
                href={withLocale(locale)}
                className="experience-text-link mt-6"
              >
                {he
                  ? "לגלות את קולקציית המוצרים"
                  : "Explore the product collection"}
                <DirectionArrow locale={locale} />
              </Link>
            )}
          </div>
          <aside className="experience-detail-aside" data-headline-group>
            {Icon && (
              <span className="experience-icon" data-headline-icon>
                <Icon aria-hidden="true" />
              </span>
            )}
            {serviceImage && (
              <Image
                src={serviceImage}
                unoptimized={
                  override !== undefined && /^https:/i.test(override)
                }
                referrerPolicy="no-referrer"
                alt=""
                width={400}
                height={300}
                className="experience-service-image"
                aria-hidden="true"
              />
            )}
            <h2>
              {he ? "בונים את התמונה יחד." : "Bring the picture together."}
            </h2>
            <p>
              {he
                ? "ספרו לנו על המבנה, הציוד הקיים ומה תרצו לשפר. אלה הפרטים שיעזרו לתכנן את הצעד הבא."
                : "Tell us about your space, your current equipment and what you would like to improve. These details shape the next step."}
            </p>
            <Link
              href={withLocale(locale, "contact")}
              className="miro-button miro-button-primary"
            >
              {he ? "לתכנון הפרויקט" : "Plan your project"}
              <DirectionArrow locale={locale} />
            </Link>
          </aside>
        </div>
      </section>
      <ConsultationBand locale={locale} />
    </>
  );
}
