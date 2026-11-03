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
  assert.match(source,/isComplete\?<details className="panel-section staff-background-details">/);
  assert.match(source,/Provider and applicant details/);
  assert.match(source,/applicantProviderDetails/);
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

test("review controls appear before the long application, which is disclosed on demand",()=>{
  const source=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  assert.match(source,/View complete submitted application/);
  const start=source.indexOf('id="application"');
  const end=source.indexOf('id="fee"',start);
  assert.ok(start>=0&&end>start);
  const task=source.slice(start,end);
  assert.ok(task.indexOf('externalTask("application"')<task.indexOf("View complete submitted application"));
  assert.match(task,/<details className="staff-review-evidence">/);
});
test("recent activity uses understandable labels rather than internal audit verbs",()=>{
  const source=read("packages/shared/staff-activity.js");
  const page=read("apps/web/src/staff/StaffApplicantPage.tsx");
  assert.match(source,/reference_attention_review_recorded/);
  assert.match(source,/Reference review recorded|Reference/);
  assert.match(source,/external_requirement_verified/);
  assert.match(source,/verified/);
  assert.match(page,/staffRecentMilestones\(details\?\.history,references\)/);
  assert.doesNotMatch(page,/staffActivityLabel/);
});
