"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { SearchShortcut } from "@/components/layout/search-shortcut";
import Link from "@/components/motion/motion-link";
import {
  Search,
  PackagePlus,
  Settings,
  SlidersHorizontal,
  ArrowUpRight,
  Lock,
  ReceiptText,
  Calculator,
} from "lucide-react";
import type { Locale } from "@/lib/i18n";
import type { AppRole } from "@/lib/roles";
import { Dialog } from "../ui/dialog";
import { SearchField } from "../ui/search-field";
import { matchingSettings, normalizeSearch } from "../settings-directory";
import { usePathname } from "next/navigation";
import { IconAction } from "../ui/icon-action";
import { useManagementTools } from "@/components/management/tools/management-tool-provider";
import {
  mgmtNavItems,
  mgmtNavItemLabel,
  mgmtNavItemSubtitle,
  mgmtNavSectionLabel,
} from "./nav-config";

const storageKey = "miro.mgmt.density";
let densityFallback: "comfortable" | "compact" = "compact";
function subscribe(callback: () => void) {
  window.addEventListener("miro:mgmt-density", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("miro:mgmt-density", callback);
    window.removeEventListener("storage", callback);
  };
}
function readDensity() {
  try {
    return localStorage.getItem(storageKey) === "comfortable"
      ? "comfortable"
      : "compact";
  } catch {
    return densityFallback;
  }
}

function chooseDensity(value: "comfortable" | "compact") {
  densityFallback = value;
  try {
    localStorage.setItem(storageKey, value);
  } catch {
    /* The choice still applies during this visit. */
  }
  const shell = document.querySelector<HTMLElement>(".mgmt-shell");
  if (shell) shell.dataset.density = value;
  window.dispatchEvent(new Event("miro:mgmt-density"));
}

// Index labels and keywords only. Never send a typed query to the server.
function findDestinations(locale: Locale, role: AppRole, query: string) {
  const terms = normalizeSearch(query).split(/\s+/).filter(Boolean);
  const settings = matchingSettings(locale, role === "ceo", terms).flatMap(
    (group) => group.destinations,
  );
  const pages = mgmtNavItems
    .filter((item) => {
      const text = normalizeSearch(
        [
          item.key,
          ...(["en", "he"] as const).flatMap((lang) => [
            mgmtNavItemLabel(item.key, lang),
            mgmtNavItemSubtitle(item.key, lang),
            mgmtNavSectionLabel(item.section, lang),
          ]),
        ].join(" "),
      );
      return (
        terms.every((term) => text.includes(term)) ||
        settings.some((entry) => entry.key === item.key)
      );
    })
    .map((item) => ({
      href: `/${locale}${item.href}`,
      label: mgmtNavItemLabel(item.key, locale),
      group: mgmtNavSectionLabel(item.section, locale),
      icon: item.icon,
      restricted: item.ceoOnly && role !== "ceo",
    }));
  const shortcuts = settings
    .filter((entry) => !entry.key)
    .map((entry) => ({
      href: entry.local ? `/${locale}/admin/settings${entry.href}` : entry.href,
      label: entry.label,
      group: mgmtNavItemLabel("settings", locale),
      icon: Settings,
      restricted: role !== "ceo" && !entry.href.endsWith("settings-glass"),
    }));
  if (
    terms.every((term) =>
      "new add create product הוספה הוספת מוצר חדש".includes(term),
    )
  ) {
    shortcuts.unshift({
      href: `/${locale}/admin/products/new`,
      label: locale === "he" ? "הוספת מוצר" : "Add product",
      group: mgmtNavItemLabel("products", locale),
      icon: PackagePlus,
      restricted: false,
    });
  }
  const matches = [...pages, ...shortcuts];
  if (!terms.length) return matches;
  const score = (label: string) =>
    normalizeSearch(label) === terms.join(" ")
      ? 2
      : terms.every((term) => normalizeSearch(label).includes(term))
        ? 1
        : 0;
  return matches.sort((a, b) => score(b.label) - score(a.label));
}

