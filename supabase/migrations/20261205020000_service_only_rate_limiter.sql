-- The rate limiter is an internal server primitive, not a public RPC API.
-- Anonymous callers could otherwise create arbitrary keys and parameters in
-- rate_limit_events outside the route-level budgets.
begin;

revoke all on function public.check_rate_limit(text, integer, interval)
  from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, interval)
  to service_role;

comment on function public.check_rate_limit is
  'Server-only sliding-window limiter. Route handlers validate trusted request context and call through the service-role key.';

commit;
