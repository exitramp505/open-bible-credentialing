import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  adminPhaseVisualState,adminRequirementGroupVisualState,adminTaskStatusTone
} from "../packages/shared/staff-admin-model.js";

const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("five phases distinguish complete, current and upcoming from workflow state",()=>{
  const phases=["entry","requirements","interview","regional","national"];
  assert.deepEqual(phases.map(key=>adminPhaseVisualState(key,"active_pathway",true)),
    ["complete","current","upcoming","upcoming","upcoming"]);
  assert.deepEqual(phases.map(key=>adminPhaseVisualState(key,"ready_for_interview",true)),
    ["complete","complete","current","upcoming","upcoming"]);
  assert.deepEqual(phases.map(key=>adminPhaseVisualState(key,"credentialed",true)),
    ["complete","complete","complete","complete","complete"]);
  assert.deepEqual(phases.map(key=>adminPhaseVisualState(key,"draft_intake",false)),
    ["current","upcoming","upcoming","upcoming","upcoming"]);
});

test("cancelled, withdrawn and declined files never acquire false green phase badges",()=>{
  for(const state of ["declined","withdrawn","archived"])
    for(const phase of ["entry","requirements","interview","regional","national"])
      assert.equal(adminPhaseVisualState(phase,state,true),"upcoming");
});

test("a collapsed section is complete only when every required task was resolved",()=>{
  const complete=["Verified","Verified","Verified","Verified"].map(adminTaskStatusTone);
  assert.equal(adminRequirementGroupVisualState(complete),"complete");
  const awaiting=["Verified","Verified","Received · Awaiting review","Verified"].map(adminTaskStatusTone);
  assert.equal(adminRequirementGroupVisualState(awaiting),"current");
  const notStarted=["Not started","Awaiting payment","Not received","Verify externally"].map(adminTaskStatusTone);
  assert.equal(adminRequirementGroupVisualState(notStarted),"upcoming");
  assert.equal(adminRequirementGroupVisualState(["complete","complete","not-required"]),"complete");
  assert.equal(adminRequirementGroupVisualState(["complete","attention","complete"],true),"current");
  assert.equal(adminRequirementGroupVisualState(["waiting","waiting"],true),"complete");
  assert.equal(adminRequirementGroupVisualState([],false),"upcoming");
});

test("phase state markers are not decorative: every state has distinct text and class",()=>{
  const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  const css=read("apps/web/src/staff/staff-applicant-overview.css");
  assert.match(timeline,/state==="complete"\?"✓":state==="current"\?phaseNumber:""/);
  assert.match(timeline,/stateLabel=state==="complete"\?"Complete":state==="current"\?"In progress":"Not started"/);
  assert.match(timeline,/credential-phase staff-phase-/);
  assert.match(css,/\.staff-phase-marker\.complete/);
  assert.match(css,/\.staff-phase-marker\.current/);
  assert.match(timeline,/phaseNumber=STAFF_PHASE_KEYS\.indexOf\(id\)\+1/);
  assert.match(css,/\.credential-timeline > \.credential-phase:not\(\.focused-phase\)/);
  assert.match(css,/background:#fff/);
});

test("all three requirement groups show completed and active signals from saved task states",()=>{
  const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  for(const id of ["application","assessment","learning"])
    assert.match(timeline,new RegExp('RequirementGroup id="'+id+'" progress=\\{'+id+"GroupProgress\\}"));
  assert.match(timeline,/Complete<\/span>/);
  assert.match(timeline,/In progress<\/span>/);
  assert.match(timeline,/applicationTaskStatus/);
  assert.match(timeline,/feeTaskStatus/);
  assert.match(timeline,/uploadsTaskStatus/);
  assert.match(timeline,/educationTaskStatus/);
  assert.match(timeline,/referencesAvailable\?adminTaskStatusTone\(referencesTaskStatus\):"waiting"/);
  assert.match(timeline,/row\.drOpenCount>0\?"attention":"not-required"/);
  assert.match(timeline,/Written-reflection completion is not supplied/);
});
