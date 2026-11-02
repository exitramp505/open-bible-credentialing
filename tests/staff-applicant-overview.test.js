import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("staff applicant overview shows a compact multi-issue summary with direct task links",()=>{
  const file=read("apps/web/src/staff/StaffApplicantPage.tsx");
  assert.match(file,/staffApplicantAttention\(row,references,next,external,\{drCases\}\)/);
  assert.match(file,/getStaffApplicantReferences\(id\)/);
  assert.match(file,/staff-applicant-attention/);
  assert.match(file,/focusTask\(item\.step,true\)/);
  assert.match(file,/Staff notes/);
  assert.match(file,/ApplicantPortrait/);
  assert.doesNotMatch(file,/<small>Do next<\/small>/);
  assert.doesNotMatch(file,/row\.displayId/);
});

test("profile picture access keeps Supabase storage scoped and uses object URL cleanup",()=>{
  const photo=read("apps/web/src/staff/ApplicantPortrait.tsx");
  assert.match(photo,/getStaffApplicantMaterials\(applicationId\)/);
  assert.match(photo,/storage\.from\("credentialing-uploads"\)\.download\(photo\.storagePath\)/);
  assert.match(photo,/URL\.revokeObjectURL\(url\)/);
  assert.doesNotMatch(photo,/getPublicUrl/);
});
