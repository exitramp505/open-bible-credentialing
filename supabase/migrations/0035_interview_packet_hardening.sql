-- Tighten identifier scrubbing without over-matching ordinary field names and
-- automatically mark older packet versions superseded when a new version is frozen.

create or replace function app_private.packet_scrub_identifiers(p_value jsonb)
returns jsonb
language plpgsql
immutable
set search_path=''
as $$
declare
  v_type text := jsonb_typeof(p_value);
  v_result jsonb;
  v_key text;
begin
  if p_value is null then return null; end if;
  if v_type='object' then
    select coalesce(jsonb_object_agg(e.key, app_private.packet_scrub_identifiers(e.value)),'{}'::jsonb)
      into v_result
    from jsonb_each(p_value) e
    cross join lateral (select regexp_replace(lower(e.key),'[^a-z0-9]','','g') as normalized_key) n
    where n.normalized_key not in (
      'ssn','socialsecurity','socialsecuritynumber',
      'tin','taxid','taxidentifier','taxpayerid','taxpayeridentification','taxpayeridentificationnumber',
      'passportnumber','driverslicense','driverslicensenumber','stateidnumber','governmentidnumber'
    );
    return v_result;
  elsif v_type='array' then
    select coalesce(jsonb_agg(app_private.packet_scrub_identifiers(a.value)),'[]'::jsonb)
      into v_result from jsonb_array_elements(p_value) a;
    return v_result;
  end if;
  return p_value;
end;
$$;

create or replace function app_private.supersede_prior_credential_packet()
returns trigger
language plpgsql
set search_path=''
as $$
begin
  update app_private.credential_packets
  set status='superseded'
  where application_id=new.application_id
    and packet_type=new.packet_type
    and status='frozen';
  return new;
end;
$$;

revoke all on function app_private.supersede_prior_credential_packet() from public,anon,authenticated;

drop trigger if exists supersede_prior_credential_packet on app_private.credential_packets;
create trigger supersede_prior_credential_packet
before insert on app_private.credential_packets
for each row execute function app_private.supersede_prior_credential_packet();
