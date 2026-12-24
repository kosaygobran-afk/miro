"use client";

import Link from "@/components/motion/motion-link";
import { useAnimationSettings } from "@/components/motion/animation-provider";
import { usePathname } from "next/navigation";
import {
  Lock,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
} from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { withLocale, type Locale } from "@/lib/i18n";
import type { AppRole } from "@/lib/roles";
import {
  matchMgmtNav,
  mgmtNavItemLabel,
  mgmtNavSectionLabel,
  mgmtNavSections,
  mgmtShellCopy,
} from "./shell/nav-config";

export type AdminNavProps = {
  locale: Locale;
  /** Role of the signed-in management user (drives CEO-only affordances). */
  role: AppRole;
  /** Icon-only presentation (collapsed sidebar). Default false. */
  collapsed?: boolean;
  /** Called after a navigation link is activated (drawer dismissal). */
  onNavigate?: () => void;
};

/**
 * Grouped management navigation used by the sidebar and the mobile drawer.
 * Semantic <nav> with links and aria-current="page" for the active entry
 * (page navigation, not tabs). CEO-only entries stay visible for Admin
 * users but carry a read-only badge and hint.
 */
export function AdminNav({
  locale,
  role,
  collapsed = false,
  onNavigate,
}: AdminNavProps) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  const { item: active, section: current } = matchMgmtNav(
    pathname ?? `/${locale}/admin`,
    locale,
  );
  const activeKey = active.key;
  const navId = useId();
  const enhanced = useAnimationSettings().appearanceVersion === "2";
  const groups = mgmtNavSections.filter(({ key }) => key !== "overview");
  // Start the compact drawer with a section map. The current group is always
  // expanded, even after using the global collapse action.
  const [folded, setFolded] = useState<Record<string, boolean>>(() =>
    enhanced && onNavigate
      ? Object.fromEntries(groups.map(({ key }) => [key, true]))
      : {},
  );
  const foldedAll = groups.every(
    ({ key }) => key === current.key || folded[key],
  );
  const foldLabel = foldedAll
    ? locale === "he"
      ? "הצגת כל הקבוצות"
      : "Expand all groups"
    : locale === "he"
      ? "כיווץ קבוצות אחרות"
      : "Collapse other groups";
  const isCeo = role === "ceo";
  const [tooltip, setTooltip] = useState<{
    label: string;
    top: number;
    left?: number;
    right?: number;
  } | null>(null);

  useEffect(() => {
    const dismiss = () => setTooltip(null);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("keydown", dismiss);
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("keydown", dismiss);
    };
  }, []);

  // Keep the active entry inside the visible scrollport on deep pages.
  // Runs after layout on each navigation and on mount (the mobile drawer is
  // rendered lazily, so its nav mounts already open). Instant scrolling only,
  // so reduced-motion preferences are unaffected.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const scroller = nav.closest<HTMLElement>(
      ".mgmt-sidebar__nav, .mgmt-drawer__body",
    );
    if (!scroller) return;

    const frame = window.requestAnimationFrame(() => {
      // Closed/hidden drawer has no layout boxes: no-op safely.
      if (!nav.getClientRects().length) return;
      const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
      if (!active) return;

      const margin = 12;
      const activeRect = active.getBoundingClientRect();
      const scrollerRect = scroller.getBoundingClientRect();
      // Positive when the entry is past the margin on each edge.
      const below = activeRect.bottom - (scrollerRect.bottom - margin);
      const above = scrollerRect.top + margin - activeRect.top;
      if (below > 0 && above > 0) {
        // Entry taller than the scrollport: reveal its top edge.
        scroller.scrollTop -= above;
      } else if (below > 0) {
        scroller.scrollTop += below;
      } else if (above > 0) {
        scroller.scrollTop -= above;
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pathname, collapsed]);

  function showTooltip(
    event: FocusEvent<HTMLAnchorElement> | PointerEvent<HTMLAnchorElement>,
    label: string,
  ) {
    if (!collapsed) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltip({
      label,
      top: rect.top + rect.height / 2,
      ...(locale === "he"
        ? { right: window.innerWidth - rect.left + 16 }
        : { left: rect.right + 16 }),
    });
  }

  return (
    <nav
      ref={navRef}
      className={["mgmt-nav", collapsed ? "mgmt-nav--collapsed" : null]
        .filter(Boolean)
        .join(" ")}
      aria-label={mgmtShellCopy.navLabel[locale]}
    >
      {mgmtNavSections.map((section) => {
        const groupId = navId + section.key;
        const isCurrent = section.key === current.key;
        const closed = !collapsed && !isCurrent && folded[section.key] === true;
        const heading = (
          <>
            {mgmtNavSectionLabel(section.key, locale)}
            {enhanced && (
              <span className="mgmt-nav__count" aria-hidden="true">
                {section.items.length}
              </span>
            )}
          </>
        );
        return (
          <div
            className="mgmt-nav__section"
            key={section.key}
            data-section={section.key}
          >
            {!collapsed &&
              section.key !== "overview" &&
              (isCurrent ? (
                <p className="mgmt-nav__section-label mgmt-nav__current">
                  {heading}
                </p>
              ) : (
                <button
                  type="button"
                  className="mgmt-nav__section-label mgmt-nav__fold"
                  aria-controls={groupId}
                  aria-expanded={!closed}
                  onClick={() =>
                    setFolded((previous) => ({
                      ...previous,
                      [section.key]: !closed,
                    }))
                  }
                >
                  {heading}
                  <ChevronDown size={15} aria-hidden="true" />
                </button>
              ))}
            <ul className="mgmt-nav__list" id={groupId} hidden={closed}>
              {section.items.map((item) => {
                const isActive = activeKey === item.key;
                const restricted = item.ceoOnly && !isCeo;
                const label = mgmtNavItemLabel(item.key, locale);
                const Icon = item.icon;
                return (
                  <li key={item.key}>
                    <Link
                      href={withLocale(locale, item.href)}
                      onClick={onNavigate}
                      onPointerEnter={(event) => showTooltip(event, label)}
                      onPointerLeave={() => setTooltip(null)}
                      onFocus={(event) => showTooltip(event, label)}
                      onBlur={() => setTooltip(null)}
                      className={[
                        "mgmt-nav__link",
                        isActive ? "mgmt-nav__link--active" : null,
                        restricted ? "mgmt-nav__link--restricted" : null,
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      aria-current={isActive ? "page" : undefined}
                      aria-label={
                        collapsed
                          ? restricted
                            ? `${label} · ${mgmtShellCopy.ceoOnlyBadge[locale]}`
                            : label
                          : restricted
                            ? `${label} · ${mgmtShellCopy.ceoOnlyHint[locale]}`
                            : undefined
                      }
                    >
                      <Icon
                        size={18}
                        aria-hidden="true"
                        className="mgmt-nav__icon"
                      />
                      <span className="mgmt-nav__label">{label}</span>
                      {restricted ? (
                        <span
                          className="mgmt-nav__badge"
                          data-collapsed={collapsed || undefined}
                        >
                          <Lock
                            size={collapsed ? 12 : 11}
                            aria-hidden="true"
                            className="mgmt-nav__badge-icon"
                          />
                          {collapsed ? (
                            <span className="mgmt-visually-hidden">
                              {mgmtShellCopy.ceoOnlyBadge[locale]}
                            </span>
                          ) : (
                            <span className="mgmt-nav__badge-text">
                              {mgmtShellCopy.ceoOnlyBadge[locale]}
                            </span>
                          )}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
            {!collapsed && section.key === "overview" && (
              <button
                type="button"
                className="mgmt-nav__toggle-groups"
                title={foldLabel}
                aria-label={foldLabel}
                aria-controls={groups.map(({ key }) => navId + key).join(" ")}
                onClick={() =>
                  setFolded(
                    foldedAll
                      ? {}
                      : Object.fromEntries(
                          groups.map(({ key }) => [key, true]),
                        ),
                  )
                }
              >
                {foldedAll ? (
                  <ChevronsUpDown size={17} aria-hidden />
                ) : (
                  <ChevronsDownUp size={17} aria-hidden />
                )}
              </button>
            )}
          </div>
        );
      })}
      {collapsed && tooltip
        ? createPortal(
            <span
              className="mgmt-nav-tooltip"
              style={{
                top: tooltip.top,
                left: tooltip.left,
                right: tooltip.right,
              }}
              aria-hidden="true"
            >
              {tooltip.label}
            </span>,
            document.body,
          )
        : null}
    </nav>
  );
}
