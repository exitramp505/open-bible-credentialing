-- Regional applicant welcome emails are editable by scoped regional credentialing staff.
-- Auth OTP/magic-link messages remain Supabase Auth emails and are NOT overridden by this table.
create table public.region_email_templates (
  region_id uuid not null references public.regions(id) on delete cascade,
  template_key text not null check (template_key in ('applicant_invitation')),
  subject text not null check (length(trim(subject)) between 4 and 160),
  body text not null check (length(trim(body)) between 30 and 5000),
  updated_by uuid references public.user_accounts(id),
  updated_at timestamptz not null default now(),
  primary key (region_id, template_key)
);

alter table public.region_email_templates enable row level security;
revoke all on table public.region_email_templates from public, anon, authenticated;
grant select on table public.region_email_templates to service_role;

create or replace function app_private.current_staff_invitation_templates()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.user_accounts ua where ua.id=(select auth.uid()) and ua.status='active'
  ) then raise exception 'Active staff account required'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'regionId',r.id,'regionCode',r.code,'regionName',r.name,'replyEmail',s.email,
    'subject',t.subject,'body',t.body,'updatedAt',t.updated_at,
    'customized',t.region_id is not null
  ) order by r.name),'[]'::jsonb)
  into v_result
  from public.regions r
  left join public.region_email_templates t on t.region_id=r.id and t.template_key='applicant_invitation'
  left join app_private.region_settings s on s.region_id=r.id
  where r.is_active and (
    app_private.user_is_national_admin()
    or app_private.user_has_role('credentialing_manager',r.id)
    or app_private.user_has_role('regional_administrator',r.id)
    or app_private.user_has_role('red',r.id)
  );
  return v_result;
end;
$$;

revoke all on function app_private.current_staff_invitation_templates() from public,anon;
grant execute on function app_private.current_staff_invitation_templates() to authenticated;

create or replace function public.current_staff_invitation_templates()
returns jsonb language sql stable security invoker set search_path='' as $$
  select app_private.current_staff_invitation_templates();
$$;
revoke all on function public.current_staff_invitation_templates() from public,anon;
grant execute on function public.current_staff_invitation_templates() to authenticated;

create or replace function app_private.save_staff_invitation_template(
  p_region_id uuid,p_subject text,p_body text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_actor uuid := (select auth.uid()); v_subject text; v_body text; v_token text;
begin
  if v_actor is null or not exists (
    select 1 from public.user_accounts ua where ua.id=v_actor and ua.status='active'
  ) then raise exception 'Active staff account required'; end if;
  if not exists(select 1 from public.regions r where r.id=p_region_id and r.is_active) then
    raise exception 'Active region required';
  end if;
  if not (
    app_private.user_is_national_admin()
    or app_private.user_has_role('credentialing_manager',p_region_id)
    or app_private.user_has_role('regional_administrator',p_region_id)
    or app_private.user_has_role('red',p_region_id)
  ) then raise exception 'You cannot edit email templates for this region'; end if;

  v_subject := trim(coalesce(p_subject,''));
  v_body := trim(coalesce(p_body,''));
  if length(v_subject) not between 4 and 160 or v_subject ~ '[\r\n]' then
    raise exception 'Subject must be 4 to 160 characters and a single line';
  end if;
  if length(v_body) not between 30 and 5000 then
    raise exception 'Message must be 30 to 5000 characters';
  end if;
  for v_token in
    select match[1] from regexp_matches(v_subject || E'\n' || v_body, '\{([^{}]+)\}', 'g') as match
  loop
    if v_token not in ('firstName','regionName','replyEmail') then
      raise exception 'Unsupported email variable: %',v_token;
    end if;
  end loop;

  insert into public.region_email_templates(region_id,template_key,subject,body,updated_by,updated_at)
  values(p_region_id,'applicant_invitation',v_subject,v_body,v_actor,now())
  on conflict(region_id,template_key) do update set
    subject=excluded.subject,body=excluded.body,updated_by=excluded.updated_by,updated_at=now();

  insert into public.audit_events(actor_user_id,action,details)
  values(v_actor,'region_invitation_template_updated',jsonb_build_object(
    'regionId',p_region_id,'template','applicant_invitation'
  ));
  return jsonb_build_object('saved',true,'regionId',p_region_id);
end;
$$;
revoke all on function app_private.save_staff_invitation_template(uuid,text,text) from public,anon;
grant execute on function app_private.save_staff_invitation_template(uuid,text,text) to authenticated;

create or replace function public.save_staff_invitation_template(
  p_region_id uuid,p_subject text,p_body text
) returns jsonb language sql security invoker set search_path='' as $$
  select app_private.save_staff_invitation_template(p_region_id,p_subject,p_body);
$$;
revoke all on function public.save_staff_invitation_template(uuid,text,text) from public,anon;
grant execute on function public.save_staff_invitation_template(uuid,text,text) to authenticated;
