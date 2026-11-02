import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  referenceSectionErrors,referenceSections,referenceSubmissionAnswers,UNOBSERVED_RATING
} from "../packages/shared/reference-sections.js";
import {validateReferenceAnswers} from "../packages/shared/references.js";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("every ministry rating requires an intentional response before Continue",()=>{
  for(const templateKey of ["reference_pastor","reference_individual"]){
    const stages=referenceSections(templateKey).filter(s=>s.questions.some(q=>q.type==="rating"));
    assert.equal(stages.length,2);
    for(const stage of stages){
      const questions=stage.questions.filter(q=>q.type==="rating");
      assert.equal(questions.length,9);
      assert.equal(referenceSectionErrors(templateKey,{},stage).length,9);
      const answered=Object.fromEntries(questions.map(q=>[q.key,UNOBSERVED_RATING]));
      assert.deepEqual(referenceSectionErrors(templateKey,answered,stage),[]);
      const partial={...answered};
      delete partial[questions[3].key];
      const issues=referenceSectionErrors(templateKey,partial,stage);
      assert.equal(issues.length,1);
      assert.match(issues[0],/needs a rating or "I haven't observed this"/);
      const withRating={...partial,[questions[3].key]:7};
      assert.deepEqual(referenceSectionErrors(templateKey,withRating,stage),[]);
      const submitted=referenceSubmissionAnswers(templateKey,withRating);
      assert.equal(submitted[questions[3].key],7);
      assert.equal(submitted[questions[0].key],"");
      assert.ok(!validateReferenceAnswers(templateKey,submitted).some(message=>message.includes(questions[0].label)));
    }
  }
});

test("questionnaire's final recommendation and signature questions require deliberate answers",()=>{
  for(const key of ["reference_pastor","reference_individual","reference_employer","reference_denomination"]){
    const last=referenceSections(key).at(-1);
    const errors=referenceSectionErrors(key,{},last);
    for(const name of ["Your full name","Initials"]){
      assert.ok(errors.some(e=>e.startsWith(name+" is required")),key+" missing "+name);
    }
    const recommendation=last.questions.find(q=>q.key==="recommendation");
    assert.ok(recommendation && errors.includes(recommendation.label+" is required."),key+" missing recommendation");
    // Selecting No to restriction concern must be accepted, but blank isn't.
    if(last.questions.some(q=>q.key==="restrictionConcern")){
      assert.ok(errors.some(e=>e.includes("ministry should be restricted or not considered? is required")),key+" missing yes/no");
      const fixed=referenceSectionErrors(key,{restrictionConcern:"no"},last);
      assert.equal(fixed.length,errors.length-1);
    }
  }
});

test("reaching the last step cannot accidentally submit or show red errors",()=>{
  const ui=read("apps/web/src/public-intake/ReferenceForm.tsx");
  assert.match(ui,/async function submitReference\(\)/);
  assert.match(ui,/noValidate onSubmit=\{\(event\) => event\.preventDefault\(\)\}/);
  assert.match(ui,/type="button" onClick=\{\(\) => void submitReference\(\)\}/);
  assert.match(ui,/type="button" onClick=\{nextSection\}/);
  assert.match(ui,/const firstIncomplete = sections\.findIndex/);
  assert.match(ui,/referenceSectionErrors\(templateKey, answers, section\)/);
  assert.match(ui,/errors\.length > 0 && <div className="reference-error-summary"/);
  assert.doesNotMatch(ui,/type="submit" disabled=\{submitting\}/);
  assert.doesNotMatch(ui,/You can leave a rating unanswered/);
  assert.doesNotMatch(ui,/<ul>\{errors\.map/);
});

test("choice controls are visibly clickable with strong selected states, unlike text fields",()=>{
  const css=read("apps/web/src/styles.css");
  const ui=read("apps/web/src/public-intake/ReferenceForm.tsx");
  assert.match(css,/\.reference-choice > span::before,/);
  assert.match(css,/\.reference-choice input:checked \+ span::before,/);
  assert.match(css,/content: "✓"/);
  assert.match(css,/\.reference-rating-choice input:checked \+ span \{/);
  assert.match(css,/\.reference-choice-grid\.recommendation \{ grid-template-columns: 1fr; \}/);
  assert.match(css,/\.reference-rating-choice input:focus-visible \+ span/);
  assert.match(ui,/I haven't observed this/);
  assert.match(ui,/Choose one/);
});

test("sent-reference tracker shows a plain count and expandable names, no percent or bar",()=>{
  const page=read("apps/web/src/applicant/LiveReferences.tsx");
  const sentPage=page.slice(page.indexOf('className="reference-simple-overview"'));
  assert.match(sentPage,/of 3 received/);
  assert.match(sentPage,/className="reference-simple-tracker"/);
  assert.match(sentPage,/<details className=\{"reference-simple-item"/);
  assert.match(sentPage,/<summary className="reference-simple-summary"/);
  assert.match(sentPage,/referenceReminderAvailability\(item\)/);
  assert.match(sentPage,/referenceReminderHistoryForRequest\(reminderHistory, item\.id\)/);
  assert.match(sentPage,/referenceShortDate\(availability\.nextAllowedAt\)/);
  assert.match(sentPage,/className="reference-replacement-editor"/);
  assert.match(sentPage,/<summary>View activity<\/summary>/);
  assert.doesNotMatch(sentPage,/reference-simple-facts/);
  assert.doesNotMatch(sentPage,/<progress/);
  assert.doesNotMatch(sentPage,/reference-progress-emblem|reference-tracking-activity/);
  assert.doesNotMatch(sentPage,/Math\.round\(/);
});

test("CMC components are responsive and use semantic tokens for the expandable reference list",()=>{
  const css=read("apps/web/src/styles.css");
  assert.match(css,/\.reference-simple-overview\s*\{/);
  assert.match(css,/\.reference-simple-tracker\s*\{/);
  assert.match(css,/\.reference-simple-summary:focus-visible/);
  assert.match(css,/\.reference-simple-details\s*\{/);
  assert.match(css,/\.reference-simple-item\[open\]/);
  assert.match(css,/@media \(max-width: 600px\)/);
  assert.match(css,/var\(--obe-touch-target\)/);
  assert.doesNotMatch(css,/\.reference-progress-emblem\s*\{/);
});

test("respondent form gives only essential context with a short section indicator",()=>{
  const ui=read("apps/web/src/public-intake/ReferenceForm.tsx");
  assert.match(ui,/Reference for <strong>\{context\.applicantName\}/);
  assert.match(ui,/Complete in one sitting\. Answers are not saved until you submit/);
  assert.match(ui,/Confidential — only credentialing leaders/);
  assert.match(ui,/Section \{index \+ 1\} of \{sections\.length\}/);
  assert.doesNotMatch(ui,/reference-step-list|Continue when this section is complete/);
  assert.doesNotMatch(ui,/placeholder="Write your response here|placeholder=\{FIELD_HINTS\[question\.key\] \|\|/);
  assert.doesNotMatch(ui,/>Required<\/span>|Please review your answers before submitting/);
});
