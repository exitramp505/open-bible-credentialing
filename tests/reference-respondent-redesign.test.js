import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  REFERENCE_TEMPLATES,referenceTemplate,referenceConcernFlags,validateReferenceAnswers,
  visibleReferenceQuestion
} from "../packages/shared/references.js";
import {
  referenceSections,referenceSectionErrors,referenceSubmissionAnswers,UNOBSERVED_RATING
} from "../packages/shared/reference-sections.js";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("every existing reference question is shown exactly once for all four reference types",()=>{
  for(const [key,template] of Object.entries(REFERENCE_TEMPLATES)){
    const sections=referenceSections(key);
    assert.ok(sections.length>=3&&sections.length<=6,key+": guided groups required");
    const actual=sections.flatMap(s=>s.questions.map(q=>q.key));
    const original=template.questions.map(q=>q.key);
    assert.equal(actual.length,original.length,key+": no missing questions");
    assert.equal(new Set(actual).size,actual.length,key+": no duplicate questions");
    assert.deepEqual(actual.slice().sort(),original.slice().sort(),key+": preserve every source field");
    assert.equal(sections.at(-1).questions.at(-1).key,"initials",key+": finish with signature");
  }
});

test("pastoral and personal ministry forms divide all 18 existing ratings into two manageable stages",()=>{
  for(const key of ["reference_pastor","reference_individual"]){
    const sections=referenceSections(key);
    assert.equal(sections.find(s=>s.key==="ministry").questions.filter(q=>q.type==="rating").length,9);
    assert.equal(sections.find(s=>s.key==="character").questions.filter(q=>q.type==="rating").length,9);
    const total=sections.flatMap(s=>s.questions).filter(q=>q.type==="rating");
    assert.equal(total.length,18);
    assert.ok(total.every(q=>q.min===1&&q.max===10&&!q.required));
  }
});

test("employer and former-denomination references receive relevant sections, not ministry rating scales",()=>{
  const employer=referenceSections("reference_employer");
  const denom=referenceSections("reference_denomination");
  assert.deepEqual(employer.map(s=>s.key),["employment","work","concerns","conclusion"]);
  assert.deepEqual(denom.map(s=>s.key),["history","standing","ministry","conclusion"]);
  assert.equal(employer.flatMap(s=>s.questions).filter(q=>q.type==="rating").length,0);
  assert.equal(denom.flatMap(s=>s.questions).filter(q=>q.type==="rating").length,0);
  assert.equal(referenceTemplate("reference_individual").label,"Personal / Ministry Reference");
});

test("not-observed ratings are unscored, while real numeric scores retain their values",()=>{
  const answers={
    relationshipCapacity:"Ministry colleague",yearsKnown:"4 years",
    ministryOneOnOne:7,worshipLeadership:UNOBSERVED_RATING,
    spiritualMaturity:"yes",restrictionConcern:"no",
    certificationName:"Sample Reference",initials:"SR"
  };
  const values=referenceSubmissionAnswers("reference_pastor",answers);
  assert.equal(values.ministryOneOnOne,7);
  assert.equal(values.worshipLeadership,"");
  assert.equal(values.spiritualMaturity,"yes");
  assert.ok(!validateReferenceAnswers("reference_pastor",values).some(msg=>/Ability as a worship leader/.test(msg)));
  assert.equal(UNOBSERVED_RATING,"not_observed");
});

test("conditional details are displayed only when applicable and excluded when no longer relevant",()=>{
  const section=referenceSections("reference_pastor").find(s=>s.key==="relationship");
  const related=section.questions.find(q=>q.key==="relationshipToApplicant");
  assert.equal(visibleReferenceQuestion(related,{relatedToApplicant:"yes"}),true);
  assert.equal(visibleReferenceQuestion(related,{relatedToApplicant:"no"}),false);
  const hidden=referenceSubmissionAnswers("reference_pastor",{
    relatedToApplicant:"no",relationshipToApplicant:"Previously entered but now irrelevant"
  });
  assert.equal(hidden.relatedToApplicant,"no");
  assert.ok(!("relationshipToApplicant" in hidden));
  const visible=referenceSubmissionAnswers("reference_pastor",{
    relatedToApplicant:"yes",relationshipToApplicant:"Cousin"
  });
  assert.equal(visible.relationshipToApplicant,"Cousin");
});

