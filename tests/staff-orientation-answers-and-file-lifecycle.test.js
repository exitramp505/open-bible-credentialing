import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const learning=read("supabase/migrations/0096_staff_orientation_lesson_details.sql");
const lifecycle=read("supabase/migrations/0097_staff_applicant_archive_restore_and_delete.sql");
const view=read("apps/web/src/staff/StaffOrientationLessons.tsx");
const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
const page=read("apps/web/src/staff/StaffApplicantPage.tsx");
const fileActions=read("apps/web/src/staff/ApplicantFileActions.tsx");
const client=read("apps/web/src/lib/staffApplicants.ts");
const deletion=read("netlify/functions/staff-delete-applicant.js");

test("only authorized staff can read the applicant's individual learning records",()=>{
  assert.match(learning,/app_private\.current_staff_can_view_application\(p_application_id\)/);
  assert.match(learning,/select auth\.uid\(\)/);
  assert.match(learning,/join public\.pathway_steps st/);
  assert.match(learning,/pr\.status='complete'/);
  assert.match(learning,/jsonb_build_object\([\s\S]*?'stepKey',step_key/);
  assert.match(learning,/'completedAt',completed_at/);
  assert.match(learning,/'lessons',lessons/);
  assert.match(learning,/revoke all on function app_private\.current_staff_applicant_learning_progress/);
});

test("staff see orientation written answers without access to objective answer keys",()=>{
  assert.match(learning,/q\.question->>'type'='open_response'/);
  assert.match(learning,/qa\.answers->>\(q\.question->>'id'\)/);
  assert.match(learning,/'question',q\.question->>'prompt'/);
  assert.doesNotMatch(learning,/'correct',|question->'correct'/);
  assert.match(view,/Part 1 · Who We Are/);
  assert.match(view,/Part 2 · How We Function/);
  assert.match(view,/Part 3 · How We Minister/);
  assert.match(view,/lesson\.complete\?"View written":"View saved draft"/);
  assert.match(view,/response\.answer/);
  assert.match(view,/Completed/);
  assert.match(timeline,/StaffOrientationLessons sections=\{nativeLearning\}/);
});

test("archive retains the file and can be restored, with server-side role and audit",()=>{
  assert.match(lifecycle,/app_private\.user_is_national_admin\(\)/);
  assert.match(lifecycle,/app_private\.user_has_role\('credentialing_manager',v_region\)/);
  assert.match(lifecycle,/prior_workflow_state=v_file\.workflow_state/);
  assert.match(lifecycle,/workflow_state='archived'/);
  assert.match(lifecycle,/workflow_state=v_restore,prior_workflow_state=null/);
  assert.match(lifecycle,/credentialing_file_archived/);
  assert.match(lifecycle,/credentialing_file_restored/);
  assert.match(lifecycle,/set consumed_at=now\(\)/);
  assert.match(fileActions,/Restore applicant/);
  assert.match(fileActions,/Archive applicant/);
  assert.match(client,/staff_set_applicant_archive/);
});

test("permanent deletion is master-admin-only, after archiving and name confirmation",()=>{
  assert.match(lifecycle,/r\.role_key='national_administrator'/);
  assert.match(lifecycle,/v_file\.workflow_state<>'archived'/);
  assert.match(lifecycle,/Type the applicant name exactly to confirm deletion/);
  assert.match(lifecycle,/service_role/);
  assert.match(lifecycle,/v_file\.credentialed_at is not null/);
  assert.match(fileActions,/const canDelete=allowDelete&&isNational&&archived/);
  assert.match(fileActions,/role==="national_administrator"/);
  assert.match(fileActions,/Type <strong>\{row\.applicantName\}<\/strong>/);
  assert.match(fileActions,/This cannot be undone/);
});

test("server removes private objects before file deletion, never auth accounts",()=>{
  assert.match(deletion,/context\?\.deploy\?\.context!=="production"/);
  assert.match(deletion,/requireUser\(request\)/);
  assert.match(deletion,/server_staff_applicant_delete_manifest/);
  assert.match(deletion,/\.storage\.from\(bucket\)\.remove\(/);
  assert.match(deletion,/server_delete_archived_staff_applicant/);
  assert.match(lifecycle,/Remove the attached private files before deleting this applicant/);
  assert.match(lifecycle,/delete from public\.credential_applications/);
  assert.match(lifecycle,/credentialing_file_deleted/);
  assert.doesNotMatch(deletion,/auth\.admin\.deleteUser|delete.*auth\.users/);
  assert.match(fileActions,/The shared login account will remain/);
});
