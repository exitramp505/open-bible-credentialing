import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  HOW_WE_FUNCTION_QUIZ_STEPS,isOrientationQuizStep,orientationPrerequisite
} from "../packages/shared/orientation-quiz-steps.js";

const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const migration=read("supabase/migrations/0093_orientation_how_we_function_quizzes.sql");
const app=read("apps/web/src/applicant/LivePathwayStep.tsx");
const home=read("apps/web/src/applicant/LiveApplicantHome.tsx");
const all=(migration.match(/\$quiz\$([\s\S]*?)\$quiz\$::jsonb/g)||[]).map(entry=>
  JSON.parse(entry.slice(6,-13))
);
const byStep=Object.fromEntries(HOW_WE_FUNCTION_QUIZ_STEPS.map((key,index)=>[key,all[index]]));

test("Part 2 has three existing video lessons, all with protected quiz records",()=>{
  assert.deepEqual([...HOW_WE_FUNCTION_QUIZ_STEPS],["governance","partnership_1","partnership_2"]);
  assert.equal(all.length,3);
  for(const key of HOW_WE_FUNCTION_QUIZ_STEPS){
    assert.equal(isOrientationQuizStep("orientation_how_we_function",key),true);
    assert.match(migration,new RegExp("'orientation_how_we_function','"+key+"'" .replaceAll(",","\\s*,\\s*")));
  }
  assert.match(migration,/v\.revision_number=2/);
  assert.match(migration,/on conflict\(pathway_version_id,section_key,step_key\)/);
  assert.doesNotMatch(migration,/delete from/i);
  assert.doesNotMatch(migration,/update public\.applicant_pathway_step_progress/i);
});

test("four objective questions match Pathwright screenshot choices and correct-answer flags",()=>{
  assert.deepEqual(all.map(a=>a.length),[1,2,1]);
  const board=byStep.governance[0];
  assert.equal(board.type,"multi_select");
  assert.equal(board.prompt,"Which of these are responsibilities of Open Bible’s national board?");
  assert.equal(board.options.length,5);
  assert.deepEqual(board.correct,["purpose","policies","regions","credentials"]);
  assert.equal(board.options.find(o=>o.id==="appointments").label,"Appoint ministers to specific churches");

  const privileges=byStep.partnership_1[0];
  assert.equal(privileges.prompt,"Select the privileges of becoming credentialed with Open Bible Churches.");
  assert.equal(privileges.options.length,10);
  assert.deepEqual(new Set(privileges.correct),new Set(privileges.options.map(o=>o.id)));

  const responsibilities=byStep.partnership_1[1];
  assert.equal(responsibilities.prompt,"Select the responsibilities of becoming credentialed with Open Bible Churches.");
  assert.equal(responsibilities.options.length,9);
  assert.equal(responsibilities.options.find(o=>o.id==="community").label,
    "Participate in community, ecumenical, and inter-religious concerns.");
  assert.equal(responsibilities.correct.includes("community"),false);
  assert.equal(responsibilities.correct.length,8);

  const safeguards=byStep.partnership_2[0];
  assert.equal(safeguards.prompt,"Select the safeguards of church bylaws.");
  assert.equal(safeguards.options.length,5);
  assert.deepEqual(safeguards.correct,["explanation","resolution","authority","affiliation"]);
  assert.equal(safeguards.correct.includes("no_conflict"),false);
});

test("gating unlocks each successive video only after prior lesson completion",()=>{
  const section=completion=>({sectionKey:"orientation_how_we_function",steps:[
    {stepKey:"governance",complete:Boolean(completion[0]),title:"Governance"},
    {stepKey:"partnership_1",complete:Boolean(completion[1]),title:"Partnership 1"},
    {stepKey:"partnership_2",complete:Boolean(completion[2]),title:"Partnership 2"}
  ]});
  assert.equal(orientationPrerequisite(section([false,false,false]),"governance"),null);
  assert.equal(orientationPrerequisite(section([false,false,false]),"partnership_1").stepKey,"governance");
  assert.equal(orientationPrerequisite(section([true,false,false]),"partnership_2").stepKey,"partnership_1");
  assert.equal(orientationPrerequisite(section([true,true,false]),"partnership_2"),null);
  assert.equal(orientationPrerequisite(section([true,true,true]),"partnership_2"),null);
  assert.equal(orientationPrerequisite(section([true,true,false]),"not_an_orientation_lesson"),null);
});

test("applicant UI autogrades on server and never exposes generic completion button for quizzes",()=>{
  assert.match(app,/quizRequired=isOrientationQuizStep\(sectionKey,stepKey\)/);
  assert.match(app,/manualCompletion=step&&!quizRequired/);
  assert.match(app,/orientationPrerequisite\(section,stepKey\)/);
  assert.match(app,/ApplicantLessonQuiz sectionKey=\{sectionKey\}/);
  const ui=read("apps/web/src/applicant/ApplicantLessonQuiz.tsx");
  assert.match(ui,/submitApplicantLessonQuiz\(sectionKey,stepKey,answers\)/);
  assert.match(ui,/if\(result\.passed\)/);
  assert.match(ui,/Review this answer and try again/);
  assert.doesNotMatch(ui,/manual grading|staff review required/i);
  const sql=read("supabase/migrations/0092_orientation_who_we_are_quiz.sql");
  assert.match(sql,/question-'correct'/);
  assert.match(sql,/jsonb_array_elements_text\(v_question->'correct'\)/);
  assert.match(sql,/guard_lesson_quiz_completion/);
});

test("older test applicants retain completions and can choose to review new quizzes",()=>{
  assert.match(app,/quizRequired&&currentComplete&&<details className="pathway-quiz-review">/);
  assert.match(app,/Optional · Your earlier completion is preserved/);
  assert.match(home,/Review lesson & quiz/);
  assert.match(home,/Lessons and quizzes available to review/);
  assert.doesNotMatch(migration,/update public\.applicant_pathway_step_progress/i);
  assert.doesNotMatch(migration,/delete from public\.applicant_pathway_step_progress/i);
});
