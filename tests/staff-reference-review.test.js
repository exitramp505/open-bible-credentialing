import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {referenceQuestions,referenceAttentionReasons} from "../packages/shared/reference-review.js";
test("reference warning explains exact recommendation and restriction reasons",()=>{
 const reasons=referenceAttentionReasons({recommendationConcern:true,restrictionConcern:true},{recommendation:"do_not_recommend",restrictionExplanation:"A submitted concern"});
 assert.equal(reasons.length,2);
 assert.match(reasons[0].title,/does not recommend/i);
 assert.match(reasons[1].detail,/A submitted concern/);
 assert.match(referenceAttentionReasons({recommendationConcern:true},{recommendation:"recommend_with_reservations"})[0].title,/reservations/);
});
test("reference fields use their original human-readable prompts rather than raw database keys",()=>{
 const fields=referenceQuestions("individual",{yearsKnown:"five years",preaching:5,recommendation:"do_not_recommend"});
 assert.equal(fields.find(f=>f.key==="preaching").label,"Ability as a preacher");
 assert.match(fields.find(f=>f.key==="recommendation").label,/suitability/i);
});
test("both staff reference views share the structured form format and explain flags",()=>{
 for(const path of ["apps/web/src/staff/ApplicantReferencesStep.tsx","apps/web/src/staff/StaffReferences.tsx"]){
  const source=fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
  assert.match(source,/referenceAttentionReasons/);
  assert.match(source,/StaffResponseView/);
  assert.match(source,/ResponseField/);
 }
});
