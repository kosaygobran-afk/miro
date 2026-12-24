"use client";

import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import Link from "@/components/motion/motion-link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { roleLabel, type AppRole } from "@/lib/roles";
import { withLocale, type Locale } from "@/lib/i18n";
import { BrandArtwork, BrandMark } from "@/components/brand/brand-artwork";
import { AdminNav } from "@/components/management/admin-nav";
import { Drawer } from "@/components/management/ui/drawer";
import { OverlayStackProvider } from "@/components/management/ui/overlay-stack";
import { ManagementTopbar } from "./management-topbar";
import { mgmtShellCopy } from "./nav-config";
import { WorkspaceProvider } from "./workspace-context";
import { OverflowText } from "../ui/overflow-text";
import { ManagementToolProvider } from "@/components/management/tools/management-tool-provider";

const COLLAPSE_STORAGE_KEY = "miro.mgmt.sidebar-collapsed";
const COLLAPSE_CHANGE_EVENT = "miro:mgmt-sidebar-collapse";

let memoryCollapsed: boolean | null = null;
const collapseListeners = new Set<() => void>();

function subscribeCollapsed(onStoreChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== COLLAPSE_STORAGE_KEY && event.key !== null) return;
    memoryCollapsed = event.newValue === "1";
    onStoreChange();
  };
  collapseListeners.add(onStoreChange);
  window.addEventListener("storage", onStorage);
  window.addEventListener(COLLAPSE_CHANGE_EVENT, onStoreChange);
  return () => {
    collapseListeners.delete(onStoreChange);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(COLLAPSE_CHANGE_EVENT, onStoreChange);
  };
}

