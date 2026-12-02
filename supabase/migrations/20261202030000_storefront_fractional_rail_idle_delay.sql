begin;

-- Keep the whole-second column and public projection for earlier storefronts.
alter table public.business_settings
  add column rail_idle_seconds_precise numeric,
  add constraint business_settings_storefront_rail_idle_seconds_precise_check
    check (rail_idle_seconds_precise is null or
      (key = 'storefront_design' and rail_idle_seconds_precise between 1 and 300
        and mod(rail_idle_seconds_precise, 0.5) = 0
        and rail_idle_seconds is not distinct from round(rail_idle_seconds_precise)::integer));

create function public.get_public_storefront_design_with_fractional_rail_settings()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_set(
    jsonb_set(value, '{brands,darkLogoBackground}', to_jsonb(coalesce(dark_logo_background, 'theme'))),
    '{railIdleSeconds}', to_jsonb(trim_scale(coalesce(rail_idle_seconds_precise, rail_idle_seconds, 10)))
  )
  from public.business_settings
  where key = 'storefront_design';
$$;
revoke all on function public.get_public_storefront_design_with_fractional_rail_settings() from public;
grant execute on function public.get_public_storefront_design_with_fractional_rail_settings()
  to anon, authenticated, service_role;

create function public.update_storefront_design_with_fractional_rail_settings(
  p_value jsonb, p_revision timestamptz, p_dark_logo_background text,
  p_rail_idle_seconds numeric
)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  current_revision timestamptz;
  next_revision timestamptz;
  saved_background text;
begin
  if public.active_app_role() is distinct from 'ceo' then
    raise exception 'CEO required' using errcode = '42501';
  end if;
  if p_rail_idle_seconds is null or p_rail_idle_seconds not between 1 and 300
    or mod(p_rail_idle_seconds, 0.5) <> 0 then
    raise exception 'Invalid rail idle delay' using errcode = '22023';
  end if;
  if p_dark_logo_background is not null and p_dark_logo_background not in ('theme', 'white') then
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
      dark_logo_background = coalesce(p_dark_logo_background, dark_logo_background),
      rail_idle_seconds = round(p_rail_idle_seconds)::integer,
      rail_idle_seconds_precise = p_rail_idle_seconds,
      updated_by = auth.uid(),
      updated_at = now()
  where key = 'storefront_design'
  returning updated_at, coalesce(dark_logo_background, 'theme') into next_revision, saved_background;

  insert into public.audit_events(action,user_id,details,entity_type,entity_id)
  values (
    'setting_changed', auth.uid(),
    jsonb_build_object(
      'setting_key', 'storefront_design',
      'new_value', jsonb_set(
        jsonb_set(p_value, '{brands,darkLogoBackground}', to_jsonb(saved_background)),
        '{railIdleSeconds}', to_jsonb(trim_scale(p_rail_idle_seconds))
      )
    ),
    'business_setting', null
  );
  return next_revision;
end;
$$;
revoke all on function public.update_storefront_design_with_fractional_rail_settings(jsonb,timestamptz,text,numeric)
  from public, anon;
grant execute on function public.update_storefront_design_with_fractional_rail_settings(jsonb,timestamptz,text,numeric)
  to authenticated;

-- Earlier editors submitting the displayed whole-second value preserve precision.
create or replace function public.update_storefront_design_with_rail_settings(
  p_value jsonb, p_revision timestamptz, p_dark_logo_background text,
  p_rail_idle_seconds integer
)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  exact_seconds numeric := p_rail_idle_seconds;
begin
  if public.active_app_role() is distinct from 'ceo' then
    raise exception 'CEO required' using errcode = '42501';
  end if;
  select coalesce(rail_idle_seconds_precise, p_rail_idle_seconds) into exact_seconds
  from public.business_settings
  where key = 'storefront_design' and rail_idle_seconds = p_rail_idle_seconds;
  return public.update_storefront_design_with_fractional_rail_settings(
    p_value, p_revision, p_dark_logo_background, coalesce(exact_seconds, p_rail_idle_seconds)
  );
end;
$$;

commit;
