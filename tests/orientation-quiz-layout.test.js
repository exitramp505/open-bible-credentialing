import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const css=read("apps/web/src/styles.css");
const component=read("apps/web/src/applicant/ApplicantLessonQuiz.tsx");
const quizCss=css.split("/* Native orientation knowledge checks.")[1]
  ?.split("/* Applicants who finished an orientation")[0];
assert.ok(quizCss,"Orientation quiz styles must be present");
function rule(selector){
  const start=quizCss.indexOf(selector+" {");
  assert.ok(start>=0,"Missing CSS rule: "+selector);
  const end=quizCss.indexOf("}",start);
  return quizCss.slice(start,end+1);
}

test("long question headings never collide with a fieldset border",()=>{
  assert.match(component,/<fieldset className=/);
  assert.match(component,/<legend>/);
  assert.match(rule(".pathway-lesson-question"),/border:\s*0;/);
  assert.match(rule(".pathway-lesson-question legend"),/float:\s*none;/);
  assert.match(rule(".pathway-lesson-question legend"),/width:\s*100%;/);
  assert.match(rule(".pathway-lesson-question legend"),/padding:\s*0;/);
  assert.match(rule(".pathway-lesson-question legend"),/white-space:\s*normal;/);
  assert.doesNotMatch(quizCss,/\.pathway-lesson-question \+ \.pathway-lesson-question\s*\{/);
});

test("all quiz choices override general form-label spacing and weight",()=>{
  assert.match(css,/form label\s*\{[^}]*margin:\s*14px 0 6px;/);
  const choice=rule(".pathway-lesson-quiz label.pathway-lesson-option");
  assert.match(choice,/margin:\s*0;/);
  assert.match(choice,/font-weight:\s*600;/);
  assert.match(choice,/min-height:\s*var\(--obe-touch-target\);/);
  assert.match(choice,/display:\s*flex;/);
  const input=rule('.pathway-lesson-quiz .pathway-lesson-option input[type="radio"]');
  assert.match(input,/padding:\s*0;/);
  assert.match(input,/margin:\s*0;/);
  assert.match(input,/width:\s*18px;/);
  assert.match(rule(".pathway-lesson-quiz .pathway-question-hint"),/margin:\s*0 0 var\(--obe-space-2\);/);
});

test("unchecked and selected options cannot look server-graded correct",()=>{
  const selected=rule(".pathway-lesson-quiz label.pathway-lesson-option:has(input:checked)");
  assert.match(selected,/var\(--obe-navy\)/);
  assert.doesNotMatch(selected,/--obe-complete|--obe-ok|--obe-success/);
  assert.match(rule('.pathway-lesson-quiz .pathway-lesson-option input[type="radio"]'),/accent-color:\s*var\(--obe-navy\);/);
});

test("error guidance matches question type without exposing answer keys",()=>{
  assert.match(component,/question\.type==="open_response"/);
  assert.match(component,/Choose an answer to complete this quiz/);
  assert.ok(component.includes("Add a short response (at least 12 characters), then try again."));
  assert.match(component,/aria-describedby=\{invalid\?feedbackId:undefined\}/);
  assert.match(component,/if\(result\.passed\)/);
  assert.match(component,/submitApplicantLessonQuiz\(sectionKey,stepKey,answers\)/);
  assert.doesNotMatch(component,/\.correct\b/);
});

test("mobile layout remains touch-friendly and readable",()=>{
  assert.match(quizCss,/@media \(max-width: 650px\)/);
  assert.match(quizCss,/\.pathway-lesson-quiz > \.btn\s*\{\s*width:\s*100%;/);
  assert.match(rule(".pathway-lesson-option > span"),/overflow-wrap:\s*anywhere;/);
  assert.match(rule(".pathway-lesson-quiz .pathway-lesson-question textarea"),/width:\s*100%;/);
});

test("quiz completion is acknowledged before navigating away",()=>{
  assert.match(component,/Well done! You passed the quiz/);
  assert.match(component,/aria-live="polite"/);
  assert.match(component,/setQuiz\(current=>current\?\{\.\.\.current,passed:true\}/);
  assert.match(component,/onClick=\{onPassed\}/);
  assert.match(quizCss,/\.pathway-quiz-success\s*\{/);
  assert.match(quizCss,/\.pathway-quiz-success-icon\s*\{/);
  assert.match(quizCss,/color:\s*#a12635;/);
});
