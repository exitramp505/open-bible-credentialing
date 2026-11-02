-- Tighten exposed wrappers as well as the private helper authorization.
-- An anonymous client must not even be able to invoke National private RPCs.
revoke all on function public.current_staff_sit_waiver(uuid) from public,anon;
revoke all on function public.staff_sit_waiver_action(uuid,text,text) from public,anon;
grant execute on function public.current_staff_sit_waiver(uuid) to authenticated;
grant execute on function public.staff_sit_waiver_action(uuid,text,text) to authenticated;
