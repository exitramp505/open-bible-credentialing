-- Publish the completed Pathway 2026.1 correction revision 2.
-- This is a one-time system migration after publish-readiness reached zero blockers.

do $$
declare
  v_version public.pathway_versions%rowtype;
  v_validation jsonb;
  v_moved int:=0;
begin
  select * into v_version
  from public.pathway_versions
  where version_label='2026.1'
    and revision_number=2
  limit 1;

  if v_version.id is null then
    raise exception 'Pathway 2026.1 revision 2 not found';
  end if;

  if v_version.status='published' then
    return;
  end if;

  if v_version.status<>'draft' or v_version.draft_kind<>'correction' then
    raise exception 'Pathway 2026.1 revision 2 is not the expected correction draft';
  end if;

  v_validation:=app_private.pathway_version_validation_with_actions(v_version.id);

  if coalesce((v_validation->>'blockerCount')::int,0)>0 then
    raise exception 'Pathway 2026.1 revision 2 still has % publish blocker(s)',
      (v_validation->>'blockerCount')::int;
  end if;

  update public.pathway_versions
  set status='retired',
      updated_at=now()
  where pathway_id=v_version.pathway_id
    and status='published'
    and id<>v_version.id;

  update public.pathway_versions
  set status='published',
      published_at=now(),
      published_by=null,
      updated_at=now()
  where id=v_version.id;

  update public.credential_applications a
  set pathway_version_id=v_version.id,
      updated_at=now()
  where exists(
    select 1
    from public.pathway_versions old
    where old.id=a.pathway_version_id
      and old.pathway_id=v_version.pathway_id
      and old.version_label=v_version.version_label
      and old.id<>v_version.id
  );

  get diagnostics v_moved=row_count;

  insert into public.pathway_admin_events(pathway_version_id,actor_user_id,action,details)
  values(
    v_version.id,
    null,
    'correction_published',
    jsonb_build_object(
      'versionLabel',v_version.version_label,
      'revisionNumber',v_version.revision_number,
      'draftKind',v_version.draft_kind,
      'note','Published after Pathwright migration, orientation video verification, and region-aware application payment setup.',
      'applicationsUpdated',v_moved,
      'validationWarnings',coalesce((v_validation->>'warningCount')::int,0),
      'publishedBy','system migration'
    )
  );
end;
$$;
