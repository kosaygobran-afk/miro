"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Locale } from "@/lib/i18n";

type Batch<T, Extra> = { rows: T[]; total: number; extra: Extra };

/** Fetch just one batch on entry or expansion. Keep local filters and paging
 * over the loaded rows. A refresh replaces the snapshot only after success. */
export function useDirectory<T extends { id: string }, Extra>(
  locale: Locale,
  read: (offset: number, signal: AbortSignal) => Promise<Batch<T, Extra>>,
) {
  const [data, setData] = useState<Batch<T, Extra> | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);

  const load = useCallback(
    async (previous?: Batch<T, Extra>, refreshCount = 0) => {
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      const { signal } = controller;
      setBusy(true);
      setError("");
      try {
        const rows = [...(previous?.rows ?? [])];
        const ids = new Set(rows.map((row) => row.id));
        let batch: Batch<T, Extra>;
        do {
          batch = await read(rows.length, signal);
          if (signal.aborted) return;
          if (
            (previous && previous.total !== batch.total) ||
            (!batch.rows.length && rows.length < batch.total)
          )
            throw new Error("Directory changed");
          for (const row of batch.rows) {
            if (ids.has(row.id)) throw new Error("Directory changed");
            ids.add(row.id);
            rows.push(row);
          }
        } while (rows.length < Math.min(refreshCount, batch.total));
        setData({ ...batch, rows });
      } catch {
        if (!signal.aborted)
          setError(
            locale === "he"
              ? "לא ניתן לעדכן את הרשימה. נסו לרענן אותה."
              : "Couldn’t update the list. Try refreshing it.",
          );
      } finally {
        if (!signal.aborted) setBusy(false);
      }
    },
    [locale, read],
  );

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void load();
    });
    return () => {
      active = false;
      request.current?.abort();
    };
  }, [load]);

  return {
    rows: data?.rows ?? [],
    extra: data?.extra,
    total: data?.total ?? 0,
    loading: !data && busy,
    busy,
    error,
    loadMore: () => load(data ?? undefined),
    refresh: () => load(undefined, data?.rows.length),
  };
}