function readCollapsed() {
  if (memoryCollapsed !== null) return memoryCollapsed;
  try {
    return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function persistCollapsed(next: boolean) {
  memoryCollapsed = next;
  try {
    window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? "1" : "0");
  } catch {
    // Storage unavailable (private mode): the preference still applies
    // in-memory for this session.
  }
  collapseListeners.forEach((listener) => listener());
}

export type ManagementShellProps = {
  locale: Locale;
  role: AppRole;
  userName: string;
  userEmail: string;
  userId: string;
  children: ReactNode;
};

/**
 * Management app shell: persistent collapsible sidebar on desktop (inline
 * start edge, RTL-aware), an accessible drawer on mobile/tablet, a consistent
 * top bar, and the routed feature panel in the main content area.
 *
 * Collapse state persists in localStorage. The server snapshot always renders
 * the expanded state to stay hydration-safe; the stored preference is applied
 * as soon as the client hydrates.
 */
export function ManagementShell({
  locale,
  role,
  userName,
  userEmail,
  userId,
  children,
}: ManagementShellProps) {
  const collapsed = useSyncExternalStore(
    subscribeCollapsed,
    readCollapsed,
    () => false,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Safari can include the keyboard in the reported landscape height after
  // rotation. Align the active page field at the reading edge once it settles.
  useEffect(() => {
    const shortScreen = window.matchMedia(
      "(pointer: coarse) and (orientation: landscape) and (max-height: 500px)",
    );
    const viewport = window.visualViewport;
    let timer: number | undefined;
    const reposition = () => {
      window.clearTimeout(timer);
      const field = document.activeElement;
      if (
        !(field instanceof HTMLElement) ||
        !field.matches(".mgmt-shell__main :is(input,textarea)") ||
        field.closest('[role="dialog"]')
      )
        return;
      timer = window.setTimeout(() => {
        if (
          shortScreen.matches &&
          document.activeElement === field &&
          (!viewport || viewport.scale === 1)
        ) {
          field.scrollIntoView({
            block: "start",
            inline: "nearest",
            behavior: "instant",
          });
        }
      }, 180);
    };
    window.addEventListener("orientationchange", reposition);
    viewport?.addEventListener("resize", reposition);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("orientationchange", reposition);
      viewport?.removeEventListener("resize", reposition);
    };
  }, []);

  const toggleCollapsed = useCallback(() => {
    persistCollapsed(!readCollapsed());
  }, []);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  useEffect(() => {
    // A rotated tablet can cross into the persistent sidebar layout.
    const desktop = window.matchMedia("(min-width: 1024px)");
    const reconcile = () => {
      if (desktop.matches) closeDrawer();
    };
    desktop.addEventListener("change", reconcile);
    return () => desktop.removeEventListener("change", reconcile);
  }, [closeDrawer]);

  const CollapseIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const initials =
    (userName || userEmail)
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?";

  return (
    <WorkspaceProvider locale={locale} role={role}>
      <OverlayStackProvider>
        <ManagementToolProvider userId={userId} locale={locale}>
          <div
            className="mgmt-shell"
            data-sidebar={collapsed ? "collapsed" : "expanded"}
          >
            <aside
              className="mgmt-sidebar"
              aria-label={mgmtShellCopy.navLabel[locale]}
            >
              <div className="mgmt-sidebar__brand">
                <Link
                  href={withLocale(locale, "admin")}
                  className="mgmt-sidebar__brand-link"
                  aria-label={`${mgmtShellCopy.brandName[locale]} — ${mgmtShellCopy.brandTagline[locale]}`}
                >
                  <span className="mgmt-sidebar__brand-mark" aria-hidden="true">
                    <BrandMark />
                  </span>
                  <span className="mgmt-sidebar__brand-text">
                    <span className="mgmt-sidebar__brand-name">
                      <BrandArtwork locale={locale} compact />
                    </span>
                    <span className="mgmt-sidebar__brand-tagline">
                      {mgmtShellCopy.brandTagline[locale]}
                    </span>
                  </span>
                </Link>
                <button
                  type="button"
                  className="mgmt-sidebar__collapse"
                  onClick={toggleCollapsed}
                  aria-label={
                    collapsed
                      ? mgmtShellCopy.expandSidebar[locale]
                      : mgmtShellCopy.collapseSidebar[locale]
                  }
                  title={
                    collapsed
                      ? mgmtShellCopy.expandSidebar[locale]
                      : mgmtShellCopy.collapseSidebar[locale]
                  }
                  aria-expanded={!collapsed}
                >
                  <CollapseIcon
                    size={18}
                    aria-hidden="true"
                    className="mgmt-sidebar__collapse-icon"
                  />
                </button>
              </div>
              <div className="mgmt-sidebar__nav">
                <AdminNav locale={locale} role={role} collapsed={collapsed} />
              </div>
              <div
                className="mgmt-sidebar__footer"
                role="group"
                aria-label={`${userName || userEmail} · ${roleLabel(role, locale)}`}
                title={`${userName || userEmail} · ${roleLabel(role, locale)}`}
              >
                <span className="mgmt-sidebar__avatar" aria-hidden="true">
                  {initials}
                </span>
                <span className="mgmt-sidebar__identity">
                  <span className="mgmt-sidebar__identity-name">
                    <OverflowText
                      text={userName || userEmail}
                      focusable={false}
                    />
                  </span>
                  <span className={`mgmt-role-badge mgmt-role-badge--${role}`}>
                    {roleLabel(role, locale)}
                  </span>
                </span>
              </div>
            </aside>

            <div className="mgmt-shell__body">
              <ManagementTopbar
                locale={locale}
                role={role}
                userId={userId}
                userName={userName}
                userEmail={userEmail}
                navOpen={drawerOpen}
                onOpenNav={() => setDrawerOpen(true)}
              />
              <div className="mgmt-shell__main">{children}</div>
            </div>

            <Drawer
              open={drawerOpen}
              onClose={closeDrawer}
              title={mgmtShellCopy.brandTagline[locale]}
              side="start"
              closeLabel={mgmtShellCopy.closeNavigation[locale]}
              className="mgmt-drawer--nav"
            >
              {drawerOpen && (
                <AdminNav
                  locale={locale}
                  role={role}
                  onNavigate={closeDrawer}
                />
              )}
            </Drawer>
          </div>
        </ManagementToolProvider>
      </OverlayStackProvider>
    </WorkspaceProvider>
  );
}
