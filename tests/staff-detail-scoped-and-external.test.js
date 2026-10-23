import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("applicant references and doctrine panels load only applicant-specific scoped queues",()=>{
  const refs=read("apps/web/src/staff/ApplicantReferencesStep.tsx");
  const doc=read("apps/web/src/staff/ApplicantDoctrineStep.tsx");
  assert.match(refs,/getStaffApplicantReferences\(applicationId\)/);
  assert.doesNotMatch(refs,/getStaffReferenceQueue/);
  assert.match(doc,/getStaffApplicantDoctrineQueue\(applicationId\)/);
  assert.doesNotMatch(doc,/getStaffDoctrineQueue/);
});
test("backend wrappers preserve each queue's original authorization rules",()=>{
  const sql=read("supabase/migrations/0078_staff_applicant_detail_and_external_verification.sql");
  assert.match(sql,/jsonb_array_elements\(public\.current_staff_reference_queue\(\)\)/);
  assert.match(sql,/jsonb_array_elements\(public\.current_staff_doctrine_queue\(\)\)/);
  assert.match(sql,/security invoker/);
  assert.match(sql,/app_private\.current_staff_can_view_application\(p_application_id\)/);
  assert.match(sql,/app_private\.user_has_role\('regional_administrator',v_region\)/);
  assert.match(sql,/revoke all on app_private\.staff_external_verifications from public,anon,authenticated/);
  assert.match(sql,/external_requirement_verified/);
});
test("grading surfaces selected applicant essay prompt and remaining score count",()=>{
  const text=read("apps/web/src/staff/ApplicantDoctrineStep.tsx");
  assert.match(text,/q\.options\.find\(option=>option\.key===q\.response\?\.essayOptionKey\)/);
  assert.match(text,/Applicant response/);
  assert.match(text,/Grading rubric/);
  assert.match(text,/essays\.filter\(q=>Boolean\(drafts\[q\.id\]\?\.score\)\)\.length/);
});
