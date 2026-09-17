create or replace function public.server_consume_rate_limit(
  p_actor_key text,
  p_action text,
  p_limit integer default 10,
  p_window_seconds integer default 3600
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  if nullif(trim(p_actor_key), '') is null or nullif(trim(p_action), '') is null then
    raise exception 'actor key and action are required';
  end if;

  if p_limit < 1 or p_window_seconds < 1 then
    raise exception 'invalid rate limit parameters';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_actor_key || ':' || p_action, 0));

  select count(*) into v_count
  from public.rate_limit_events
  where actor_key = p_actor_key
    and action = p_action
    and created_at >= now() - make_interval(secs => p_window_seconds);

  if v_count >= p_limit then
    return false;
  end if;

  insert into public.rate_limit_events (actor_key, action)
  values (p_actor_key, p_action);

  return true;
end;
$$;

revoke all on function public.server_consume_rate_limit(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.server_consume_rate_limit(text, text, integer, integer) to service_role;
create index if not exists idx_rate_limit_actor_action_time
  on public.rate_limit_events (actor_key, action, created_at desc);
