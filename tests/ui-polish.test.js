import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const routedPages=[
  "apps/web/src/public-intake/Landing.tsx",
  "apps/web/src/public-intake/GettingAcquainted.tsx",
  "apps/web/src/public-intake/ThankYou.tsx",
  "apps/web/src/public-intake/ReferenceForm.tsx",
  "apps/web/src/public-intake/InterviewCommitteePortal.tsx",
  "apps/web/src/applicant/Login.tsx",
  "apps/web/src/applicant/Invite.tsx",
  "apps/web/src/applicant/ChangePassword.tsx",
  "apps/web/src/applicant/LiveApplicantHome.tsx",
  "apps/web/src/applicant/LiveMinisterialApplication.tsx",
  "apps/web/src/applicant/LiveUploads.tsx",
  "apps/web/src/applicant/LiveReferences.tsx",
  "apps/web/src/applicant/DoctrineAssessment.tsx",
  "apps/web/src/applicant/SitWaiver.tsx",
  "apps/web/src/applicant/AccountSettings.tsx",
  "apps/web/src/staff/LiveStaffHome.tsx",
  "apps/web/src/staff/StaffApplicantPage.tsx",
  "apps/web/src/staff/InterviewPacketView.tsx",
  "apps/web/src/staff/StaffSettings.tsx"
];

const embeddedComponents=[
  "apps/web/src/applicant/AccountSettingsPanel.tsx",
  "apps/web/src/applicant/SitWaiverCard.tsx",
  "apps/web/src/staff/ApplicantCredentialingTimeline.tsx",
  "apps/web/src/staff/CredentialingPhaseTrack.tsx",
  "apps/web/src/staff/ApplicantDoctrineStep.tsx",
  "apps/web/src/staff/ApplicantNotesPanel.tsx",
  "apps/web/src/staff/ApplicantReferencesStep.tsx",
  "apps/web/src/staff/BackgroundCheckPanel.tsx",
  "apps/web/src/staff/InterviewCommitteePanel.tsx",
  "apps/web/src/staff/InterviewPacketPanel.tsx",
  "apps/web/src/staff/InterviewWorkspacePanel.tsx",
  "apps/web/src/staff/RegionalSettingsPanels.tsx",
  "apps/web/src/staff/SitWaiverPanel.tsx",
  "apps/web/src/staff/UserAccessSettings.tsx"
];

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("active routed pages use the shared page system",()=>{
  for(const path of routedPages){
    const content=read(path);
    assert.match(content,/page-shell/,path+" should use a shared page shell");
    assert.doesNotMatch(content,/style=\{\{/,path+" should not use inline layout styling");
    assert.doesNotMatch(content,/fontSize\s*:/,path+" should not define inline font sizes");
    assert.doesNotMatch(content,/maxWidth\s*:/,path+" should use shared width classes");
  }
});

test("embedded page components also use shared styling instead of inline layout",()=>{
  for(const path of embeddedComponents){
    const content=read(path);
    assert.doesNotMatch(content,/style=\{\{/,path+" should not use inline layout styling");
    assert.doesNotMatch(content,/fontSize\s*:/,path+" should not define inline font sizes");
  }
});

test("active UI stylesheet keeps typography on semantic tokens",()=>{
  const css=read("apps/web/src/styles.css");
  assert.doesNotMatch(css,/font-size:\s*\d+px/);
  assert.match(css,/\.page-auth/);
  assert.match(css,/\.page-form/);
  assert.match(css,/\.page-workspace/);
  assert.match(css,/\.page-header/);
  assert.match(css,/\.page-section-stack/);
  assert.match(css,/\.choice-card/);
  assert.match(css,/\.sticky-work-header/);
});

test("design guide documents page flow and shared styling rules",()=>{
  const guide=read("docs/ui-design-system.md");
  assert.match(guide,/Page width and flow/);
  assert.match(guide,/Heading hierarchy/);
  assert.match(guide,/Vertical rhythm/);
  assert.match(guide,/Authentication screens/);
  assert.match(guide,/Implementation convention/);
  assert.match(guide,/do not use React .*style=/);
});


test("applicant list keeps identity simple and makes ownership visible",()=>{
  const list=read("apps/web/src/staff/LiveStaffHome.tsx");
  const card=read("apps/web/src/staff/ApplicantSummaryCard.tsx");
  const progress=read("apps/web/src/lib/credentialingProgress.ts");

  assert.match(list,/Search name, region, or district/);
  assert.doesNotMatch(list,/row\.displayId/);
  assert.doesNotMatch(list,/row\.email/);

  assert.match(card,/applicantName/);
  assert.match(card,/regionName/);
  assert.match(card,/districtName/);
  assert.doesNotMatch(card,/row\.displayId/);
  assert.doesNotMatch(card,/row\.email/);
  assert.doesNotMatch(card,/credentialTypeName/);
  assert.match(card,/CredentialingPhaseTrack/);
  assert.match(card,/attention-pill/);

  assert.match(progress,/Waiting on us/);
  assert.match(progress,/Waiting on applicant/);
  assert.match(progress,/phaseStates/);
});
