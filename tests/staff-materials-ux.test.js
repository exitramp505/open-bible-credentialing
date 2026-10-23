import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read=(p)=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("staff-only materials RPC checks scoped application access and never returns draft answers",()=>{
  const sql=read("supabase/migrations/0076_staff_applicant_submitted_materials.sql");
  assert.match(sql,/app_private\.current_staff_can_view_application\(p_application_id\)/);
  assert.match(sql,/fs\.status='submitted'/);
  assert.match(sql,/credentialing-uploads/);
  assert.match(sql,/revoke execute.*anon/i);
});
test("admin renders submitted application sections and private upload downloads",()=>{
  const ui=read("apps/web/src/staff/ApplicantMaterialsStep.tsx");
  assert.match(ui,/MINISTERIAL_APPLICATION_SECTIONS/);
  assert.match(ui,/visibleApplicationField/);
  assert.match(ui,/ApplicantUploadsReview/);
  assert.match(ui,/getStaffUploadDownloadUrl/);
  assert.doesNotMatch(ui,/displayId|display_id/);
});

test("admin loads submitted forms and uploads instead of placeholder instructions",()=>{
  const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  assert.match(timeline,/getStaffApplicantMaterials/);
  assert.match(timeline,/ApplicantFormReview/);
  assert.match(timeline,/ApplicantUploadsReview/);
  assert.doesNotMatch(timeline,/External \/ storage verification/);
  assert.match(timeline,/new Set\(initialStep\?\[initialStep\]:\[\]\)/);
  assert.match(timeline,/aria-expanded={!collapsed}/);
  assert.match(timeline,/credential-phase-toggle-icon/);
  assert.match(timeline,/\["entry"\]:\[\]/);
  assert.doesNotMatch(timeline,/credential-phase-controls|Collapse phase −|Collapse all phases/);
  const css=read("apps/web/src/staff/staff-form-review.css");
  assert.match(css,/\.credential-phase \.credential-phase-head \{/);
  assert.match(css,/display:inline-flex/);
  assert.match(css,/\.credential-phase\.phase-collapsed \.credential-phase-toggle-icon/);
  assert.doesNotMatch(css,/\.credential-phase-toggle \{ flex:0 0 auto/);
});
