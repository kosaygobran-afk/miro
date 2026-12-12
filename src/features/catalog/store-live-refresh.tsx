"use client";

import { useEffect } from "react";
import { useRouter } from "@/components/motion/use-motion-router";
import { getClient } from "@/lib/supabase/client";

const RECONCILE_INTERVAL_MS = 120_000;

/** Refresh a public page when the catalog and design version changes. */
export function StoreLiveRefresh({
  reconcilePromotions = true,
}: {
  reconcilePromotions?: boolean;
} = {}) {
  const router = useRouter();
  const refreshRouter = router.refresh;

  useEffect(() => {
    const hasPublicKey = Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    );
    if (!hasPublicKey) return;
    const client = getClient();
    let disposed = false;
    let checking = false;
    let version: number | null = null;
    let renderedVersion: number | null = null;
    let refreshedAt = Date.now();
    let pending: ReturnType<typeof setTimeout> | null = null;
    let leaving = false;
    let navigatingUntil = 0;
    const canRefresh = () =>
      !disposed &&
      !leaving &&
      document.visibilityState === "visible" &&
      Date.now() >= navigatingUntil;
    const needsRefresh = () =>
      version !== renderedVersion ||
      // Scheduled promotions and private role prices do not all emit the public
      // signal. Reconcile them periodically once popup interaction has ended.
      (reconcilePromotions &&
        Date.now() - refreshedAt >= RECONCILE_INTERVAL_MS &&
        !document.querySelector(
          ".sf-hover-preview, [data-preview-intent], [data-rail-pressing], [data-rail-dragging], [data-rail-coasting]",
        ));
    const refresh = () => {
      if (!canRefresh() || !needsRefresh() || pending) return;
      pending = setTimeout(() => {
        pending = null;
        if (!canRefresh() || !needsRefresh()) return;
        renderedVersion = version;
        refreshedAt = Date.now();
        refreshRouter();
      }, 250);
    };
    // A route change can discard a concurrent RSC refresh. Never mark a
    // deferred version as rendered. A canceled navigation can retry on poll.
    const cancelPending = () => {
      if (pending) clearTimeout(pending);
      pending = null;
    };
    const onNavigation = () => {
      navigatingUntil = Date.now() + 2000;
      cancelPending();
    };
    const onPageHide = () => {
      leaving = true;
      cancelPending();
    };
    const observeVersion = (next: unknown, fromUpdate = false) => {
      if (disposed || typeof next !== "number" || !Number.isSafeInteger(next))
        return;
      if (version === null) {
        version = next;
        // The first read establishes a baseline. A real UPDATE still needs a
        // refresh if it beats that read; it happened after this page was loaded.
        if (!fromUpdate) renderedVersion = next;
      } else if (next > version) {
        version = next;
      }
      refresh();
    };
    const checkVersion = async () => {
      if (checking || !canRefresh()) return;
      checking = true;
      try {
        const { data, error } = await client
          .from("store_catalog_version")
          .select("version")
          .eq("id", 1)
          .abortSignal(AbortSignal.timeout(10_000))
          .single();
        if (!error) observeVersion(data?.version);
      } catch {
        // Keep the rendered catalog on an outage; the next read can recover.
      } finally {
        checking = false;
      }
    };
    // The subscribed row contains only a version and timestamp; private
    // product fields never enter the public Realtime publication.
    const channel = client
      .channel("store-catalog-version")
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "store_catalog_version",
        },
        (payload) => observeVersion(payload.new.version, true),
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void checkVersion();
      });
    const poll = setInterval(checkVersion, 15000);
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      leaving = false;
      navigatingUntil = 0;
      void checkVersion();
    };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("miro-navigation-start", onNavigation);
    window.addEventListener("popstate", onNavigation);
    document.addEventListener("visibilitychange", checkVersion);
    window.addEventListener("focus", checkVersion);
    void checkVersion();
    return () => {
      disposed = true;
      cancelPending();
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("miro-navigation-start", onNavigation);
      window.removeEventListener("popstate", onNavigation);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", checkVersion);
      window.removeEventListener("focus", checkVersion);
      void client.removeChannel(channel);
    };
  }, [reconcilePromotions, refreshRouter]);

  return null;
}
