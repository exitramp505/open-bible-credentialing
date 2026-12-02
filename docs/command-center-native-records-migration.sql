begin;
create table public.cc_native_submissions (
 source_id uuid primary key references public.cc_source_records(id) on delete restrict,
 answers jsonb not null check(jsonb_typeof(answers)='array'),
 imported_at timestamptz not null default now()
);
alter table public.cc_native_submissions enable row level security;
revoke all on public.cc_native_submissions from public,anon,authenticated;
grant select on public.cc_native_submissions to authenticated;
grant select,insert,update on public.cc_native_submissions to service_role;
create policy cc_native_submissions_staff_read on public.cc_native_submissions for select to authenticated using (
 exists(select 1 from public.cc_staff s where s.user_id=(select auth.uid()))
 and exists(select 1 from public.cc_source_records r where r.id=source_id and r.match_status in ('matched','needs_review','new_intake'))
);
-- File metadata records only real stored objects, never Jotform URL placeholders.
create table public.cc_native_documents (
 id uuid primary key default gen_random_uuid(),
 source_id uuid not null references public.cc_source_records(id) on delete restrict,
 category text not null,
 filename text not null,
 storage_path text not null unique,
 media_type text not null,
 imported_at timestamptz not null default now(),
 unique(source_id,category,filename)
);
alter table public.cc_native_documents enable row level security;
revoke all on public.cc_native_documents from public,anon,authenticated;
grant select on public.cc_native_documents to authenticated;
grant select,insert,update on public.cc_native_documents to service_role;
create policy cc_native_documents_staff_read on public.cc_native_documents for select to authenticated using (
 exists(select 1 from public.cc_staff s where s.user_id=(select auth.uid()))
 and exists(select 1 from public.cc_source_records r where r.id=source_id and r.match_status='matched')
);
commit;
