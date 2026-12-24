"use client";

import Link from "@/components/motion/motion-link";
import { usePathname } from "next/navigation";
import { useRouter } from "@/components/motion/use-motion-router";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Menu,
  Store,
  Wrench,
  House,
  Info,
  Phone,
  MessageSquareText,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { withLocale, type Locale } from "@/lib/i18n";
import { switchNavigationLocale } from "./switch-navigation-locale";
import { Brand } from "@/components/layout/brand";
import {
  CompactCategoryMenu,
  StoreCategoryMenu,
} from "@/components/layout/store-category-menu";
import { AccountMenu } from "@/components/layout/account-menu";
import { NavigationThemeSelector } from "./navigation-theme-selector";
import { HeaderShoppingLink } from "@/features/cart/header-shopping-link";
import {
  NavbarProductSearch,
  useProductSearchDraft,
} from "./navbar-product-search";
import { useAccountSession } from "./use-account-session";
import { useAnimationSettings } from "@/components/motion/animation-provider";

export type HeaderLabels = {
  logo: string;
  tagline: string;
  homeLabel: string;
  navLabel: string;
  nav: {
    home: string;
    services: string;
    products: string;
    about: string;
    contact: string;
  };
  actions: {
    requestQuote: string;
    account: string;
    languageSwitch: string;
    themeToggle: string;
    openMenu: string;
    closeMenu: string;
    logout: string;
    switchToStorefront: string;
    manageAccount: string;
    workerArea: string;
    adminConsole: string;
    myAccount: string;
    userMenu: string;
    roleBadge: string;
  };
};

// The search field moves from the compact panel to the bar on tablets.
// Only include controls in the current layout in the portal's tab order.
function visibleControls(panel: HTMLElement | null) {
  return Array.from(
    panel?.querySelectorAll<HTMLElement>(
      "input:not(:disabled), a[href], button:not(:disabled)",
    ) ?? [],
  ).filter((node) => node.getClientRects().length > 0);
}