export function WorkspaceTools({
  locale,
  role,
  onNavigate,
  finderSlot,
}: {
  locale: Locale;
  role: AppRole;
  onNavigate: () => void;
  finderSlot: HTMLElement | null;
}) {
  const he = locale === "he";
  const [searchOpen, setSearchOpen] = useState(false);
  const finderButton = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState("");
  const results = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const [destination, setDestination] = useState("");
  // Route content may mount after the finder has released the modal focus trap.
  // Settings above the target can expand again when their initial reads finish.
  useEffect(() => {
    if (!destination || searchOpen) return;
    const [path, id] = destination.split("#");
    const main = document.querySelector<HTMLElement>(".mgmt-shell__main");
    if (!id || pathname !== path || !main) return;
    let frame = 0;
    const controller = new AbortController();
    const align = () => {
      if (location.hash !== "#" + id) return;
      const target = document.getElementById(id);
      if (!target || !main.contains(target)) return;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start", behavior: "instant" });
    };
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(align);
    });
    observer.observe(main);
    const stop = () => {
      controller.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
    for (const event of ["pointerdown", "keydown", "wheel", "touchstart"])
      window.addEventListener(event, stop, {
        capture: true,
        signal: controller.signal,
      });
    const timeout = setTimeout(stop, 8000);
    return () => {
      clearTimeout(timeout);
      stop();
    };
  }, [destination, pathname, searchOpen]);
  function closeFinder() {
    setSearchOpen(false);
    setQuery("");
  }
  // The dialog restores the original opener. A breakpoint can replace it
  // with a new button while the user is typing. Wait for inert to clear.
  useEffect(() => {
    if (!searchOpen) return;
    const opener = finderButton.current;
    const bar = opener?.closest(".mgmt-topbar");
    if (!bar || !opener?.getClientRects().length) return;
    return () => {
      if (opener?.isConnected && opener.getClientRects().length) return;
      requestAnimationFrame(() => {
        const focused = document.activeElement;
        if (
          focused &&
          focused !== document.body &&
          !focused.closest("[hidden], [inert]")
        )
          return;
        const button = bar.querySelector<HTMLElement>(".mgmt-workspace-search");
        const target = button?.getClientRects().length
          ? button
          : bar.querySelector<HTMLElement>(".mgmt-topbar__controls-toggle");
        target?.focus({ preventScroll: true });
      });
    };
  }, [searchOpen]);
  const { toggleTool, restoreTool, getToolState, getLabels } =
    useManagementTools();
  const posState = getToolState("pos");
  const calcState = getToolState("calculator");
  function activateTool(tool: "pos" | "calculator") {
    const state = getToolState(tool);
    onNavigate();
    if (state?.open && state.minimized) restoreTool(tool);
    else toggleTool(tool);
  }
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !event.defaultPrevented &&
        !event.isComposing &&
        !event.altKey &&
        !event.shiftKey &&
        !event.repeat &&
        (event.metaKey || event.ctrlKey) &&
        (event.code === "KeyK" || event.key.toLowerCase() === "k")
      ) {
        // Do not steal an editing shortcut or open over an existing modal.
        const target = event.target as HTMLElement;
        if (
          target.matches("input, textarea, select") ||
          target.isContentEditable ||
          document.querySelector(
            ".mgmt-drawer-root--open, .mgmt-dialog-root--open",
          )
        )
          return;
        event.preventDefault();
        setDestination("");
        setSearchOpen(true);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
  const entries = searchOpen ? findDestinations(locale, role, query) : [];

  const finder = (
    <button
      ref={finderButton}
      type="button"
      className="mgmt-workspace-search"
      aria-keyshortcuts="Control+k Meta+k"
      aria-haspopup="dialog"
      title={
        he
          ? "חיפוש עמודים והגדרות (Ctrl / ⌘ K)"
          : "Find pages and settings (Ctrl / ⌘ K)"
      }
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        setDestination("");
        setSearchOpen(true);
      }}
      aria-label={he ? "חיפוש עמוד בסביבת העבודה" : "Find a workspace page"}
    >
      <Search size={17} aria-hidden="true" />
      <span>{he ? "חיפוש עמודים" : "Find pages"}</span>
      <SearchShortcut />
    </button>
  );
  return (
    <>
      {finderSlot ? createPortal(finder, finderSlot) : finder}
      {/* POS and Calculator buttons */}
      <IconAction
        label={getLabels("pos").open}
        className="mgmt-topbar__pos"
        aria-pressed={!!posState?.open && !posState.minimized}
        onClick={() => activateTool("pos")}
      >
        <ReceiptText size={18} aria-hidden="true" />
        <span className="mgmt-tool-label">{he ? "קופה" : "POS"}</span>
      </IconAction>
      <IconAction
        label={getLabels("calculator").open}
        aria-pressed={!!calcState?.open && !calcState.minimized}
        onClick={() => activateTool("calculator")}
      >
        <Calculator size={18} aria-hidden="true" />
        <span className="mgmt-tool-label">{he ? "מחשבון" : "Calculator"}</span>
      </IconAction>
      <Dialog
        open={searchOpen}
        onClose={closeFinder}
        title={he ? "חיפוש עמודים והגדרות" : "Find pages and settings"}
        className="mgmt-finder-dialog"
        closeLabel={he ? "סגירה" : "Close"}
        size="md"
      >
        <div
          className="mgmt-workspace-finder"
          onKeyDown={(event) => {
            if (
              event.nativeEvent.isComposing ||
              event.altKey ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey
            )
              return;
            const links = Array.from(
              results.current?.querySelectorAll("a") ?? [],
            );
            const target = event.target as HTMLElement;
            const index = links.indexOf(target as HTMLAnchorElement);
            const searching = target.tagName === "INPUT";
            if (!links.length || (!searching && index < 0)) return;
            if (searching && event.key === "Enter") {
              event.preventDefault();
              links[0].click();
            } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              if (
                (event.key === "ArrowUp" && index === 0) ||
                (event.key === "ArrowDown" && index === links.length - 1)
              )
                event.currentTarget.querySelector("input")?.focus();
              else
                links[
                  event.key === "ArrowDown"
                    ? index + 1
                    : searching
                      ? links.length - 1
                      : index - 1
                ]?.focus();
            }
          }}
        >
          <SearchField
            label={he ? "חיפוש עמוד" : "Search pages"}
            placeholder={
              he ? "חיפוש עמודים והגדרות…" : "Search pages and settings…"
            }
            value={query}
            autoComplete="off"
            data-initial-focus=""
            onValueChange={(value) => {
              setQuery(value);
              if (results.current) results.current.scrollTop = 0;
            }}
          />
          <div className="mgmt-workspace-finder__help">
            <span role="status">
              {entries.length
                ? he
                  ? `${entries.length} תוצאות`
                  : `${entries.length} results`
                : he
                  ? "לא נמצאו תוצאות. נסו מילה אחרת."
                  : "No matches. Try a different word."}
            </span>
            {entries.length > 0 && (
              <span>
                {he
                  ? "↑ ↓ לבחירה · Enter לפתיחה"
                  : "↑ ↓ to select · Enter to open"}
              </span>
            )}
          </div>
          <div ref={results} className="mgmt-workspace-finder__results">
            {entries.map(({ icon: Icon, href, group, label, restricted }) => (
              <Link
                key={href}
                href={href}
                prefetch={false}
                className="mgmt-workspace-finder__link"
                aria-current={pathname === href ? "page" : undefined}
                onNavigate={() => {
                  setDestination(href.includes("#") ? href : "");
                  closeFinder();
                  onNavigate();
                }}
              >
                <span className="mgmt-workspace-finder__icon">
                  <Icon size={19} aria-hidden="true" />
                </span>
                <span className="mgmt-workspace-finder__text">
                  <strong>{label}</strong>
                  <span>
                    {group}
                    {restricted &&
                      (he ? " · עריכה למנכ״ל בלבד" : " · CEO editing only")}
                  </span>
                </span>
                {restricted ? (
                  <Lock size={15} aria-hidden="true" />
                ) : (
                  <ArrowUpRight size={15} aria-hidden="true" />
                )}
              </Link>
            ))}
          </div>
        </div>
      </Dialog>
    </>
  );
}

