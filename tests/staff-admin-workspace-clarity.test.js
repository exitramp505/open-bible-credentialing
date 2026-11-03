import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
const overviewCss=read("apps/web/src/staff/staff-applicant-overview.css");
const reviewCss=read("apps/web/src/staff/staff-form-review.css");

test("current phase uses a clear amber numbered milestone rather than an emoji-like pupil",()=>{
  assert.match(timeline,/phaseNumber=STAFF_PHASE_KEYS\.indexOf\(id\)\+1/);
  assert.match(timeline,/state==="complete"\?"✓":state==="current"\?phaseNumber:""/);
  assert.doesNotMatch(timeline,/state==="current"\?"•"/);
  assert.match(overviewCss,/\.staff-phase-marker\.current\s*\{[\s\S]*?background:var\(--obe-gold\);/);
  assert.match(overviewCss,/\.staff-phase-marker\.current\s*\{[\s\S]*?font-size:var\(--obe-type-body-sm\);/);
});

test("expanded group and active task use slate-tinted work surfaces and a purposeful amber stripe",()=>{
  assert.match(overviewCss,/\.staff-requirement-group\.expanded > \.staff-requirement-group-toggle/);
  assert.match(overviewCss,/\.staff-requirement-group\.expanded > \.staff-requirement-group-content/);
  assert.match(overviewCss,/\.credential-task\.open\s*\{\s*box-shadow:inset var\(--obe-space-1\) 0 var\(--obe-gold\)/);
  assert.match(overviewCss,/\.credential-task\.open > \.credential-task-head/);
  assert.match(overviewCss,/\.credential-task\.open > \.credential-task-body/);
  assert.match(overviewCss,/color-mix\(in srgb,var\(--obe-navy\) 9%,white\)/);
  assert.match(overviewCss,/color-mix\(in srgb,var\(--obe-navy\) 5%,white\)/);
  assert.match(overviewCss,/\.credential-task\.open > \.credential-task-body \.staff-form-review/);
  assert.match(overviewCss,/@media\(max-width:650px\)/);
});

test("admin styles use only canonical Montserrat typography size tokens",()=>{
  for(const [path,css] of [
    ["staff-applicant-overview.css",overviewCss],
    ["staff-form-review.css",reviewCss]
  ]){
    assert.doesNotMatch(css,/font-size\s*:\s*\d+(?:\.\d+)?(?:px|rem|em)\b/,
      path+" must not introduce literal font sizes");
  }
  assert.match(overviewCss,/\.credential-task\.open > \.credential-task-body\s*\{[\s\S]*?font-size:var\(--obe-type-body\);/);
  assert.match(reviewCss,/\.staff-requirement-group-toggle strong \{[^}]*font-size:var\(--obe-type-body\)/);
  assert.match(reviewCss,/\.staff-requirement-group-toggle small \{[^}]*font-size:var\(--obe-type-caption\)/);
  assert.match(overviewCss,/\.staff-applicant-file \.staff-overview-quick-actions button \{[\s\S]*?min-height:var\(--obe-touch-target\);/);
});

test("minute-precision timestamps use the shared formatter in credentialing review panels",()=>{
  const format=read("apps/web/src/lib/format.ts");
  assert.match(format,/minute: "2-digit"/);
  assert.doesNotMatch(format,/second:\s*"numeric"/);
  for(const file of [
    "ApplicantCredentialingTimeline","StaffApplicantPage","StaffExternalRequirement",
    "ApplicationFeeReviewPanel","ApplicantMaterialsStep","BackgroundCheckPanel",
    "ApplicantReferencesStep","ApplicantNotesPanel","ReferenceAttentionReview",
    "DRCaseWorkspace","NationalBeneficiaryPanel"
  ]){
    const source=read("apps/web/src/staff/"+file+".tsx");
    assert.match(source,/import \{formatStamp\} from "\.\.\/lib\/format";/,file);
    assert.match(source,/formatStamp\(/,file);
    assert.doesNotMatch(source,/new Date\([^)]+\)\.toLocaleString\(\)/,file);
  }
});

test("completed verifications avoid duplicate confirmation and keep prior details on demand",()=>{
  const external=read("apps/web/src/staff/StaffExternalRequirement.tsx");
  const fee=read("apps/web/src/staff/ApplicationFeeReviewPanel.tsx");
  assert.match(external,/notice&&!finished/);
  assert.match(fee,/notice&&!completed/);
  assert.match(fee,/Payment history/);
  assert.match(fee,/Change payment review/);
  assert.match(timeline,/View complete submitted application/);
  assert.match(timeline,/View uploaded documents/);
  assert.match(timeline,/externalEntry\("uploads"\)\?\.status==="verified"/);
  const uploads=read("apps/web/src/staff/ApplicantMaterialsStep.tsx");
  assert.match(uploads,/document \{required\.length===1\?"type":"types"\} received/);
  assert.match(uploads,/StaffDocumentPreview/);
});

test("the scoped visual cleanup does not change authorization or credentialing rules",()=>{
  assert.match(timeline,/canNationalPrivateForms&&/);
  assert.match(timeline,/isNationalCommitteeAdmin\?/);
  assert.match(timeline,/canBackgroundReports\?/);
  assert.match(timeline,/onChanged=\{refreshDetail\}/);
  assert.match(timeline,/getStaffApplicantMaterials/);
});
