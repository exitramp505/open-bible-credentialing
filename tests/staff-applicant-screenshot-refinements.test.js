import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {adminTaskStatusTone} from "../packages/shared/staff-admin-model.js";
const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("completed references use completed treatment, but pending responses do not",()=>{
  assert.equal(adminTaskStatusTone("Received & reviewed"),"complete");
  assert.notEqual(adminTaskStatusTone("Received · Awaiting review"),"complete");
  assert.notEqual(adminTaskStatusTone("Needs review"),"complete");
});
test("completed external reviews keep decisions visible without exposing redundant editors",()=>{
  const source=read("apps/web/src/staff/StaffExternalRequirement.tsx");
  assert.match(source,/entry\?\.status==="verified"\|\|entry\?\.status==="not_required"/);
  assert.match(source,/finished&&!showEditor/);
  assert.match(source,/Change verification/);
  assert.match(source,/saveStaffExternalVerification/);
  assert.match(source,/setShowEditor\(false\)/);
});
test("verified application fee is summary-first while follow-up remains explicitly available",()=>{
  const source=read("apps/web/src/staff/ApplicationFeeReviewPanel.tsx");
  assert.match(source,/completed=fee\?\.status==="verified"/);
  assert.match(source,/completed&&!showEditor/);
  assert.match(source,/Change payment review/);
  assert.match(source,/Request payment follow-up/);
  assert.match(source,/reviewStaffApplicationFee/);
  assert.match(source,/setShowEditor\(false\)/);
});
test("completed background checks show the secure report but not onboarding fields",()=>{
  const source=read("apps/web/src/staff/BackgroundCheckPanel.tsx");
  assert.match(source,/isComplete=status==="complete"/);
  assert.match(source,/!isComplete&&<div className="file-panel">/);
  assert.match(source,/Requirement complete\. The confidential report remains available/);
  assert.match(source,/Open secure report/);
  assert.match(source,/getBackgroundCheckReportUrl/);
  assert.match(source,/Background check activity/);
});
test("overview has one clear action heading and a compact phase tracker",()=>{
  const source=read("apps/web/src/staff/StaffApplicantPage.tsx");
  assert.match(source,/onlyMine=worklists\.mine\.length>0&&worklists\.others\.length===0/);
  assert.match(source,/Your next action/);
  assert.match(source,/Your next actions/);
  assert.match(source,/CredentialingPhaseTrack progress=\{progress\} compact/);
  assert.match(source,/Current phase:/);
  assert.doesNotMatch(source,/Tasks requiring attention/);
  assert.doesNotMatch(source,/>Stage "\+progress\.phaseNumber/);
});
test("header grid cannot be superseded by the generic flex container",()=>{
  const css=read("apps/web/src/staff/staff-applicant-overview.css");
  assert.match(css,/\.staff-applicant-file \.staff-applicant-file-head\.staff-applicant-overview-head \{/);
  assert.match(css,/display:grid;/);
  assert.match(css,/@media\(max-width:570px\)/);
  assert.match(css,/@media\(max-width:430px\)/);
});
