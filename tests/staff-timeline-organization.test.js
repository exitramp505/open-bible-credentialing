import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");

test("only current phase and chosen requirement group expand by default",()=>{
 assert.match(timeline,/STAFF_PHASE_KEYS\.filter\(key=>key!==activePhase\)/);
 assert.match(timeline,/requirementGroupForStep\(nextApplicantAction\(row\)\.step\)/);
 assert.match(timeline,/RequirementGroup id="application"/);
 assert.match(timeline,/RequirementGroup id="assessment"/);
 assert.match(timeline,/RequirementGroup id="learning"/);
});
test("quick links reveal hidden groups and staff notes have one dedicated panel",()=>{
 assert.match(timeline,/setExpandedGroups\(current=>new Set\(current\)\.add\(group\)\)/);
 const page=read("apps/web/src/staff/StaffApplicantPage.tsx");
 assert.match(page,/setToolsPanel\("notes"\)/);
 assert.match(page,/className="staff-file-control-workspace"/);
 assert.match(page,/hidden=\{toolsPanel!=="notes"\}/);
 assert.doesNotMatch(timeline,/staff-file-notes-shortcut/);
});
test("single interview workspace is rendered exactly once",()=>{
 assert.equal((timeline.match(/<InterviewWorkspacePanel applicationId=\{row\.applicationId\}/g)||[]).length,1);
 assert.match(timeline,/Open interview workspace/);
});
test("applicant submission and received documents are not marked verified",()=>{
 assert.match(timeline,/Submitted · Awaiting review/);
 assert.match(timeline,/Received · Awaiting review/);
 assert.doesNotMatch(timeline,/materials\?\.applicationStatus==="submitted"\?"Complete"/);
});
test("external requirements have a staff reviewer and timestamp model",()=>{
 for(const key of ["education","uniquely-you"]){
  assert.ok(timeline.includes('externalTask("'+key+'"'),key);
 }
 const ui=read("apps/web/src/staff/StaffExternalRequirement.tsx");
 assert.match(ui,/Recorded by \{entry\.recordedBy\}/);
 assert.match(ui,/Save verification/);
});
