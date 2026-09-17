-- Full covering indexes for foreign-key joins; partial uniqueness indexes are not sufficient coverage for every row.
create index if not exists interview_committees_application_idx on app_private.interview_committees(application_id);
create index if not exists interview_committee_members_committee_idx on app_private.interview_committee_members(committee_id);
