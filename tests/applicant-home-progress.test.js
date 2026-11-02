import test from "node:test";
import assert from "node:assert/strict";
import {applicantProgressForStep,applicantSectionProgress,applicantOverallProgress,sectionOpensByDefault}
  from "../packages/shared/applicant-home-progress.js";

const state={
  applicationSubmitted:true,uploadsComplete:true,referencesUnderway:true,referencesComplete:false,
  doctrineSubmitted:true,doctrineComplete:false,
  sitStatus:"not_applicable",feeStatus:"reported",
  backgroundStatus:"not_requested",uniquelyYouSubmitted:true
};
const step=(key,type="content",route=null,complete=false)=>({
  stepKey:key,stepType:type,nativeRoute:route,complete,ownerKind:"applicant"
});

test("personal progress advances on submission without implying staff approval",()=>{
  const steps=[
    step("intro","content",null,true),
    step("application","form","/me/application"),
    step("documents","upload","/me/uploads"),
    step("references","form","/me/references"),
    step("doctrine","assessment","/me/doctrine"),
    step("application_fee","payment"),
    step("uniquely_you","assessment"),
    step("beneficiary","form"),
    step("background","background_check"),
    step("sit","form","/me/sit-waiver")
  ];
  assert.deepEqual(applicantOverallProgress([{displaySteps:steps}],state),{total:7,done:7,percentage:100});
  for(const index of [3,4,5,6]){
    const result=applicantProgressForStep(steps[index],state);
    assert.equal(result.done,true);
    assert.equal(result.finished,false);
  }
  assert.equal(applicantSectionProgress(steps,state).allFinished,false);
  for(const index of [7,8,9])assert.equal(applicantProgressForStep(steps[index],state).counted,false);
});

test("pending applicant work and conditional work do not inflate progress",()=>{
  const steps=[
    step("intro","content",null,true),step("next","content"),
    step("application","form","/me/application"),
    step("docs","upload","/me/uploads")
  ];
  assert.deepEqual(applicantOverallProgress([{displaySteps:steps}],{
    ...state,applicationSubmitted:false,uploadsComplete:false
  }),{total:4,done:1,percentage:25});
  assert.deepEqual(applicantProgressForStep(step("background","background_check"),{
    ...state,backgroundStatus:"requested"
  }),{counted:true,done:false,finished:false});
  assert.equal(applicantProgressForStep(step("background","background_check"),{
    ...state,backgroundStatus:"applicant_reported_complete"
  }).done,true);
  assert.equal(applicantProgressForStep(step("references","form","/me/references"),{
    ...state,referencesUnderway:false
  }).done,false);
  assert.equal(applicantProgressForStep(step("uniquely_you","assessment"),{
    ...state,uniquelyYouSubmitted:false
  }).done,false);
});

test("completed categories close automatically, but can always be reopened",()=>{
  const done=applicantSectionProgress([step("intro","content",null,true)],state);
  const pending=applicantSectionProgress([step("intro")],state);
  assert.equal(done.allDone,true);
  assert.equal(done.allFinished,true);
  assert.equal(sectionOpensByDefault("intro","intro",done,null),false);
  assert.equal(sectionOpensByDefault("next","next",pending,null),true);
  assert.equal(sectionOpensByDefault("intro","next",done,{open:true,doneWhenToggled:true}),true);
  assert.equal(sectionOpensByDefault("intro","next",done,{open:true,doneWhenToggled:false}),false);
  assert.equal(sectionOpensByDefault("next","next",pending,{open:false,doneWhenToggled:false}),false);
});
