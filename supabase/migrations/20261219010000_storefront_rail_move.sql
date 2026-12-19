-- One adjacent move per request. Replaying a move against the original
-- ordering fails the comparison instead of moving the product back.
begin;
create function public.move_storefront_rail_item(p_actor uuid, p_order uuid[], p_first integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  current_order uuid[];
  first_id uuid;
  second_id uuid;
begin
  if not exists (
    select 1 from public.user_roles r join public.profiles p on p.id = r.user_id
    where r.user_id = p_actor and r.role in ('admin','ceo') and p.account_status = 'active'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  -- Keep concurrent adds, deletes and moves out of the comparison and update.
  -- The public catalog can still read the previous committed order.
  lock table public.storefront_rail_items in share row exclusive mode;
  select array_agg(id order by sort_order, id) into current_order
    from public.storefront_rail_items;
  if current_order is null or current_order is distinct from p_order then
    raise exception 'Rail order changed' using errcode = 'PT409';
  end if;
  if p_first is null or p_first < 0 or p_first + 1 >= cardinality(current_order) then
    raise exception 'Invalid move' using errcode = '22023';
  end if;

  first_id := current_order[p_first + 1];
  second_id := current_order[p_first + 2];
  current_order[p_first + 1] := second_id;
  current_order[p_first + 2] := first_id;
  -- Normalize old ties and gaps without changing activation or scheduling.
  update public.storefront_rail_items r set sort_order = i.position - 1
    from unnest(current_order) with ordinality i(id, position)
    where r.id = i.id and r.sort_order <> i.position - 1;
  insert into public.audit_events (action, user_id, details, entity_type, entity_id)
    values ('rail_items_reordered', p_actor, jsonb_build_object(
      'first_id', first_id, 'second_id', second_id, 'first_position', p_first
    ), 'storefront_rail_item', first_id);
  return true;
end $$;
revoke all on function public.move_storefront_rail_item(uuid,uuid[],integer) from public,anon,authenticated;
grant execute on function public.move_storefront_rail_item(uuid,uuid[],integer) to service_role;
commit;
