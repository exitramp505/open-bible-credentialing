-- Additive staff-only check history. Stores source coverage, not document contents.
begin;
create table if not exists public.cc_reconciliation_checks (
 applicant_id uuid not null references public.cc_applicants(id) on delete restrict,
 check_key text not null,
 checked_at timestamptz not null default now(),
 coverage text not null check (coverage in ('partial','complete')),
 source text not null,
 primary key(applicant_id,check_key)
);
alter table public.cc_reconciliation_checks enable row level security;
revoke all on public.cc_reconciliation_checks from public,anon,authenticated;
grant select on public.cc_reconciliation_checks to authenticated;
create policy cc_check_staff_read on public.cc_reconciliation_checks for select to authenticated
 using(exists(select 1 from public.cc_staff s where s.user_id=(select auth.uid())));
grant select,insert,update on public.cc_reconciliation_checks to service_role;
commit;
