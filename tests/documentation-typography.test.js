import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

const readme=read("README.md");
const productGuide=read("docs/current-product-guide.md");
const uiGuide=read("docs/ui-design-system.md");
const architecture=read("docs/architecture.md");
const styles=read("apps/web/src/styles.css");
const committeeCss=read("apps/web/src/staff/interview-committee.css");
const packetCss=read("apps/web/src/staff/interview-packet.css");

test("repository points maintainers to current product continuity docs",()=>{
  assert.match(readme,/docs\/current-product-guide\.md/);
  assert.match(readme,/docs\/ui-design-system\.md/);
  assert.match(productGuide,/Source-of-truth hierarchy/);
  assert.match(productGuide,/Deployment rule/);
  assert.match(productGuide,/National Credentialing Committee Admin/);
  assert.match(productGuide,/Applicant-side Pathwright reference/);
  assert.match(uiGuide,/Typography/);
  assert.match(architecture,/Historical baseline/);
});

test("normal UI typography uses shared semantic tokens",()=>{
  for(const token of [
    "--obe-type-micro",
    "--obe-type-label",
    "--obe-type-caption",
    "--obe-type-body-sm",
    "--obe-type-body",
    "--obe-type-body-lg",
    "--obe-type-title-sm",
    "--obe-type-title",
    "--obe-type-section",
    "--obe-type-page"
  ]) assert.match(styles,new RegExp(token.replace(/[.*+?^$\{\}()|[\]\\]/g,"\\$&")));

  assert.doesNotMatch(styles,/font-size:\s*\d+px/);
  assert.doesNotMatch(committeeCss,/font-size:\s*\d+px/);

  const packetScreenCss=packetCss.split("@media print")[0];
  assert.doesNotMatch(packetScreenCss,/font-size:\s*\d+px/);
});

test("print packet remains allowed to use print-specific point sizes",()=>{
  assert.match(packetCss,/@media print/);
  assert.match(packetCss,/font-size:\s*\d+pt/);
});


const activeRoutedPages = [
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

test("active routed pages use shared layout classes instead of one-off inline styling",()=>{
  for(const page of activeRoutedPages){
    const source=read(page);
    assert.doesNotMatch(source,/style=\{\{/,"inline style found in "+page);
    assert.doesNotMatch(source,/fontSize\s*:/,"inline font size found in "+page);
    assert.doesNotMatch(source,/maxWidth\s*:/,"inline max width found in "+page);
  }
});

test("design guide records page width heading hierarchy and form flow rules",()=>{
  assert.match(uiGuide,/Page width and flow/);
  assert.match(uiGuide,/Heading hierarchy/);
  assert.match(uiGuide,/Vertical rhythm/);
  assert.match(uiGuide,/Authentication screens/);
});