/** Display preferences stay with the theme and motion controls in the topbar. */
export function WorkspaceDisplay({ locale }: { locale: Locale }) {
  const he = locale === "he";
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const density = useSyncExternalStore(subscribe, readDensity, () => "compact");
  useEffect(() => {
    const shell = document.querySelector<HTMLElement>(".mgmt-shell");
    if (shell) shell.dataset.density = density;
  }, [density]);

  return (
    <>
      <IconAction
        label={he ? "תצוגת סביבת העבודה" : "Workspace display"}
        aria-haspopup="dialog"
        onClick={() => setPreferencesOpen(true)}
      >
        <SlidersHorizontal size={18} aria-hidden="true" />
        <span className="mgmt-tool-label">{he ? "תצוגה" : "Display"}</span>
      </IconAction>
      <Dialog
        open={preferencesOpen}
        onClose={() => setPreferencesOpen(false)}
        title={he ? "תצוגת סביבת העבודה" : "Workspace display"}
        className="mgmt-display-dialog"
        closeLabel={he ? "סגירה" : "Close"}
      >
        <fieldset className="mgmt-workspace-preferences">
          <legend>{he ? "צפיפות התצוגה" : "Display density"}</legend>
          {(
            [
              [
                "comfortable",
                he ? "מרווחת" : "Comfortable",
                he
                  ? "מרווחים נדיבים בין שורות ונתונים."
                  : "More breathing room between rows and figures.",
              ],
              [
                "compact",
                he ? "קומפקטית" : "Compact",
                he
                  ? "יותר נתונים על המסך, עם כפתורים בגודל נגיש."
                  : "More data on screen, with accessible control sizes.",
              ],
            ] as const
          ).map(([value, label, description]) => (
            <label key={value} className="mgmt-workspace-preferences__choice">
              <span
                className="mgmt-density-preview"
                data-sample={value}
                aria-hidden="true"
              >
                {Array.from({ length: value === "compact" ? 5 : 3 }, (_, i) => (
                  <i key={i} />
                ))}
              </span>
              <input
                type="radio"
                name="workspace-density"
                value={value}
                checked={density === value}
                onChange={() => chooseDensity(value)}
              />
              <span>
                <strong>{label}</strong>
                <span>{description}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <p className="mgmt-workspace-note">
          {he
            ? "שנה ערכת צבעים בסרגל העליון. לחצן ההשהיה עוצר טקסט נע בכל סביבת העבודה."
            : "Choose a theme in the top bar. Its pause control stops moving text across the workspace."}
        </p>
      </Dialog>
    </>
  );
}
