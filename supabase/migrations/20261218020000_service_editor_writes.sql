-- Keep upsert_service's slug-based import semantics for older callers.
-- The editor creates a new record or patches one specific id, never both.
begin;

create function public.save_managed_service(p_service jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  row_data public.services%rowtype;
  editing boolean := p_service ? 'id';
  audit_action text := 'service_upserted';
begin
  if coalesce(public.active_app_role(), '') not in ('admin', 'ceo') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_service) is distinct from 'object' then
    raise exception 'Service payload must be a JSON object' using errcode = '22023';
  end if;

  if editing then
    select * into row_data from public.services where id = (p_service->>'id')::uuid for update;
    if not found then raise exception 'Service not found' using errcode = '22023'; end if;
    if p_service->'is_active' = 'false'::jsonb and row_data.is_active then
      audit_action := 'service_deactivated';
    end if;
    -- Only these three sections are editable here. Preserve CTA, related
    -- products and other sections even if this editor has never seen them.
    if p_service ? 'content' then
      p_service := jsonb_set(p_service, '{content}',
        (row_data.content - 'features' - 'process_steps' - 'faq') || (p_service->'content'));
    end if;
  else
    row_data.visual_kind := 'generic_security';
    row_data.sort_order := 0;
    row_data.is_active := true;
    row_data.content := '{}'::jsonb;
  end if;

  -- Absent keys retain their saved values, explicit JSON null clears a field.
  -- Only the editor columns below can be written. IDs and timestamps are owned
  -- by the table and its trigger, with a unique slug enforced on insert.
  row_data := jsonb_populate_record(row_data, p_service);
  if editing then
    update public.services set
      slug = row_data.slug, name_he = row_data.name_he, name_en = row_data.name_en,
      short_description_he = row_data.short_description_he,
      short_description_en = row_data.short_description_en,
      description_he = row_data.description_he, description_en = row_data.description_en,
      visual_kind = row_data.visual_kind, image_url = row_data.image_url,
      sort_order = row_data.sort_order, is_active = row_data.is_active,
      seo_title_he = row_data.seo_title_he, seo_title_en = row_data.seo_title_en,
      seo_description_he = row_data.seo_description_he,
      seo_description_en = row_data.seo_description_en, content = row_data.content
    where id = row_data.id returning * into strict row_data;
  else
    insert into public.services (
      slug, name_he, name_en, short_description_he, short_description_en,
      description_he, description_en, visual_kind, image_url, sort_order, is_active,
      seo_title_he, seo_title_en, seo_description_he, seo_description_en, content
    ) values (
      row_data.slug, row_data.name_he, row_data.name_en,
      row_data.short_description_he, row_data.short_description_en,
      row_data.description_he, row_data.description_en, row_data.visual_kind,
      row_data.image_url, row_data.sort_order, row_data.is_active,
      row_data.seo_title_he, row_data.seo_title_en,
      row_data.seo_description_he, row_data.seo_description_en, row_data.content
    ) returning * into strict row_data;
  end if;

  insert into public.audit_events (action, user_id, details, entity_type, entity_id)
  values (audit_action, auth.uid(), jsonb_build_object(
      'service_id', row_data.id, 'slug', row_data.slug,
      'operation', case when editing then 'update' else 'insert' end
    ), 'service', row_data.id);
  return to_jsonb(row_data);
end $$;

-- An adjacent move can change several ranks. Commit the whole move together.
create function public.reorder_managed_services(p_updates jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare change record;
begin
  for change in
    select id, sort_order from jsonb_to_recordset(p_updates) as u(id uuid, sort_order integer)
    order by id
  loop
    perform public.save_managed_service(to_jsonb(change));
  end loop;
end $$;

revoke all on function public.save_managed_service(jsonb), public.reorder_managed_services(jsonb)
  from public, anon, service_role;
grant execute on function public.save_managed_service(jsonb), public.reorder_managed_services(jsonb)
  to authenticated;
commit;
