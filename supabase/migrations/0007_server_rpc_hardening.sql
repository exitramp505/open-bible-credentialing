-- Defense in depth: keep the server intake RPC invoker-scoped and unavailable to browser roles.
alter function public.server_create_getting_acquainted(jsonb, text) security invoker;
revoke all on function public.server_create_getting_acquainted(jsonb, text) from public, anon, authenticated;
grant execute on function public.server_create_getting_acquainted(jsonb, text) to service_role;
