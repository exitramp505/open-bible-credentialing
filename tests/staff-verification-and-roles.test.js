import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("private external verification data cannot be selected or edited directly by applicants",()=>{
  const sql=read("supabase/migrations/0078_staff_applicant_detail_and_external_verification.sql");
  assert.match(sql,/staff_external_verifications enable row level security/i);
  assert.match(sql,/revoke all on app_private\.staff_external_verifications from public,anon,authenticated/i);
  assert.match(sql,/app_private\.current_staff_can_view_application\(p_application_id\)/);
  assert.match(sql,/if v_actor is null then raise exception/i);
  assert.match(sql,/app_private\.user_has_role\('district_director',v_region,v_district\)/);
  assert.match(sql,/external_requirement_verified/);
});

test("application can only be marked verified after submission and files after required uploads",()=>{
  const sql=read("supabase/migrations/0079_staff_application_document_verification.sql");
  assert.match(sql,/p_requirement_key='application' and not exists\(/);
  assert.match(sql,/t\.form_key='ministerial_credentials_application'/);
  assert.match(sql,/f\.status='submitted'/);
  assert.match(sql,/p_requirement_key='uploads' and \(/);
  assert.match(sql,/count\(distinct split_part/);
  assert.match(sql,/in \('photo','resume','transcripts'\)/);
  assert.match(sql,/raise exception 'Upload all three standard documents before verifying'/);
  const task=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  assert.match(task,/externalTask\("application"/);
  assert.match(task,/externalTask\("uploads"/);
  assert.match(task,/Submitted · Awaiting review/);
  assert.match(task,/Received · Awaiting review/);
});

test("staff confidential panels still honor role boundaries",()=>{
  const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  assert.match(timeline,/canBackgroundReports/);
  assert.match(timeline,/canReviewStatements/);
  assert.match(timeline,/canVerifyExternal/);
  assert.match(timeline,/isNationalCommitteeAdmin/);
  assert.match(timeline,/Protected reports are restricted to authorized regional credentialing staff/);
  const r=read("supabase/migrations/0078_staff_applicant_detail_and_external_verification.sql");
  assert.match(r,/jsonb_array_elements\(public\.current_staff_reference_queue\(\)\)/);
  assert.match(r,/jsonb_array_elements\(public\.current_staff_doctrine_queue\(\)\)/);
  assert.match(r,/revoke all on function public\.current_staff_applicant_references\(uuid\) from public,anon/);
  assert.match(r,/revoke all on function public\.current_staff_applicant_doctrine_queue\(uuid\) from public,anon/);
});

test("verified and follow-up statuses surface without exposing internal application codes",()=>{
  const top=read("apps/web/src/staff/StaffApplicantPage.tsx");
  const model=read("packages/shared/staff-admin-model.js");
  assert.match(top,/staffApplicantAttention\(row,references,next,external,\{drCases\}\)/);
  assert.match(top,/staff-recent-activity/);
  assert.match(model,/record\.status!=="needs_follow_up"/);
  assert.match(model,/"application":"Ministerial application"/);
  assert.match(model,/"uploads":"Applicant uploads"/);
  assert.doesNotMatch(top,/displayId|display_id/);
});
