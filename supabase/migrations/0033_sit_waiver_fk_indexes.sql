-- Follow-up from Supabase performance advisor after the SIT waiver schema was applied.
create index if not exists sit_waiver_cases_person_idx
  on app_private.sit_waiver_cases(person_id);
