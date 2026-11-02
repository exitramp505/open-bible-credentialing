import test from 'node:test';
import assert from 'node:assert/strict';
import {applicantNextAction} from '../packages/shared/applicant-home-next-action.js';
const step=(stepKey,stepType='content',nativeRoute=null,ownerKind='applicant')=>({stepKey,title:stepKey,stepType,nativeRoute,ownerKind});
const choose=(steps,state={})=>applicantNextAction([{sectionKey:'one',displaySteps:steps}],state);

test('recommendations exclude staff ownership and completed lessons',()=>{
  assert.equal(choose([step('staff','content',null,'regional_staff'),{...step('done'),complete:true}]),null);
  assert.equal(choose([step('shared','content',null,'shared')]).stepKey,'shared');
});
test('dedicated workflows respect prerequisites and submission state',()=>{
  const items=[step('docs','upload','/me/uploads'),step('refs','form','/me/references'),step('doctrine','assessment','/me/doctrine')];
  assert.equal(choose(items),null);
  assert.equal(choose(items,{applicationSubmitted:true}).stepKey,'docs');
  assert.equal(choose(items,{applicationSubmitted:true,uploadsComplete:true}).stepKey,'refs');
  assert.equal(choose(items,{applicationSubmitted:true,uploadsComplete:true,referencesUnderway:true}),null);
  assert.equal(choose(items,{applicationSubmitted:true,uploadsComplete:true,referencesUnderway:true,doctrineAvailable:true}).stepKey,'doctrine');
  assert.equal(choose(items,{applicationSubmitted:true,uploadsComplete:true,referencesUnderway:true,doctrineAvailable:true,doctrineSubmitted:true}),null);
});
test('payment, profiler and waiver remain actionable but submitted work is not repeated',()=>{
  const cases=[['application_fee','payment',null,{feeStatus:'reported'}],['uniquely_you','assessment',null,{uniquelyYouSubmitted:true}],['sit','form','/me/sit-waiver',{sitStatus:'not_applicable'}]];
  for(const [key,type,route,done] of cases){
    assert.equal(choose([step(key,type,route)]),null);
    assert.equal(choose([step(key,type,route)],{applicationSubmitted:true}).stepKey,key);
    assert.equal(choose([step(key,type,route)],{applicationSubmitted:true,...done}),null);
  }
});
test('approval explainer is reading, never a request for applicant approval',()=>{
  assert.equal(choose([step('approval_process')]).action,'Read what happens next');
  assert.equal(choose([step('approval_process','content',null,'staff')]),null);
});
test('background is recommended only when the provider needs applicant action',()=>{
  for(const status of ['not_requested','applicant_reported_complete','report_received','follow_up_required','complete'])
    assert.equal(choose([step('background','background_check')],{backgroundStatus:status}),null);
  assert.equal(choose([step('background','background_check')],{backgroundStatus:'requested'}).href,'#applicant-background-check');
});

import {canApplicantCompleteLearningStep} from '../packages/shared/pathway-navigation.js';
test('reviewing staff information never offers applicant manual completion',()=>{
  assert.equal(canApplicantCompleteLearningStep(step('approval','content',null,'staff')),false);
  assert.equal(canApplicantCompleteLearningStep(step('approval_process')),true);
  assert.equal(canApplicantCompleteLearningStep(step('payment','payment')),false);
});
