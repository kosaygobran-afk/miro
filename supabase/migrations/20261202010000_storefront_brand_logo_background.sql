begin;

-- Keep the legacy JSON projection compatible with storefronts on earlier builds.
alter table public.business_settings
  add column dark_logo_background text,
  add constraint business_settings_storefront_brand_background_check
    check (
      dark_logo_background is null
      or (key = 'storefront_design' and dark_logo_background in ('theme', 'white'))
    );

create function public.get_public_storefront_design_with_brand_background()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_set(
    value,
    '{brands,darkLogoBackground}',
    to_jsonb(coalesce(dark_logo_background, 'theme'))
  )
  from public.business_settings
  where key = 'storefront_design';
$$;
revoke all on function public.get_public_storefront_design_with_brand_background() from public;
grant execute on function public.get_public_storefront_design_with_brand_background()
  to anon, authenticated, service_role;

create function public.update_storefront_design_with_brand_background(
  p_value jsonb, p_revision timestamptz, p_dark_logo_background text
)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  current_revision timestamptz;
  next_revision timestamptz;
begin
  if public.active_app_role() is distinct from 'ceo' then
    raise exception 'CEO required' using errcode = '42501';
  end if;
  if p_dark_logo_background is null or p_dark_logo_background not in ('theme', 'white') then
    raise exception 'Invalid dark logo background' using errcode = '22023';
  end if;

  select updated_at into current_revision
  from public.business_settings
  where key = 'storefront_design'
  for update;
  if not found then
    raise exception 'Store design migration required' using errcode = '22023';
  end if;
  if current_revision is distinct from p_revision then
    raise exception 'Design changed concurrently' using errcode = 'PT409';
  end if;

  update public.business_settings
  set value = p_value,
      dark_logo_background = p_dark_logo_background,
      updated_by = auth.uid(),
      updated_at = now()
  where key = 'storefront_design'
  returning updated_at into next_revision;

  insert into public.audit_events(action,user_id,details,entity_type,entity_id)
  values (
    'setting_changed', auth.uid(),
    jsonb_build_object(
      'setting_key', 'storefront_design',
      'new_value', jsonb_set(p_value, '{brands,darkLogoBackground}', to_jsonb(p_dark_logo_background))
    ),
    'business_setting', null
  );
  return next_revision;
end;
$$;
revoke all on function public.update_storefront_design_with_brand_background(jsonb,timestamptz,text)
  from public, anon;
grant execute on function public.update_storefront_design_with_brand_background(jsonb,timestamptz,text)
  to authenticated;

commit;
