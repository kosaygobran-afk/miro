"use client";

import { useEffect } from "react";
import { useParams } from "next/navigation";
import { endNavigation } from "@/components/motion/navigation-events";
import { isLocale, type Locale } from "@/lib/i18n";
import enMessages from "@/messages/en.json";
import heMessages from "@/messages/he.json";

export default function RouteError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { locale } = useParams();
  const rawLocale = typeof locale === "string" ? locale : "";
  const safeLocale: Locale = isLocale(rawLocale) ? rawLocale : "he";
  const messages = safeLocale === "he" ? heMessages : enMessages;

  useEffect(() => {
    endNavigation();
  }, []);

  return (
    <section
      className="miro-container miro-recovery-page py-12 motion-content-reveal"
      role="alert"
    >
      <h1 className="text-2xl font-bold">{messages.error.title}</h1>
      <p className="my-4">{messages.error.body}</p>
      <button className="miro-button miro-button-primary" onClick={reset}>
        {messages.error.button}
      </button>
    </section>
  );
}
