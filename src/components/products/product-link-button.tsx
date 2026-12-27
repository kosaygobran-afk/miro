"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Link2 } from "lucide-react";
import { useAnimationSettings } from "@/components/motion/animation-provider";
import type { Locale } from "@/lib/i18n";

export function ProductLinkButton({ locale }: { locale: Locale }) {
  const enhanced = useAnimationSettings().appearanceVersion === "2";
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState("");
  const linkField = useRef<HTMLInputElement>(null);
  const he = locale === "he";

  useEffect(() => {
    if (fallback) linkField.current?.select();
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2300);
    return () => window.clearTimeout(timer);
  }, [fallback, copied]);

  if (!enhanced) return null;
  const success = he ? "הקישור הועתק" : "Link copied";
  const manual = he ? "העתיקו את הקישור המסומן" : "Copy the selected link";

  async function copyLink() {
    // Keep search terms and tracking parameters out of shared links.
    const link = window.location.origin + window.location.pathname;
    try {
      await navigator.clipboard.writeText(link);
      setFallback("");
      setCopied(true);
    } catch {
      setCopied(false);
      setFallback(link);
      linkField.current?.select();
    }
  }

  return (
    <div className="sf-product-link">
      {fallback && (
        <input
          ref={linkField}
          aria-label={manual}
          dir="ltr"
          value={fallback}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
      <button type="button" onClick={copyLink}>
        {copied ? (
          <Check size={18} aria-hidden="true" />
        ) : (
          <Link2 size={18} aria-hidden="true" />
        )}
        {copied ? success : he ? "העתקת קישור" : "Copy link"}
      </button>
      <span className="sr-only" role="status">
        {copied ? success : fallback ? manual : ""}
      </span>
    </div>
  );
}
