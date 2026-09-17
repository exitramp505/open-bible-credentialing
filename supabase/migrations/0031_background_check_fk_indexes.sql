-- Cover background-check foreign keys used for staff/audit joins and delete checks.
create index if not exists background_check_cases_requested_by_idx on app_private.background_check_cases(requested_by);
create index if not exists background_check_cases_report_received_by_idx on app_private.background_check_cases(report_received_by);
create index if not exists background_check_cases_completed_by_idx on app_private.background_check_cases(completed_by);
create index if not exists background_check_cases_cancelled_by_idx on app_private.background_check_cases(cancelled_by);
create index if not exists background_check_cases_created_by_idx on app_private.background_check_cases(created_by);
create index if not exists background_check_events_actor_idx on app_private.background_check_events(actor_user_id);
create index if not exists background_check_reports_uploaded_by_idx on app_private.background_check_reports(uploaded_by);
create index if not exists region_settings_updated_by_idx on app_private.region_settings(updated_by);
