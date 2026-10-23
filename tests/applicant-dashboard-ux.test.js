import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import detailsHandler from "../netlify/functions/applicant-invite-details.js";

const source=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("applicant signup rejects a different email than the invitation",()=>{
  const sourceText=source("netlify/functions/applicant-invite-signup.js");
  assert.match(sourceText,/normalizedEmail\(invite\.email\) !== email/);
  assert.match(sourceText,/403/);
  assert.match(sourceText,/same email address that received this invitation/);
});

test("invitation lookup requires a long private token and does not allow GET email enumeration",async()=>{
  const get=await detailsHandler(new Request("https://example.test/api/applicant-invite-details",{method:"GET"}));
  assert.equal(get.status,405);
  const invalid=await detailsHandler(new Request("https://example.test/api/applicant-invite-details",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:"guess"})
  }));
  assert.equal(invalid.status,400);
  const info=source("netlify/functions/applicant-invite-details.js");
  assert.match(info,/\.eq\("token_hash", tokenHash\)/);
  assert.match(info,/invite\.consumed_at/);
  assert.match(info,/invite\.expires_at/);
  assert.match(info,/workflow_state !== "invited"/);
  assert.match(info,/Cache-Control": "no-store"/);
  assert.doesNotMatch(info,/\.select\(".*getting_acquainted.*"\)/i);
});

test("invitation screen fills assigned email, locks edits and gives clear help",()=>{
  const view=source("apps/web/src/applicant/Invite.tsx");
  assert.match(view,/fetch\("\/api\/applicant-invite-details"/);
  assert.match(view,/setInvitationEmail\(assignedEmail\)/);
  assert.match(view,/setEmail\(assignedEmail\)/);
  assert.match(view,/readOnly=\{Boolean\(invitationEmail\)\}/);
  assert.match(view,/To use a different email, please contact/);
  assert.match(view,/!invitationEmail/);
});

test("signed-in people do not see public Start navigation",()=>{
  const app=source("apps/web/src/App.tsx");
  assert.match(app,/!signedIn && pathname !== "\/"/);
  assert.match(app,/!pathname\.startsWith\("\/invite\/"\)/);
  assert.match(app,/<NavLink to="\/me">My pathway<\/NavLink>/);
});

test("applicant dashboard removes internal application number and emphasizes a single next action",()=>{
  const home=source("apps/web/src/applicant/LiveApplicantHome.tsx");
  assert.doesNotMatch(home,/context\.displayId/);
  assert.match(home,/Your next step/);
  assert.match(home,/applicant-next-card/);
  assert.match(home,/nextLesson/);
  assert.match(home,/applicantStepPath\(nextLesson\.sectionKey,nextLesson\.stepKey\)|applicantStepPath\(nextLesson\.sectionKey, nextLesson\.stepKey\)/);
  assert.match(home,/complete\?"✓":index\+1/);
  assert.doesNotMatch(home, /<progress className="applicant-learning-progress"/);
  assert.match(home, /applicant-learning-list/);
});

test("lesson rows are full clickable surfaces with aligned status, not floating Open buttons",()=>{
  const home=source("apps/web/src/applicant/LiveApplicantHome.tsx");
  const css=source("apps/web/src/styles.css");
  assert.match(home,/<Link className=\{className\}/);
  assert.match(home,/applicant-lesson-name/);
  assert.match(home,/applicant-lesson-link/);
  assert.match(home,/step\.complete\?"Review":isNext\?"Continue":"Open lesson"/);
  assert.doesNotMatch(home,/\? "Review" : "Open"/);
  assert.match(css,/\.applicant-lesson-row \{/);
  assert.match(css,/grid-template-columns: 34px minmax\(0, 1fr\) auto/);
  assert.match(css,/@media \(max-width: 420px\)/);
});

test("all original applicant duties remain available",()=>{
  const home=source("apps/web/src/applicant/LiveApplicantHome.tsx");
  for(const needed of ["/me/application","/me/uploads","/me/references","/me/doctrine","getApplicantSitWaiver","reportBackgroundComplete","divorceRemarriage"]){
    assert.ok(home.includes(needed),needed+" is still present");
  }
});

test("applicant dashboard uses one canonical pathway rather than a duplicate checklist",()=>{
  const home=source("apps/web/src/applicant/LiveApplicantHome.tsx");
  assert.match(home,/Your credentialing pathway/);
  assert.match(home,/pathwaySections\.map/);
  assert.match(home,/section\.displaySteps\.map/);
  assert.doesNotMatch(home,/Your credentialing checklist/);
  assert.doesNotMatch(home,/applicant-requirements-list/);
  assert.doesNotMatch(home,/<SitWaiverCard/);
  assert.match(home,/step\.stepType==="background_check"/);
  assert.match(home,/applicant-workflow-details/);
  assert.match(home,/getApplicantSitWaiver/);
  assert.match(home,/requiredUploadsComplete/);
  assert.match(home,/referencesUnderway/);
  assert.match(home,/fee\?\.status==="verified"/);
});
