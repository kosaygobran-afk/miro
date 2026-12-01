-- INFRA_DB: restore a partial category index for catalog lookups.
--
-- The public catalog only ever reads active products for a given category
-- (policy "Public can view active products" uses is_active = true), so a
-- partial index on products(category_id) restricted to active rows is smaller
-- and stays correct as products are hidden or unpublished.
--
-- Forward-only and additive: the existing non-partial products_category_id_idx
-- installed by the Phase 2 foundation is intentionally retained. Nothing here
-- is dropped or rewritten.
create index if not exists products_category_id_active_idx
  on public.products(category_id)
  where is_active = true;
