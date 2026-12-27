"use client";

import Link from "@/components/motion/motion-link";
import { useParams } from "next/navigation";
import { SearchX } from "lucide-react";
import { withLocale, isLocale, type Locale } from "@/lib/i18n";
import enMessages from "@/messages/en.json";
import heMessages from "@/messages/he.json";

export default function NotFound() {
  const { locale } = useParams();
  const rawLocale = typeof locale === "string" ? locale : "";
  const safeLocale: Locale = isLocale(rawLocale) ? rawLocale : "he";
  const messages = safeLocale === "he" ? heMessages : enMessages;

  return (
    <section className="miro-container miro-recovery-page py-12 motion-content-reveal buyer-missing">
      <div className="miro-page-panel miro-page-panel-narrow">
        <p aria-hidden="true">
          <SearchX size={22} data-buyer-web />
          404
        </p>
        <h1 className="text-2xl font-bold">{messages.notFound.title}</h1>
        <p className="my-4">{messages.notFound.body}</p>
        <Link
          className="miro-button miro-button-primary"
          href={withLocale(safeLocale)}
        >
          {messages.notFound.button}
        </Link>
        <Link
          href={withLocale(safeLocale, "contact")}
          data-buyer-web
          className="buyer-inline-action"
        >
          {safeLocale === "he" ? "צרו קשר" : "Contact us"}
        </Link>
      </div>
    </section>
  );
}
