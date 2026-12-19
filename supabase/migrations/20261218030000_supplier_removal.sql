-- Keep supplier removal behind the existing management endpoint. Hold a row
-- lock across the reference checks, write and audit so new foreign keys cannot
-- slip in between a count and a hard delete.
begin;
create function public.remove_managed_supplier(p_id uuid, p_actor uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  referenced boolean;
begin
  if not exists (
    select 1 from public.user_roles r join public.profiles p on p.id = r.user_id
    where r.user_id = p_actor and r.role in ('admin','ceo') and p.account_status = 'active'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  perform 1 from public.suppliers where id = p_id for update;
  if not found then raise exception 'Supplier not found' using errcode = 'P0002'; end if;
  referenced := exists (select 1 from public.products where supplier_id = p_id)
    or exists (select 1 from public.product_variants where supplier_id = p_id)
    or exists (select 1 from public.product_serial_units where supplier_id = p_id)
    or exists (select 1 from public.commerce_expenses where supplier_id = p_id);

  if referenced then
    update public.suppliers set is_active = false where id = p_id;
  else
    delete from public.suppliers where id = p_id;
  end if;
  insert into public.audit_events (action, user_id, details, entity_type, entity_id)
  values (case when referenced then 'supplier_deactivated' else 'supplier_deleted' end,
    p_actor, jsonb_build_object('supplier_id', p_id, 'referenced', referenced), 'supplier', p_id);
  return referenced;
end $$;
revoke all on function public.remove_managed_supplier(uuid,uuid) from public, anon, authenticated;
grant execute on function public.remove_managed_supplier(uuid,uuid) to service_role;
commit;
