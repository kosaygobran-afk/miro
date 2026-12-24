"use client";

import Link from "@/components/motion/motion-link";
import { usePathname } from "next/navigation";
import { useLogout } from "@/components/auth/logout-button";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  MapPin,
  Store,
  UserRound,
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { withLocale, type Locale } from "@/lib/i18n";
import { roleLabel } from "@/lib/roles";
import { useAnimationSettings } from "@/components/motion/animation-provider";
import { ANONYMOUS_ACCOUNT_SESSION } from "@/lib/account-session";
import { useAccountSession } from "./use-account-session";
import styles from "./account-menu.module.css";

type AccountMenuLabels = {
  account: string;
  logout: string;
  switchToStorefront: string;
  manageAccount: string;
  workerArea: string;
  adminConsole: string;
  myAccount: string;
  userMenu: string;
  roleBadge: string;
};

export function AccountMenu({
  locale,
  labels,
  compact = false,
  menuShortcut = false,
  onNavigate,
}: {
  locale: Locale;
  labels: AccountMenuLabels;
  compact?: boolean;
  menuShortcut?: boolean;
  onNavigate?: () => void;
}) {
  const animationSettings = useAnimationSettings();
  const enhanced = animationSettings.appearanceVersion === "2";
  const pathname = usePathname();
  const { busy, error, logout } = useLogout(locale);
  const [resolvedSession, setSession] = useAccountSession(pathname ?? "");
  const session = resolvedSession ?? ANONYMOUS_ACCOUNT_SESSION;
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const enterFromEnd = useRef(false);
  const dropdownId = useId();

  useLayoutEffect(() => {
    if (!open) return;
    const button = buttonRef.current;
    const dropdown = dropdownRef.current;
    if (!button || !dropdown) return;
    const place = () => {
      const anchor = button.getBoundingClientRect();
      const viewport = window.visualViewport;
      const viewportWidth = Math.min(
        document.documentElement.clientWidth,
        viewport?.width ?? window.innerWidth,
      );
      const viewportHeight = viewport?.height ?? window.innerHeight;
      const leftEdge = viewport?.offsetLeft ?? 0;
      const topEdge = viewport?.offsetTop ?? 0;
      const width = Math.min(
        enhanced ? 320 : 280,
        Math.max(0, viewportWidth - 32),
      );
      dropdown.style.maxHeight = `${Math.max(0, viewportHeight - 32)}px`;
      dropdown.style.width = `${width}px`;
      const preferredLeft =
        locale === "he" ? anchor.left : anchor.right - width;
      dropdown.style.left = `${Math.max(leftEdge + 16, Math.min(preferredLeft, leftEdge + viewportWidth - width - 16))}px`;
      // A shortcut near the bottom of the phone menu can open above the
      // trigger. Reserve the four-pixel entrance translation in the gutter.
      const bottomLimit = topEdge + viewportHeight - dropdown.offsetHeight - 20;
      const above = anchor.top - dropdown.offsetHeight - 8;
      const below = anchor.bottom + 8;
      const preferredTop =
        enhanced && below > bottomLimit && above >= topEdge + 16
          ? above
          : below;
      dropdown.style.top = `${Math.max(topEdge + 16, Math.min(preferredTop, bottomLimit))}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(button);
    observer.observe(dropdown);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    const items = dropdown.querySelectorAll<HTMLElement>('[role="menuitem"]');
    const target = items[enterFromEnd.current ? items.length - 1 : 0];
    enterFromEnd.current = false;
    target?.focus({ preventScroll: true });
    if (
      target &&
      target.offsetTop + target.offsetHeight > dropdown.clientHeight
    )
      dropdown.scrollTop =
        target.offsetTop + target.offsetHeight - dropdown.clientHeight + 8;
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.visualViewport?.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("scroll", place);
    };
  }, [open, locale, enhanced]);

  useEffect(() => {
    if (typeof window === "undefined" || !open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    function onPointerDown(event: PointerEvent) {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node) &&
        !dropdownRef.current?.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  const role = session.role;

  const roleDestination =
    role === "admin" || role === "ceo"
      ? withLocale(locale, "admin")
      : withLocale(locale, "account");

  const roleButtonLabel =
    role === "admin" || role === "ceo" ? labels.adminConsole : labels.myAccount;

  const area =
    pathname?.match(/^\/(?:he|en)\/(admin|worker|account)(?:\/|$)/)?.[1] ??
    "storefront";
  const currentArea =
    area === "admin"
      ? labels.adminConsole
      : area === "worker"
        ? labels.workerArea
        : area === "account"
          ? labels.myAccount
          : locale === "he"
            ? "החנות"
            : "Storefront";
  const destinationArea =
    role === "admin" || role === "ceo" ? "admin" : "account";

  const RoleButtonIcon =
    role === "admin" || role === "ceo" ? LayoutDashboard : UserRound;
  const Forward = locale === "he" ? ChevronLeft : ChevronRight;
  const initials = session.name
    ?.trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map((part) => part.match(/\p{L}/u)?.[0])
    .join("")
    .toUpperCase();
  const areaLabel = (
    <p className="premium-account-current-area">
      {enhanced && <MapPin size={13} aria-hidden="true" />}
      <span className={enhanced ? "sr-only" : undefined}>
        {locale === "he" ? "נמצא כעת ב־" : "Current area: "}
      </span>
      <strong>{currentArea}</strong>
    </p>
  );

  if (!session.authenticated) {
    return (
      <div suppressHydrationWarning>
        <Link
          href={withLocale(locale, "login")}
          onClick={onNavigate}
          className={compact ? "premium-account-action" : undefined}
          aria-label={labels.account}
          aria-current={
            pathname === withLocale(locale, "login") ? "page" : undefined
          }
          title={labels.account}
        >
          <UserRound size={19} aria-hidden="true" />
          {!compact && <span>{labels.account}</span>}
        </Link>
      </div>
    );
  }

  return (
    <div
      className="premium-account-menu"
      ref={menuRef}
      suppressHydrationWarning
    >
      <button
        ref={buttonRef}
        type="button"
        className={`premium-account-trigger ${compact ? "compact" : ""}`}
        aria-label={menuShortcut ? labels.account : labels.userMenu}
        aria-expanded={open}
        aria-controls={open ? dropdownId : undefined}
        aria-haspopup="menu"
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          enterFromEnd.current = event.key === "ArrowUp";
          setOpen(true);
        }}
      >
        {enhanced && compact && initials ? (
          <span
            className="premium-account-initials"
            dir="auto"
            aria-hidden="true"
          >
            {initials}
          </span>
        ) : (
          <UserRound size={19} aria-hidden="true" />
        )}
        {menuShortcut && <span>{labels.account}</span>}
        {!compact && !menuShortcut && session.name && (
          <span className="premium-account-name">{session.name}</span>
        )}
        {!compact && !menuShortcut && role && (
          <span className="premium-role-badge">
            {labels.roleBadge.replace("{role}", roleLabel(role, locale))}
          </span>
        )}
        <ChevronDown
          className="premium-account-chevron"
          size={13}
          aria-hidden="true"
        />
      </button>
      {open &&
        createPortal(
          <div
            ref={dropdownRef}
            id={dropdownId}
            className={`premium-account-dropdown ${styles.menu}`}
            role="menu"
            aria-label={labels.userMenu}
            onKeyDown={(event) => {
              if (event.key === "Tab") {
                setOpen(false);
                buttonRef.current?.focus();
                return;
              }
              if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key))
                return;
              event.preventDefault();
              const items = Array.from(
                event.currentTarget.querySelectorAll<HTMLElement>(
                  '[role="menuitem"]',
                ),
              );
              const current = items.indexOf(
                document.activeElement as HTMLElement,
              );
              const next =
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? items.length - 1
                    : (current +
                        (event.key === "ArrowDown" ? 1 : -1) +
                        items.length) %
                      items.length;
              items[next]?.focus();
            }}
          >
            <div className="premium-account-header">
              <div className="premium-account-avatar" aria-hidden="true">
                {enhanced && initials ? (
                  <bdi>{initials}</bdi>
                ) : (
                  <UserRound size={24} />
                )}
              </div>
              <div className="premium-account-info">
                <p className="premium-account-display-name" dir="auto">
                  {session.name || (locale === "he" ? "משתמש" : "User")}
                </p>
                <div className={enhanced ? styles.context : undefined}>
                  {role && (
                    <span className="premium-account-role">
                      {roleLabel(role, locale)}
                    </span>
                  )}
                  {enhanced && areaLabel}
                </div>
              </div>
            </div>
            {!enhanced && areaLabel}
            {area !== destinationArea ? (
              <Link
                href={roleDestination}
                className="premium-account-primary-action premium-account-destination-action"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onNavigate?.();
                }}
              >
                <RoleButtonIcon size={18} aria-hidden="true" />
                <span>{roleButtonLabel}</span>
                {enhanced && (
                  <Forward
                    className={styles.arrow}
                    size={17}
                    aria-hidden="true"
                  />
                )}
              </Link>
            ) : null}
            {area !== "storefront" ? (
              <Link
                href={withLocale(locale)}
                className="premium-account-secondary-action"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onNavigate?.();
                }}
              >
                {enhanced ? (
                  <>
                    <Store size={18} aria-hidden="true" />
                    <span>{labels.switchToStorefront}</span>
                    <Forward
                      className={styles.arrow}
                      size={17}
                      aria-hidden="true"
                    />
                  </>
                ) : (
                  labels.switchToStorefront
                )}
              </Link>
            ) : null}
            <button
              type="button"
              className="premium-account-logout"
              role="menuitem"
              aria-disabled={busy}
              aria-busy={busy}
              onClick={() =>
                logout(() => {
                  setSession(ANONYMOUS_ACCOUNT_SESSION);
                  setOpen(false);
                  window.location.replace(withLocale(locale));
                })
              }
            >
              <LogOut size={18} aria-hidden="true" />
              <span>{labels.logout}</span>
            </button>
            {error && <p role="alert">{error}</p>}
          </div>,
          document.body,
        )}
    </div>
  );
}
