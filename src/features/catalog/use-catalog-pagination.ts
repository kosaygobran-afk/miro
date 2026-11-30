import { useCallback, useMemo, useState } from "react";
import type { Product } from "./product-data";

const BATCH_SIZE = 12;

type PendingBatch = {
  catalog: Product[];
  end: number;
  waiting: ReadonlySet<string>;
  requested: boolean;
};

type CatalogPage = {
  limit: number;
  pending: PendingBatch | null;
  revealed: { catalog: Product[]; start: number } | null;
};

const firstPage: CatalogPage = {
  limit: BATCH_SIZE,
  pending: null,
  revealed: null,
};

function updateBatch(page: CatalogPage, batch: PendingBatch): CatalogPage {
  if (!batch.requested || batch.waiting.size)
    return { ...page, pending: batch };

  return {
    limit: batch.end,
    pending: null,
    revealed: { catalog: batch.catalog, start: page.limit },
  };
}

export function useCatalogPagination(catalog: Product[]) {
  const [page, setPage] = useState(firstPage);
  // A refreshed or reordered result set cannot reveal a previously staged batch.
  const pending = page.pending?.catalog === catalog ? page.pending : null;
  const revealedFrom =
    page.revealed?.catalog === catalog ? page.revealed.start : null;
  const renderedCount = pending?.end ?? page.limit;

  const prepare = useCallback(
    (requested: boolean) => {
      setPage((current) => {
        if (current.limit >= catalog.length) return current;
        const existing =
          current.pending?.catalog === catalog ? current.pending : null;
        if (existing) {
          return requested && !existing.requested
            ? updateBatch(current, { ...existing, requested })
            : current;
        }

        const end = Math.min(current.limit + BATCH_SIZE, catalog.length);
        return updateBatch(current, {
          catalog,
          end,
          waiting: new Set(
            catalog.slice(current.limit, end).map(({ id }) => id),
          ),
          requested,
        });
      });
    },
    [catalog],
  );

  const settleImage = useCallback(
    (id: string) => {
      setPage((current) => {
        const batch = current.pending;
        if (batch?.catalog !== catalog || !batch.waiting.has(id))
          return current;

        const waiting = new Set(batch.waiting);
        waiting.delete(id);
        return updateBatch(current, { ...batch, waiting });
      });
    },
    [catalog],
  );

  const cancelPreparation = useCallback(() => {
    setPage((current) =>
      current.pending && !current.pending.requested
        ? { ...current, pending: null }
        : current,
    );
  }, []);

  const reset = useCallback(() => setPage(firstPage), []);
  const products = useMemo(
    () => catalog.slice(0, renderedCount),
    [catalog, renderedCount],
  );

  return {
    products,
    limit: page.limit,
    loading: pending?.requested === true,
    revealedFrom,
    prepare,
    settleImage,
    cancelPreparation,
    reset,
  };
}
