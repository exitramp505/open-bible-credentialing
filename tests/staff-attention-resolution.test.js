import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  staffApplicantAttention,drAttentionSummary,ACTIONABLE_STAFF_STEPS,EXTERNAL_ACTION_STEPS
} from "../packages/shared/staff-admin-model.js";

const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const row=(overrides={})=>({
  workflowState:"active_pathway",doctrineStatus:"completed",backgroundStatus:"complete",
  referencesStatus:"completed",sitWaiverStatus:"not_applicable",
  drOpenCount:0,hasOpenException:false,...overrides
});
const ref=(flags,review=null,status="submitted")=>({
  requestId:"r",status,flags,answers:{},review
});
const next=(step,label,attention="staff")=>({step,label,attention,owner:"Credentialing staff"});
const drCase=(subjectType,status)=>({subjectType,status});

test("reviewed references with no further action leave the attention list",()=>{
  const refs=[ref({restrictionConcern:true},{disposition:"reviewed_no_follow_up"})];
  assert.deepEqual(staffApplicantAttention(row(),refs,null).map(x=>x.key),[]);
});

test("references marked for follow-up remain actionable until a new review closes them",()=>{
  const refs=[ref({restrictionConcern:true},{disposition:"follow_up_required"})];
  const actions=staffApplicantAttention(row(),refs,null);
  assert.equal(actions.length,1);
  assert.equal(actions[0].title,"1 reference needs follow-up");
  assert.equal(actions[0].step,"references");
  assert.match(actions[0].detail,/update the review decision/);
});

test("staff cannot mistake requested references for an urgent issue; failed delivery is actionable",()=>{
  const refs=[
    ref(null,null,"sent"),ref(null,null,"opened"),ref(null,null,"queued"),
    ref(null,null,"delivered")
  ];
  assert.equal(staffApplicantAttention(row(),refs,null).length,0);
  const failed=staffApplicantAttention(row(),[...refs,ref(null,null,"expired")],null);
  assert.equal(failed.length,1);
  assert.equal(failed[0].key,"reference-delivery");
  assert.match(failed[0].detail,/resend or replace/);
});

test("a previous-marriage exception does not duplicate an active D&R case",()=>{
  const r=row({drOpenCount:2,hasOpenException:true});
  const actions=staffApplicantAttention(r,[],null,[],{
    drCases:[drCase("applicant","interview_assigned"),drCase("spouse","interview_assigned")]
  });
  assert.deepEqual(actions.map(a=>a.key),["dr"]);
  assert.match(actions[0].detail,/Applicant: Complete interview/);
  assert.match(actions[0].detail,/Spouse: Complete interview/);
});

test("D&R alerts point to RED/Board rather than an inactive interview panel",()=>{
  const cases=[drCase("applicant","board_ready"),drCase("spouse","board_scheduled")];
  const actions=staffApplicantAttention(row({drOpenCount:2}),[],null,[],{drCases:cases});
  assert.equal(actions.length,1);
  assert.equal(actions[0].step,"dr-board");
  assert.match(actions[0].detail,/Board vote/);
});

test("a saved D&R resolution clears the alert even before an aggregate count refresh",()=>{
  assert.equal(drAttentionSummary(row({drOpenCount:2}),[
    drCase("applicant","resolved_approved"),drCase("spouse","cancelled")
  ]),null);
});

test("unapproved D&R Board decision is not represented as merely waiting for an interview",()=>{
  const action=drAttentionSummary(row({drOpenCount:1}),[
    drCase("applicant","resolved_not_approved")
  ]);
  assert.equal(action.step,"dr-board");
  assert.match(action.title,/leadership follow-up/);
  assert.match(action.detail,/Board did not approve/);
});

test("RED intake exception stays actionable while intake review is active",()=>{
  const actions=staffApplicantAttention(row({
    workflowState:"red_exception_review",hasOpenException:true
  }),[],next("red-intake","RED review"));
  assert.deepEqual(actions.map(a=>a.key),["exception-intake"]);
  assert.equal(actions[0].step,"red-intake");
});

test("background and SIT only appear when a reviewer can act",()=>{
  const waiting=staffApplicantAttention(row({
    backgroundStatus:"applicant_reported_complete",sitWaiverStatus:"national_pending"
  }),[],null);
  assert.deepEqual(waiting,[]);
  const actionable=staffApplicantAttention(row({
    backgroundStatus:"report_received",sitWaiverStatus:"submitted"
  }),[],null);
  assert.deepEqual(actionable.map(x=>x.step),["sit","background"]);
});

test("external follow-up status is visible only when a matching task can resolve it",()=>{
  const actions=staffApplicantAttention(row(),[],null,[
    {key:"uniquely-you",status:"needs_follow_up"},
    {key:"application",status:"verified"},
    {key:"unknown_task",status:"needs_follow_up"}
  ]);
  assert.deepEqual(actions.map(x=>x.key),["external-uniquely-you"]);
  assert.equal(actions[0].step,"uniquely-you");
});

test("generic continuation, applicant waiting and future unimplemented tasks are not staff alerts",()=>{
  const cases=[
    next("application","Continue credentialing pathway","shared"),
    next("application","Complete credentialing requirements","applicant"),
    next("regional-board","Regional Board action"),
    next("national-review","National Committee processing"),
    next("credential-issued","Issue credential")
  ];
  for(const primary of cases){
    assert.equal(staffApplicantAttention(row(),[],primary).length,0,primary.label);
  }
  assert.deepEqual(staffApplicantAttention(row({workflowState:"credentialed"}),[],null),[]);
});

test("every target from the attention system exists in the applicant timeline",()=>{
  const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  const steps=new Set([...ACTIONABLE_STAFF_STEPS,...EXTERNAL_ACTION_STEPS,
    "references","dr","dr-board"]);
  for(const step of steps){
    assert.match(timeline,new RegExp('id="'+step+'"'),step+" must be a real timeline task");
  }
  assert.match(timeline,/focusReviewRequest=/);
  assert.match(timeline,/onChanged=\{refreshDetail\}/);
});

test("saves refresh overview; the reference list opens the unresolved review and gives recovery advice",()=>{
  const page=read("apps/web/src/staff/StaffApplicantPage.tsx");
  const references=read("apps/web/src/staff/ApplicantReferencesStep.tsx");
  assert.match(page,/getDRContext\(id\)/);
  assert.match(page,/getStaffApplicantReferences\(id\)/);
  assert.match(page,/getStaffExternalVerifications\(id\)/);
  assert.match(page,/staffApplicantAttention\(row,references,next,external,\{drCases\}\)/);
  assert.match(references,/referenceAttentionState\(row\)\.needsAction/);
  assert.match(references,/target\.open=true/);
  assert.match(references,/onSaved=\{refreshParent\}/);
  assert.match(references,/Email applicant about this request/);
});