export function HeaderClient({
  locale,
  labels,
  categories,
  hasAuthCookie,
}: {
  locale: Locale;
  labels: HeaderLabels;
  categories: Array<{ key: string; label: string }>;
  hasAuthCookie: boolean;
}) {
  const pathname = usePathname();
  const [session] = useAccountSession(pathname ?? "");
  const showGuestLinks = session ? !session.authenticated : !hasAuthCookie;
  const router = useRouter();
  const enhanced = useAnimationSettings().appearanceVersion === "2";
  const searchDraft = useProductSearchDraft();
  const [open, setOpen] = useState(false);
  const [productsOpen, setProductsOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const productsButton = useRef<HTMLButtonElement>(null);
  const productsMenu = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const mobileNavigationRef = useRef<HTMLDivElement>(null);
  const focusMenuOnOpen = useRef(false);
  const he = locale === "he";
  const Arrow = he ? ArrowLeft : ArrowRight;
  const accountLabels = {
    account: labels.actions.account,
    logout: labels.actions.logout,
    switchToStorefront: labels.actions.switchToStorefront,
    manageAccount: labels.actions.manageAccount,
    workerArea: labels.actions.workerArea,
    adminConsole: labels.actions.adminConsole,
    myAccount: labels.actions.myAccount,
    userMenu: labels.actions.userMenu,
    roleBadge: labels.actions.roleBadge,
  };
  const productsHref = withLocale(locale);
  const storeHref = withLocale(locale, "store");
  const navLinks = [
    { href: productsHref, label: labels.nav.products, icon: Store },
    { href: withLocale(locale, "home"), label: labels.nav.home, icon: House },
    {
      href: withLocale(locale, "services"),
      label: labels.nav.services,
      icon: Wrench,
    },
  ];
  if (showGuestLinks) {
    navLinks.push(
      {
        href: withLocale(locale, "about"),
        label: labels.nav.about,
        icon: Info,
      },
      {
        href: withLocale(locale, "contact"),
        label: labels.nav.contact,
        icon: Phone,
      },
    );
  }
  // The floating panel scrolls with the document, outside the sticky header.
  // It never creates a second scroll container or expands the header offset.
  useLayoutEffect(() => {
    if (!open) return;
    const header = headerRef.current;
    const panel = mobileNavigationRef.current;
    if (!header || !panel) return;
    const place = () => {
      panel.style.top = `${header.getBoundingClientRect().bottom + window.scrollY}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(header);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [open]);

  // Height coordinates sticky content; viewport bottom coordinates the beam.
  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const bounds = header.getBoundingClientRect();
      document.documentElement.style.setProperty(
        "--header-sticky-offset",
        `${bounds.height}px`,
      );
      document.documentElement.style.setProperty(
        "--navigation-header-edge",
        `${Math.max(0, bounds.bottom)}px`,
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(header);
    if (header.previousElementSibling)
      observer.observe(header.previousElementSibling);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule);
      document.documentElement.style.removeProperty("--header-sticky-offset");
      document.documentElement.style.removeProperty("--navigation-header-edge");
    };
  }, []);

  // Keyboard activation enters the panel. A tap leaves search unfocused so
  // opening the menu does not bring up a phone's software keyboard.
  useEffect(() => {
    if (!open || !focusMenuOnOpen.current) return;
    visibleControls(mobileNavigationRef.current)[0]?.focus({
      preventScroll: true,
    });
  }, [open]);

  useEffect(() => {
    if (!enhanced) return;
    const searchShortcut = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        (event.code !== "KeyK" && event.key.toLowerCase() !== "k") ||
        document.querySelector(
          'dialog[open], [aria-modal="true"]:not([hidden]), .premium-account-dropdown',
        ) ||
        (event.target instanceof HTMLElement &&
          (event.target.isContentEditable ||
            event.target.closest("input, textarea, select")))
      )
        return;
      event.preventDefault();
      setProductsOpen(false);
      const inline = headerRef.current?.querySelector<HTMLInputElement>(
        ".premium-header-search input",
      );
      if (inline?.getClientRects().length) {
        setOpen(false);
        inline.focus();
      } else if (mobileNavigationRef.current) {
        mobileNavigationRef.current.querySelector("input")?.focus();
      } else {
        focusMenuOnOpen.current = true;
        setOpen(true);
      }
    };
    document.addEventListener("keydown", searchShortcut);
    return () => document.removeEventListener("keydown", searchShortcut);
  }, [enhanced]);

  useEffect(() => {
    if (!open && !productsOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Escape dismisses the top account popup before its parent navigation.
      if (document.querySelector(".premium-account-dropdown")) return;
      if (productsOpen) {
        setProductsOpen(false);
        productsButton.current?.focus();
      } else {
        setOpen(false);
        menuButton.current?.focus();
      }
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (productsOpen && !productsMenu.current?.contains(target))
        setProductsOpen(false);
      if (
        open &&
        !mobileNavigationRef.current?.contains(target) &&
        !headerRef.current?.contains(target) &&
        !(
          event.target instanceof Element &&
          event.target.closest(".premium-account-dropdown")
        )
      )
        setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, productsOpen]);

  // A desktop dropdown must not retain hidden focus after the hamburger breakpoint.
  useEffect(() => {
    if (!productsOpen) return;
    const compact = window.matchMedia("(max-width: 1199px)");
    const collapse = () => {
      if (!compact.matches) return;
      setProductsOpen(false);
      menuButton.current?.focus({ preventScroll: true });
    };
    compact.addEventListener("change", collapse);
    return () => compact.removeEventListener("change", collapse);
  }, [productsOpen]);

  useEffect(() => {
    if (!open && !productsOpen) return;
    const desktop = window.matchMedia("(min-width: 1200px)");
    const collapse = () => {
      if (!desktop.matches) return;
      const focusWasInside =
        mobileNavigationRef.current?.contains(document.activeElement) ||
        document.activeElement === menuButton.current;
      setOpen(false);
      if (focusWasInside)
        headerRef.current
          ?.querySelector<HTMLElement>(".premium-desktop-nav .premium-nav-link")
          ?.focus({ preventScroll: true });
    };
    const leave = () => {
      setOpen(false);
      setProductsOpen(false);
    };
    desktop.addEventListener("change", collapse);
    window.addEventListener("popstate", leave);
    return () => {
      desktop.removeEventListener("change", collapse);
      window.removeEventListener("popstate", leave);
    };
  }, [open, productsOpen]);

  function closeNavigation() {
    setOpen(false);
    setProductsOpen(false);
  }
  function navLinksView(mobile = false) {
    return navLinks.map((link) => {
      const exact = pathname === link.href;
      const active =
        exact ||
        (link.href === productsHref
          ? pathname === storeHref || pathname.startsWith(`${storeHref}/`)
          : pathname.startsWith(`${link.href}/`));
      const Icon = link.icon;
      const linkElement = (
        <Link
          href={link.href}
          aria-current={exact ? "page" : active ? "location" : undefined}
          onClick={closeNavigation}
          className={`premium-nav-link navbar-text-link${active ? " is-active" : ""}`}
        >
          {enhanced && (
            <Icon className="premium-nav-icon" size={17} aria-hidden="true" />
          )}
          <span className="navbar-text-label" data-label={link.label}>
            <span>{link.label}</span>
          </span>
        </Link>
      );
      if (link.href !== productsHref || mobile)
        return <div key={link.href}>{linkElement}</div>;
      return (
        <div
          className="premium-nav-disclosure"
          key={link.href}
          ref={productsMenu}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node))
              setProductsOpen(false);
          }}
        >
          {linkElement}
          <button
            ref={productsButton}
            className="premium-disclosure-button"
            type="button"
            aria-label={he ? "קטגוריות החנות" : "Store categories"}
            aria-expanded={productsOpen}
            aria-controls="store-navigation"
            onClick={() => setProductsOpen((current) => !current)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowDown") return;
              event.preventDefault();
              setProductsOpen(true);
              requestAnimationFrame(() =>
                productsMenu.current
                  ?.querySelector<HTMLElement>("#store-navigation a")
                  ?.focus(),
              );
            }}
          >
            <ChevronDown size={enhanced ? 18 : 13} aria-hidden="true" />
          </button>
          {productsOpen && (
            <div
              id="store-navigation"
              className={`premium-dropdown${enhanced ? " premium-category-menu" : ""}`}
            >
              {enhanced ? (
                <StoreCategoryMenu
                  locale={locale}
                  categories={categories}
                  pathname={pathname}
                  onNavigate={closeNavigation}
                />
              ) : (
                <>
                  <p>{he ? "לכל צורך, הפתרון שלו" : "Find the right fit"}</p>
                  {categories.map(({ key, label }) => (
                    <Link
                      key={key}
                      href={withLocale(locale, `store/${key}`)}
                      prefetch={false}
                      onClick={closeNavigation}
                      className="miro-centered-control"
                    >
                      <span className="miro-control-label">{label}</span>
                      <Arrow
                        className="miro-control-end"
                        size={15}
                        aria-hidden="true"
                      />
                    </Link>
                  ))}
                  <Link
                    href={productsHref}
                    onClick={closeNavigation}
                    className="premium-dropdown-all miro-centered-control"
                  >
                    <span className="miro-control-label">
                      {he ? "לכל המוצרים" : "Explore the store"}
                    </span>
                    <Arrow
                      className="miro-control-end"
                      size={15}
                      aria-hidden="true"
                    />
                  </Link>
                </>
              )}
            </div>
          )}
        </div>
      );
    });
  }

  return (
    <>
      <div
        className="premium-topbar"
        role="region"
        aria-label={he ? "הודעות החנות" : "Store announcements"}
        suppressHydrationWarning
      >
        <div className="miro-container premium-topbar-inner">
          <span>
            <ShieldCheck size={13} aria-hidden="true" />
            {he
              ? "טכנולוגיה חכמה. שקט ביום־יום."
              : "Smarter technology. Everyday peace of mind."}
          </span>
          <span className="premium-topbar-motto" dir="ltr">
            SECURE. SMART. CONNECTED.
          </span>
        </div>
      </div>
      <header
        ref={headerRef}
        className="miro-site-header premium-header"
        onFocus={(event) => {
          if (open && event.target.closest(".premium-header-search"))
            setOpen(false);
        }}
        suppressHydrationWarning
      >
        <div className="miro-container premium-header-inner">
          <Link
            href={withLocale(locale)}
            className="premium-logo-link"
            aria-label={labels.homeLabel}
            onClick={closeNavigation}
          >
            <Brand locale={locale} />
          </Link>
          <nav className="premium-desktop-nav" aria-label={labels.navLabel}>
            {navLinksView()}
          </nav>
          <NavbarProductSearch
            locale={locale}
            draft={searchDraft}
            className="premium-header-search"
            onNavigate={closeNavigation}
          />
          <div className="premium-header-actions">
            <div className="premium-header-action-group premium-header-action-group--shopping">
              <HeaderShoppingLink
                destination="wishlist"
                locale={locale}
                current={pathname === withLocale(locale, "wishlist")}
              />
              <HeaderShoppingLink
                destination="cart"
                locale={locale}
                current={pathname === withLocale(locale, "cart")}
              />
              {showGuestLinks && (
                <Link
                  href={withLocale(locale, "contact")}
                  className="miro-button miro-button-primary premium-quote-action"
                >
                  <span>{labels.actions.requestQuote}</span>
                  <Arrow size={16} aria-hidden="true" />
                </Link>
              )}
            </div>
            <div className="premium-header-action-group premium-header-action-group--personal">
              <AccountMenu
                locale={locale}
                onNavigate={closeNavigation}
                labels={accountLabels}
                compact
              />
              <button
                type="button"
                className="premium-language premium-icon-button"
                onClick={() => {
                  closeNavigation();
                  switchNavigationLocale(pathname, he ? "en" : "he", router);
                }}
                aria-label={he ? "EN — Switch to English" : "עב — מעבר לעברית"}
              >
                {he ? "EN" : "עב"}
              </button>
              <NavigationThemeSelector
                locale={locale}
                label={labels.actions.themeToggle}
              />
            </div>
            <button
              ref={menuButton}
              type="button"
              className="premium-mobile-toggle premium-icon-button"
              aria-label={
                open ? labels.actions.closeMenu : labels.actions.openMenu
              }
              aria-expanded={open}
              aria-controls="mobile-navigation"
              onClick={(event) => {
                focusMenuOnOpen.current = event.detail === 0;
                if (!open && !focusMenuOnOpen.current)
                  event.currentTarget.focus({ preventScroll: true });
                setOpen(!open);
              }}
              onKeyDown={(event) => {
                if (
                  !open ||
                  !["ArrowDown", "Tab"].includes(event.key) ||
                  event.shiftKey
                )
                  return;
                event.preventDefault();
                visibleControls(mobileNavigationRef.current)[0]?.focus();
              }}
            >
              {open ? (
                <X size={22} aria-hidden="true" />
              ) : (
                <Menu size={22} aria-hidden="true" />
              )}
              {enhanced && (
                <span aria-hidden="true" className="premium-toggle-label">
                  {open ? (he ? "סגירה" : "Close") : he ? "תפריט" : "Menu"}
                </span>
              )}
            </button>
          </div>
        </div>
        {open &&
          createPortal(
            <div
              id="mobile-navigation"
              ref={mobileNavigationRef}
              role="region"
              aria-label={labels.navLabel}
              className="premium-mobile-navigation"
              suppressHydrationWarning
              onKeyDown={(event) => {
                if (event.key !== "Tab") return;
                const controls = visibleControls(event.currentTarget);
                if (event.shiftKey && document.activeElement === controls[0]) {
                  event.preventDefault();
                  menuButton.current?.focus();
                } else if (
                  !event.shiftKey &&
                  document.activeElement === controls[controls.length - 1]
                ) {
                  event.preventDefault();
                  setOpen(false);
                  document
                    .getElementById("main-content")
                    ?.focus({ preventScroll: true });
                }
              }}
              onBlur={(event) => {
                const next = event.relatedTarget;
                if (
                  next instanceof Element &&
                  !event.currentTarget.contains(next) &&
                  !headerRef.current?.contains(next) &&
                  !next.closest(".premium-account-dropdown")
                )
                  setOpen(false);
              }}
            >
              <div className="miro-container premium-mobile-navigation-inner">
                <NavbarProductSearch
                  locale={locale}
                  draft={searchDraft}
                  className="premium-mobile-search"
                  onNavigate={closeNavigation}
                />
                <nav aria-label={labels.navLabel}>{navLinksView(true)}</nav>
                {enhanced && categories.length > 0 && (
                  <CompactCategoryMenu
                    locale={locale}
                    categories={categories}
                    pathname={pathname}
                    onNavigate={closeNavigation}
                  />
                )}
                <div className="premium-mobile-utilities">
                  <div className="premium-mobile-shortcuts">
                    <HeaderShoppingLink
                      destination="wishlist"
                      locale={locale}
                      current={pathname === withLocale(locale, "wishlist")}
                      inMenu
                      onNavigate={closeNavigation}
                    />
                    <AccountMenu
                      locale={locale}
                      menuShortcut={enhanced}
                      labels={accountLabels}
                      onNavigate={closeNavigation}
                    />
                  </div>
                  {showGuestLinks && (
                    <Link
                      href={withLocale(locale, "contact")}
                      className="miro-button miro-button-primary"
                      onClick={closeNavigation}
                    >
                      <span>{labels.actions.requestQuote}</span>
                      {enhanced ? (
                        <MessageSquareText size={17} aria-hidden="true" />
                      ) : (
                        <Check size={16} aria-hidden="true" />
                      )}
                    </Link>
                  )}
                </div>
              </div>
            </div>,
            document.body,
          )}
      </header>
    </>
  );
}
