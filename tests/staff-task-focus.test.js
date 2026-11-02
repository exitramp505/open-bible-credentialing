import test from "node:test";
import assert from "node:assert/strict";
import {
  staffAttentionWorklists,canActOnStaffAttention,applicantWaitingItems,
  referencesReviewStatus,canonicalStaffTask,staffTaskPhase
} from "../packages/shared/staff-task-focus.js";

const applicant={regionId:"east",districtId:"oh",workflowState:"active_pathway",drOpenCount:2};
const user=(role,regionId="east",districtId=null)=>({userId:"reviewer",roles:[{role,regionId,districtId}]});
const item=(key,step)=>({key,step,title:key,detail:"",owner:""});
test("role-aware tasks are never presented as my actions to a different region",()=>{
  const a=[item("reference-flags","references"),item("doctrine","doctrine"),item("sit","sit")];
  const own=staffAttentionWorklists(a,user("regional_administrator"),applicant);
  assert.deepEqual(own.mine.map(x=>x.key),["reference-flags","doctrine"]);
  assert.deepEqual(own.others.map(x=>x.key),["sit"]);
  const another=staffAttentionWorklists(a,user("red","another"),applicant);
  assert.equal(another.mine.length,0);
});
test("National Office privacy and district scope do not depend on the action's title",()=>{
  assert.equal(canActOnStaffAttention(item("sit","sit"),user("red"),applicant),false);
  assert.equal(canActOnStaffAttention(item("sit","sit"),user("national_administrator",null),applicant),true);
  assert.equal(canActOnStaffAttention(item("reference-flags","references"),user("district_director","east","oh"),applicant),true);
  assert.equal(canActOnStaffAttention(item("reference-flags","references"),user("district_director","east","wrong"),applicant),false);
});
test("an assigned D&R interviewer is shown an interview action, not a Board decision",()=>{
  const a=item("dr","dr");
  assert.equal(canActOnStaffAttention(a,user("interview_coordinator"),applicant,{
    drCases:[{status:"interview_assigned",assignedId:"reviewer",canInterview:true}]
  }),true);
  assert.equal(canActOnStaffAttention({...a,step:"dr-board"},user("interview_coordinator"),applicant,{
    drCases:[{status:"board_ready",assignedId:"reviewer",canInterview:false}]
  }),false);
});
test("references distinguish received from resolved without clearing genuine flags",()=>{
  const refs=[
    {status:"submitted",flags:{restrictionConcern:true},answers:{},review:null},
    {status:"submitted",flags:{},answers:{},review:null},
    {status:"submitted",flags:{restrictionConcern:true},answers:{},review:{disposition:"reviewed_no_follow_up"}}
  ];
  assert.equal(referencesReviewStatus(refs,true,"Complete"),"3 received · 1 needs review");
  refs[0].review={disposition:"reviewed_no_follow_up"};
  assert.equal(referencesReviewStatus(refs,true,"Complete"),"Received & reviewed");
  assert.equal(referencesReviewStatus([],false,"Waiting"),"Waiting");
});
test("pending recipients remain separate from actual staff work",()=>{
  const waiting=applicantWaitingItems({...applicant,workflowState:"invited"},[
    {status:"sent"},{status:"opened"},{status:"submitted"}
  ],true);
  assert.deepEqual(waiting.map(x=>x.key),["activation","awaiting-references"]);
});
test("staff focus redirects duplicate interview milestones to their existing real workspace",()=>{
  assert.equal(canonicalStaffTask("interview-report"),"interview");
  assert.equal(canonicalStaffTask("schedule"),"interview");
  assert.equal(staffTaskPhase("schedule"),"interview");
  assert.equal(staffTaskPhase("references"),"requirements");
  assert.equal(staffTaskPhase("dr-board"),"regional");
  assert.equal(staffTaskPhase("sit"),"national");
  assert.equal(staffTaskPhase("notes"),null);
});
