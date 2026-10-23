import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { doctrineSections, doctrineAnswerStatus, doctrineDisplayNumbers } from "../packages/shared/doctrine-navigation.js";

const read = (path) => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("assessment navigation groups objective and related essays by topic without changing records", () => {
  const questions = Object.freeze([
    Object.freeze({ id:"objective-a", topicKey:"church", topicLabel:"Ecclesiology / The Church",sortOrder:1,questionType:"objective" }),
    Object.freeze({ id:"objective-b", topicKey:"trinity", topicLabel:"Trinity",sortOrder:2,questionType:"objective" }),
    Object.freeze({ id:"objective-c", topicKey:"church", topicLabel:"Ecclesiology / The Church",sortOrder:3,questionType:"objective" }),
    Object.freeze({ id:"essay-a", topicKey:"church", topicLabel:"Ecclesiology / The Church",sortOrder:28,questionType:"essay" }),
    Object.freeze({ id:"essay-b", topicKey:"trinity", topicLabel:"Trinity",sortOrder:29,questionType:"essay" })
  ]);
  const sections=doctrineSections(questions);
  assert.equal(sections.length,2);
  assert.deepEqual(sections.map(s=>s.title),["Ecclesiology / The Church","Trinity"]);
  assert.deepEqual(sections[0].questions.map(q=>q.id),["objective-a","objective-c","essay-a"]);
  assert.deepEqual(sections[1].questions.map(q=>q.id),["objective-b","essay-b"]);
  assert.equal(new Set(sections.flatMap(s=>s.questions.map(q=>q.id))).size,questions.length);
  assert.equal(questions[0].id,"objective-a");
});

test("a selection is an answer even if fewer than a suggested fixed number", () => {
  const q={questionType:"objective",expectedSelectionCount:3};
  assert.equal(doctrineAnswerStatus(q,{selectedOptionKeys:[]}),"unanswered");
  assert.equal(doctrineAnswerStatus(q,{selectedOptionKeys:["B"]}),"answered");
  assert.equal(doctrineAnswerStatus(q,{selectedOptionKeys:["A","B","C"]}),"answered");
});

test("essays are complete with a selected option and meaningful text", () => {
  const q={questionType:"essay"};
  assert.equal(doctrineAnswerStatus(q,{essayOptionKey:null,essayText:""}),"unanswered");
  assert.equal(doctrineAnswerStatus(q,{essayOptionKey:"A",essayText:"  "}),"needs_response");
  assert.equal(doctrineAnswerStatus(q,{essayOptionKey:null,essayText:"example"}),"choose_option");
  assert.equal(doctrineAnswerStatus(q,{essayOptionKey:"B",essayText:"example"}),"answered");
});

test("question 17 follows original check-all instruction, not a forced select-three hint", () => {
  const quiz=read("apps/web/src/applicant/DoctrineAssessment.tsx");
  const source=read("supabase/migrations/0021_doctrine_question_bank.sql");
  assert.match(source,/mcq_17/);
  assert.match(source,/Check all that apply/);
  assert.doesNotMatch(quiz, /Select .*expectedSelectionCount.*answers/);
  assert.match(quiz,/Check all that apply/);
});

test("final review guides blanks, keeps submission possible, and preserves save status only once", () => {
  const quiz=read("apps/web/src/applicant/DoctrineAssessment.tsx");
  assert.match(quiz,/completion.missing.map/);
  assert.match(quiz,/Submit with blanks/);
  assert.match(quiz,/Review unanswered/);
  assert.match(quiz,/submitDoctrineAttempt\(attemptId\)/);
  assert.doesNotMatch(quiz,/!completion.ready/);
  assert.match(quiz,/doctrine-save-footer/);
  assert.doesNotMatch(quiz,/className="saved-copy"/);
  assert.match(quiz,/scrollCue/);
  assert.match(quiz,/new Date\(lastSavedAt\)/);
});

test("visible question numbers are sequential across topics, including the related essays", () => {
  // The persisted order uses 1..21 for objectives and 22..29 for essays.
  const questions = Object.freeze([
    Object.freeze({id:"q1",topicKey:"bible",topicLabel:"Biblical Inspiration",sortOrder:1,questionType:"objective"}),
    Object.freeze({id:"q2",topicKey:"trinity",topicLabel:"Trinity",sortOrder:2,questionType:"objective"}),
    Object.freeze({id:"q3",topicKey:"church",topicLabel:"Church",sortOrder:17,questionType:"objective"}),
    Object.freeze({id:"essay1",topicKey:"bible",topicLabel:"Biblical Inspiration",sortOrder:22,questionType:"essay"}),
    Object.freeze({id:"essay2",topicKey:"trinity",topicLabel:"Trinity",sortOrder:23,questionType:"essay"})
  ]);
  const sections=doctrineSections(questions);
  const numbers=doctrineDisplayNumbers(sections);
  assert.deepEqual(sections.flatMap(s=>s.questions.map(q=>numbers.get(q.id))),[1,2,3,4,5]);
  assert.equal(numbers.get("q1"),1);
  assert.equal(numbers.get("essay1"),2);
  assert.equal(numbers.get("q2"),3);
  assert.equal(numbers.get("essay2"),4);
  assert.equal(numbers.get("q3"),5);
  assert.equal(questions[3].sortOrder,22); // database order unchanged
  assert.equal(questions[3].id,"essay1");
});

test("question, missing-answer links and final review use matching display numbers", () => {
  const page=read("apps/web/src/applicant/DoctrineAssessment.tsx");
  assert.match(page,/doctrineDisplayNumbers\(sections\)/);
  assert.match(page,/questionNumber\(question\)\}\. \{question\.prompt\}/);
  assert.match(page,/Question \{questionNumber\(question\)\} · \{question\.topicLabel\}/);
  assert.match(page,/\{questionNumber\(question\)\}\. \{question\.prompt\}<\/strong>/);
  assert.doesNotMatch(page, /\{question\.sortOrder\}\. \{question\.prompt\}/);
});
