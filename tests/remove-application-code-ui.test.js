import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const candidatePages=[
  "apps/web/src/applicant/LiveMinisterialApplication.tsx",
  "apps/web/src/applicant/LiveUploads.tsx",
  "apps/web/src/applicant/ApplicantHome.tsx",
  "apps/web/src/applicant/MinisterialApplication.tsx",
  "apps/web/src/applicant/Invite.tsx"
];
const staffViews=[
  "apps/web/src/staff/StaffApplicantPage.tsx",
  "apps/web/src/staff/LiveStaffApplicant.tsx",
  "apps/web/src/staff/StaffApplicant.tsx",
  "apps/web/src/staff/StaffHome.tsx",
  "apps/web/src/staff/ApplicantManagementCard.tsx",
  "apps/web/src/staff/StaffBackgroundChecks.tsx",
  "apps/web/src/staff/StaffDivorceRemarriage.tsx",
  "apps/web/src/staff/InterviewPacketView.tsx",
  "apps/web/src/staff/StaffDoctrine.tsx",
  "apps/web/src/staff/StaffReferences.tsx",
  "apps/web/src/staff/ApplicantCredentialingTimeline.tsx",
  "apps/web/src/staff/ApplicantDoctrineStep.tsx",
  "apps/web/src/staff/ApplicantMaterialsStep.tsx",
  "apps/web/src/staff/ApplicantReferencesStep.tsx",
  "apps/web/src/staff/ApplicantSummaryCard.tsx"
];
test("legacy application codes are absent from applicant and staff page views",()=>{
  for(const path of [...candidatePages,...staffViews]){
    const source=fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
    assert.doesNotMatch(source,/displayId|display_id|OBE-\d{4}-\d+/i,path+" exposes a legacy code");
  }
});
test("stable internal UUID links are retained for file access and workflow integrity",()=>{
  const source=fs.readFileSync(new URL("../apps/web/src/staff/StaffApplicantPage.tsx",import.meta.url),"utf8");
  assert.match(source,/item\.applicationId===id/);
  const code=fs.readFileSync(new URL("../apps/web/src/lib/staffMaterials.ts",import.meta.url),"utf8");
  assert.match(code,/p_application_id:applicationId/);
});