test("section validation matches existing backend validation and highlights the correct step",()=>{
  const answers={relationshipCapacity:"Lead Pastor",yearsKnown:"5 years",
    relatedToApplicant:"yes",relationshipToApplicant:""};
  const grouped=referenceSections("reference_pastor");
  const errors=referenceSectionErrors("reference_pastor",answers,grouped[0]);
  assert.ok(errors.some(x=>/In what way are you related\? is required/.test(x)));
  const ratingIssues=referenceSectionErrors("reference_pastor",answers,grouped[1]);
  assert.equal(ratingIssues.length,9,"unanswered ratings need deliberate choices");
  assert.match(ratingIssues[0],/needs a rating or "I haven't observed this"/);
  const completed={...answers,relationshipToApplicant:"Uncle"};
  assert.equal(referenceSectionErrors("reference_pastor",completed,grouped[0]).length,0);
});

test("red-flag scoring and confidentiality continue unchanged",()=>{
  const concerns={
    restrictionConcern:"yes",recommendation:"recommend_with_reservations",
    ministryOneOnOne:3,goodStanding:"no",disciplineRestoration:"yes",vocationalCall:"no"
  };
  const pastorFlags=referenceConcernFlags("reference_pastor",concerns);
  assert.equal(pastorFlags.restrictionConcern,true);
  assert.equal(pastorFlags.recommendationConcern,true);
  const denomFlags=referenceConcernFlags("reference_denomination",concerns);
  assert.equal(denomFlags.notInGoodStanding,true);
  assert.equal(denomFlags.disciplineRestoration,true);
  const backend=read("netlify/functions/reference-submit.js");
  assert.match(backend,/validateReferenceAnswers\(context\.templateKey, answers\)/);
  assert.match(backend,/server_submit_reference/);
  const data=read("packages/shared/references.js");
  assert.match(data,/recommend_with_reservations/);
  assert.match(data,/min: 1, max: 10/);
});

test("respondent interface is guided, responsive and accessible rather than a wall of dropdowns",()=>{
  const component=read("apps/web/src/public-intake/ReferenceForm.tsx");
  const css=read("apps/web/src/styles.css");
  assert.match(component,/referenceSections\(templateKey\)/);
  assert.match(component,/Section \{index \+ 1\} of \{sections\.length\}/);
  assert.match(component,/<progress max=\{sections\.length\}/);
  assert.match(component,/type="radio" name=\{question\.key\}/);
  assert.match(component,/I haven't observed this/);
  assert.match(component,/reference-rating-scale/);
  assert.match(component,/reference-choice-grid/);
  assert.match(component,/<fieldset/);
  assert.match(component,/aria-invalid=\{questionErrors\.length > 0\}/);
  assert.match(component,/onClick=\{nextSection\}/);
  assert.match(component,/onClick=\{previousSection\}/);
  assert.match(component,/referenceSubmissionAnswers\(templateKey, answers\)/);
  assert.match(component,/submitPublicReference\(token, prepared, referenceConcernFlags\(templateKey, prepared\)\)/);
  assert.doesNotMatch(component,/<select\b/);
  assert.match(css,/\.reference-rating-scale\s*\{[\s\S]*?repeat\(10,minmax\(0,1fr\)\)/);
  assert.match(css,/repeat\(5,minmax\(0,1fr\)\)/);
  assert.match(css,/\.reference-choice input:focus-visible \+ span/);
  assert.match(css,/min-height: var\(--obe-touch-target\)/);
});

test("reference links do not display applicant account navigation",()=>{
  const app=read("apps/web/src/App.tsx");
  assert.match(app,/const isExternalReference = pathname\.startsWith\("\/reference\/"\)/);
  assert.match(app,/!isExternalReference && <nav className="nav"/);
  assert.match(app,/\{!isExternalReference && <SiteFooter \/>\}/);
  assert.doesNotMatch(app,/reference-public-topbar-label">Confidential reference/);
  assert.match(app,/<Route path="\/reference\/:token" element=\{<ReferenceForm \/>\}/);
});
