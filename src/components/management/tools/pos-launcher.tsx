"use client";

import { useEffect } from "react";
import { ArrowUpRight, Calculator, Monitor, ShoppingBag } from "lucide-react";
import Link from "@/components/motion/motion-link";
import {
  mgmtNavItems,
  mgmtNavItemLabel,
  mgmtNavItemSubtitle,
  type MgmtNavItemKey,
} from "../shell/nav-config";
import { useManagementTools } from "./management-tool-provider";
import { PageHeader } from "../ui/page-header";
import styles from "./pos-launcher.module.css";

type Locale = "he" | "en";

function RegisterIllustration() {
  return (
    <svg
      viewBox="0 0 280 192"
      className={styles.art}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <g fill="var(--surface)">
        <path d="M106 113h32l6 24H99z" />
        <rect x="42" y="26" width="158" height="92" rx="10" />
        <rect
          x="51"
          y="35"
          width="140"
          height="66"
          rx="3"
          fill="var(--surface-muted)"
          stroke="none"
        />
        <path d="M54 136h137l20 17v14H34v-14zM34 153h177M105 160h32M119 110h4" />
        <path d="M192 139V62h47l-6 6 6 6-6 6 6 6-6 6 6 6-6 6 6 6-6 6 6 6-6 6 6 6-6 6" />
        <path d="M203 76h18M203 86h10m-10 10h16" />
        <rect x="176" y="112" width="78" height="55" rx="9" />
        <path d="M188 124h54M199 124v15h32v-15M188 155h10" />
      </g>
      <g stroke="none" fill="currentColor">
        <rect x="62" y="45" width="54" height="12" rx="3" />
        <rect x="62" y="63" width="54" height="8" rx="3" opacity=".45" />
        <rect x="62" y="77" width="32" height="8" rx="3" opacity=".45" />
        <rect
          x="128"
          y="45"
          width="50"
          height="42"
          rx="6"
          fill="var(--miro-gold)"
        />
      </g>
      <path
        stroke="var(--miro-on-gold)"
        strokeWidth="4"
        d="m143 66 7 7 14-15"
      />
    </svg>
  );
}

const destinations: MgmtNavItemKey[] = [
  "cash",
  "posAccounts",
  "sales",
  "customers",
  "inventory",
];

export function RegisterWorkspace({ locale }: { locale: Locale }) {
  const { openTool, bringToFront, getToolState } = useManagementTools();
  const he = locale === "he";
  const register = getToolState("pos");
  function showTool(tool: "pos" | "calculator") {
    openTool(tool);
    bringToFront(tool);
  }
  return (
    <div className={styles.layout}>
      <section className={styles.register}>
        <div className={styles.windowState}>
          <Monitor size={17} aria-hidden />
          {register?.open
            ? register.minimized
              ? he
                ? "חלון הקופה ממוזער"
                : "Register window minimized"
              : he
                ? "חלון הקופה פתוח"
                : "Register window open"
            : he
              ? "חלון הקופה סגור"
              : "Register window closed"}
        </div>
        <div className={styles.intro}>
          <div>
            <h2>{he ? "קופה רושמת" : "Sales register"}</h2>
            <p>
              {he
                ? "בחרו מוצרים, הוסיפו פרטי לקוח ורשמו אמצעי תשלום. אפשר להמשיך טיוטה קיימת מתוך הקופה."
                : "Choose products, add a customer and record payment details. You can also resume a saved draft in the register."}
            </p>
          </div>
          <RegisterIllustration />
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className="mgmt-button mgmt-button--primary"
            onClick={() => showTool("pos")}
          >
            <ShoppingBag size={18} aria-hidden />
            {he ? "פתיחת קופה" : "Open POS"}
          </button>
          <button
            type="button"
            className="mgmt-button mgmt-button--secondary"
            onClick={() => showTool("calculator")}
          >
            <Calculator size={18} aria-hidden />
            {he ? "מחשבון" : "Calculator"}
          </button>
        </div>
      </section>
      <nav
        className={styles.related}
        aria-label={he ? "כלי מכירה" : "Sales tools"}
      >
        {destinations.map((key) => {
          const item = mgmtNavItems.find((entry) => entry.key === key);
          if (!item) return null;
          const Icon = item.icon;
          return (
            <Link key={key} href={`/${locale}${item.href}`} prefetch={false}>
              <Icon size={21} aria-hidden />
              <span>
                <strong>{mgmtNavItemLabel(key, locale)}</strong>
                <small>{mgmtNavItemSubtitle(key, locale)}</small>
              </span>
              <ArrowUpRight size={17} aria-hidden />
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function PosLauncher({ locale }: { locale: Locale }) {
  const { openTool } = useManagementTools();
  const he = locale === "he";
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("resume") === "1")
      openTool("pos");
  }, [openTool]);
  return (
    <section className="mgmt-page-stack" dir={he ? "rtl" : "ltr"}>
      <PageHeader
        variant="plain"
        title={he ? "קופה" : "Point of sale"}
        subtitle={
          he
            ? "חלון הקופה נשאר פתוח במעבר בין אזורי הניהול. אפשר להרחיב אותו למסך מלא בהתאם לדפדפן."
            : "The register stays open as you move between pages. Use fullscreen where supported."
        }
      />
      <RegisterWorkspace locale={locale} />
    </section>
  );
}
