begin;
set local lock_timeout = '5s';
set local search_path = '';

-- The account layout already denies inactive users. Apply the same condition
-- to direct Data API requests with an existing session. Restrictive policies
-- preserve the installed ownership, management and catalog-visibility rules.
create policy "Active accounts can read requests" on public.service_requests
  as restrictive for select to authenticated
  using ((select public.active_app_role()) is not null);

create policy "Active accounts can read orders" on public.orders
  as restrictive for select to authenticated
  using ((select public.active_app_role()) is not null);

create policy "Active accounts can read order items" on public.order_items
  as restrictive for select to authenticated
  using ((select public.active_app_role()) is not null);

create policy "Active accounts can read invoices" on public.invoices
  as restrictive for select to authenticated
  using ((select public.active_app_role()) is not null);

create policy "Active accounts can use saved products" on public.saved_products
  as restrictive for all to authenticated
  using ((select public.active_app_role()) is not null)
  with check ((select public.active_app_role()) is not null);

-- Read role pricing only with an active account whose current role matches.
-- The linked project also checks catalog visibility in the installed policy.
do $$
declare installed_predicate text;
begin
  select pg_get_expr(polqual, polrelid) into strict installed_predicate
    from pg_policy
    where polrelid = 'public.product_prices'::regclass
      and polname = 'Users view their role prices' and polcmd = 'r' and polpermissive;
  if installed_predicate is null then
    raise exception 'Role-price policy has no read predicate';
  end if;
  execute format(
    'alter policy "Users view their role prices" on public.product_prices to authenticated using ((%s) and role = (select public.active_app_role()))',
    installed_predicate
  );
end $$;

-- Shopper-facing account history is served by its own tables.
alter policy "Users can view their own audit events" on public.audit_events
  to authenticated
  using (
    user_id = (select auth.uid())
    and (select public.active_app_role()) in ('admin', 'ceo')
  );

commit;
