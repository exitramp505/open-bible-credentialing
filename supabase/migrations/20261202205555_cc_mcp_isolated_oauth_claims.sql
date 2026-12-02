-- Dedicated OAuth client token isolation. Ordinary staff JWTs remain unchanged apart from a hook-version marker.
create role cc_mcp_client nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create schema cc_mcp_private;
revoke all on schema cc_mcp_private from public, anon, authenticated, cc_mcp_client;
grant usage on schema cc_mcp_private to service_role;

create function public.cc_mcp_access_token_hook(event jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  claims jsonb := event->'claims';
  requested_client text := coalesce(event->>'client_id',claims->>'client_id');
  session_client text;
  dedicated_client constant text := '9201f606-09de-412b-bf06-ba8bf4ae1a1d';
begin
  if jsonb_typeof(claims) is distinct from 'object' then
    raise exception 'Invalid token claims';
  end if;
  if (claims->>'session_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select s.oauth_client_id::text into session_client
      from auth.sessions s where s.id=(claims->>'session_id')::uuid
      and s.user_id::text=event->>'user_id';
  end if;
  claims := jsonb_set(claims,'{cc_mcp_hook_version}','1'::jsonb,true);
  if requested_client=dedicated_client or session_client=dedicated_client then
    if (requested_client is not null and requested_client<>dedicated_client)
       or (session_client is not null and session_client<>dedicated_client) then
      raise exception 'OAuth client mismatch';
    end if;
    claims := claims || jsonb_build_object(
      'client_id',dedicated_client,
      'aud','https://open-bible-credentialing.netlify.app/mcp',
      'role','cc_mcp_client'
    );
  end if;
  return jsonb_build_object('claims',claims);
end;
$$;
revoke all on function public.cc_mcp_access_token_hook(jsonb) from public, anon, authenticated, service_role, cc_mcp_client;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.cc_mcp_access_token_hook(jsonb) to supabase_auth_admin;

-- A narrow, service-only session check: no tokens, emails, or session details are returned.
create function cc_mcp_private.session_is_live(p_session_id uuid,p_user_id uuid,p_client_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select p_client_id='9201f606-09de-412b-bf06-ba8bf4ae1a1d'::uuid and exists(
    select 1 from auth.sessions s join auth.oauth_clients c on c.id=s.oauth_client_id
    join public.cc_staff staff on staff.user_id=s.user_id
    where s.id=p_session_id and s.user_id=p_user_id and s.oauth_client_id=p_client_id
      and c.deleted_at is null and (s.not_after is null or s.not_after>now())
  );
$$;
revoke all on function cc_mcp_private.session_is_live(uuid,uuid,uuid) from public, anon, authenticated, cc_mcp_client;
grant execute on function cc_mcp_private.session_is_live(uuid,uuid,uuid) to service_role;
create function public.cc_mcp_session_is_live(p_session_id uuid,p_user_id uuid,p_client_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select cc_mcp_private.session_is_live(p_session_id,p_user_id,p_client_id);
$$;
revoke all on function public.cc_mcp_session_is_live(uuid,uuid,uuid) from public, anon, authenticated, cc_mcp_client;
grant execute on function public.cc_mcp_session_is_live(uuid,uuid,uuid) to service_role;

-- No grant to authenticator, storage, or any web user; no direct Data API access.
-- Independently deny the dedicated client on the Command Center tables and private objects.
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname='public' and tablename like 'cc\_%' escape '\' loop
    execute format('create policy cc_deny_plugin_direct_access on public.%I as restrictive for all to public using ((auth.jwt()->>''client_id'') is distinct from %L) with check ((auth.jwt()->>''client_id'') is distinct from %L)',r.tablename,'9201f606-09de-412b-bf06-ba8bf4ae1a1d','9201f606-09de-412b-bf06-ba8bf4ae1a1d');
  end loop;
end $$;
create policy cc_deny_plugin_direct_storage on storage.objects as restrictive for all to public
using ((auth.jwt()->>'client_id') is distinct from '9201f606-09de-412b-bf06-ba8bf4ae1a1d')
with check ((auth.jwt()->>'client_id') is distinct from '9201f606-09de-412b-bf06-ba8bf4ae1a1d');
