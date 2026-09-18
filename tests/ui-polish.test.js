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
