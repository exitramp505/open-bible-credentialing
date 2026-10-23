import test from "node:test";
import assert from "node:assert/strict";
import {adminPhaseIndex,adminTaskStatusTone,REQUIREMENT_GROUPS,requirementGroupForStep,staffApplicantAttention} from "../packages/shared/staff-admin-model.js";

test("invited applicants remain in entry/approval until account activation",()=>{
  assert.equal(adminPhaseIndex("invited"),0);
  assert.equal(adminPhaseIndex("active_pathway"),1);
  assert.equal(adminPhaseIndex("interview_scheduled"),2);
  assert.equal(adminPhaseIndex("awaiting_regional_board"),3);
  assert.equal(adminPhaseIndex("credentialed"),4);
});

test("completion is explicit; incomplete and submitted can never appear verified",()=>{
  for(const s of ["Incomplete","Submitted · Awaiting review","Submitted","Received · Awaiting review","In progress"]) {
    assert.notEqual(adminTaskStatusTone(s),"complete",s);
  }
  for(const s of ["Verified","Complete","Approved / recorded"])assert.equal(adminTaskStatusTone(s),"complete",s);
  assert.equal(adminTaskStatusTone("Awaiting staff review"),"attention");
  assert.equal(adminTaskStatusTone("Tracked outside portal"),"manual");
  assert.equal(adminTaskStatusTone("Not required"),"not-required");
});

test("all fourteen requirements are grouped without missing a task or changing the five phases",()=>{
  const steps=REQUIREMENT_GROUPS.flatMap(g=>g.steps);
  assert.equal(steps.length,14);
  assert.equal(new Set(steps).size,14);
  assert.equal(requirementGroupForStep("doctrine"),"assessment");
  assert.equal(requirementGroupForStep("uploads"),"application");
  assert.equal(requirementGroupForStep("orientation"),"learning");
});

test("one candidate may need grading, flagged reference review and reference follow-up simultaneously",()=>{
  const row={doctrineStatus:"awaiting_grading",backgroundStatus:"not_requested",sitWaiverStatus:"not_applicable",drOpenCount:0,hasOpenException:false};
  const refs=[{status:"submitted",flags:{recommendationConcern:true}},{status:"submitted",flags:{restrictionConcern:true}},{status:"sent",flags:null}];
  const actions=staffApplicantAttention(row,refs,{label:"Grade doctrinal assessment",step:"doctrine",attention:"staff",owner:"Doctrine reviewer"});
  assert.deepEqual(actions.map(x=>x.key),["doctrine","reference-flags","reference-pending"]);
  assert.equal(actions[1].title,"2 references need attention");
  assert.equal(actions[2].title,"1 reference is outstanding");
});

test("no confidential reference flags are inferred if this staff role receives no reference responses",()=>{
  const a=staffApplicantAttention({doctrineStatus:"completed",drOpenCount:0,sitWaiverStatus:null,backgroundStatus:null,hasOpenException:false},[],null);
  assert.equal(a.length,0);
});
