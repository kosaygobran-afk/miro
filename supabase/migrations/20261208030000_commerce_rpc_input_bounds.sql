begin;
set local lock_timeout = '5s';

-- Keep existing money, idempotency and action-role checks behind this guard.
alter function public.commerce_write(text, jsonb) rename to commerce_write_core;
revoke all on function public.commerce_write_core(text, jsonb)
  from public, anon, authenticated, service_role;

create function public.commerce_write(p_action text, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
    or coalesce(public.active_app_role(), '') not in ('admin', 'ceo') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if coalesce(length(p_action), 0) not between 1 and 64
    or jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'Invalid payload' using errcode = '22023';
  end if;
  -- The HTTP JSON body is capped at 64 KiB. Allow for JSONB formatting and
  -- server-added fields without allowing unbounded direct RPC payloads.
  if octet_length(p_payload::text) > 131072 then
    raise exception 'Commerce payload too large' using errcode = '22023';
  end if;
  if p_action = 'expense_save' then
    if jsonb_typeof(p_payload->'items') is distinct from 'array' then
      raise exception 'Expense items required' using errcode = '22023';
    end if;
    if jsonb_array_length(p_payload->'items') not between 1 and 100 then
      raise exception 'Expense must contain 1 to 100 items' using errcode = '22023';
    end if;
    if p_payload ? 'attachments' and p_payload->'attachments' <> '[]'::jsonb then
      raise exception 'Attachments require the private upload route' using errcode = '42501';
    end if;
  end if;

  return public.commerce_write_core(p_action, p_payload);
end;
$$;

revoke all on function public.commerce_write(text, jsonb) from public, anon, service_role;
grant execute on function public.commerce_write(text, jsonb) to authenticated;
comment on function public.commerce_write(text, jsonb) is
  'Authorized commerce actions with bounded input. Expense evidence uses the separate private upload route.';

commit;
