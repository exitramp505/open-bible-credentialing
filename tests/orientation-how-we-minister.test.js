import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  WHO_WE_ARE_QUIZ_STEPS,HOW_WE_FUNCTION_QUIZ_STEPS,
  HOW_WE_MINISTER_QUIZ_STEPS,isOrientationQuizStep,orientationPrerequisite
} from "../packages/shared/orientation-quiz-steps.js";

const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const migration=read("supabase/migrations/0094_orientation_how_we_minister_quizzes.sql");
const app=read("apps/web/src/applicant/LivePathwayStep.tsx");
const home=read("apps/web/src/applicant/LiveApplicantHome.tsx");
const bank=read("supabase/migrations/0092_orientation_who_we_are_quiz.sql");
const quizzes=[...migration.matchAll(/\$quiz\$([\s\S]*?)\$quiz\$::jsonb/g)].map(match=>JSON.parse(match[1]));
const byStep=Object.fromEntries(HOW_WE_MINISTER_QUIZ_STEPS.map((key,index)=>[key,quizzes[index]]));

test("all nine New Ministers Orientation lessons have native quiz coverage",()=>{
  assert.deepEqual(WHO_WE_ARE_QUIZ_STEPS,["mission_vision_values","heritage_horizons","we_believe"]);
  assert.deepEqual(HOW_WE_FUNCTION_QUIZ_STEPS,["governance","partnership_1","partnership_2"]);
  assert.deepEqual(HOW_WE_MINISTER_QUIZ_STEPS,["mission_venture_plan","global_missions","connections"]);
  for(const [section,keys] of Object.entries({
    orientation_who_we_are:WHO_WE_ARE_QUIZ_STEPS,
    orientation_how_we_function:HOW_WE_FUNCTION_QUIZ_STEPS,
    orientation_how_we_minister:HOW_WE_MINISTER_QUIZ_STEPS
  }))for(const key of keys)assert.ok(isOrientationQuizStep(section,key),section+"/"+key);
  assert.equal(isOrientationQuizStep("orientation_how_we_minister","unknown"),false);
  assert.equal(quizzes.length,3);
  assert.deepEqual(quizzes.map(q=>q.length),[2,3,2]);
});

test("Part 3 answer keys are objective, private, and grounded in video transcripts",()=>{
  const purpose=byStep.mission_venture_plan[0];
  assert.equal(purpose.id,"mvp_purpose");
  assert.equal(purpose.type,"single_select");
  assert.equal(purpose.correct,"global_great_commission");
  assert.deepEqual(byStep.mission_venture_plan[1].correct,["individual","church","region"]);
  assert.deepEqual(byStep.global_missions[0].correct,["self_supporting","self_governing","self_propagating"]);
  assert.deepEqual(byStep.global_missions[1].correct,["disciples","leaders","churches"]);
  assert.deepEqual(byStep.global_missions[2].correct,["orphans","studies","education"]);
  assert.equal(byStep.connections[0].correct,"collaborate");
  assert.deepEqual(byStep.connections[1].correct,["newsletters","training","websites","social"]);
  assert.equal(byStep.connections[1].options.find(option=>option.id==="quarterly").label,"A required quarterly meeting for every credentialed minister");
  for(const questions of quizzes)for(const q of questions){
    assert.ok(["multi_select","single_select"].includes(q.type));
    assert.ok(Array.isArray(q.options)&&q.options.length>=4);
    const ids=q.options.map(option=>option.id);
    assert.equal(new Set(ids).size,ids.length);
    const correct=Array.isArray(q.correct)?q.correct:[q.correct];
    assert.ok(correct.length>=1 && correct.every(id=>ids.includes(id)));
    assert.ok(q.options.length>correct.length,"Each check must include at least one plausible incorrect option");
  }
  assert.match(migration,/source video captions and original screenshots/i);
  assert.match(bank,/question-'correct'/);
  assert.match(bank,/guard_lesson_quiz_completion/);
  assert.match(app,/manualCompletion=step&&!quizRequired/);
  assert.match(app,/ApplicantLessonQuiz sectionKey=\{sectionKey\}/);
});

test("Part 3 enforces within-section order without wiping completed legacy work",()=>{
  const section=flags=>({sectionKey:"orientation_how_we_minister",steps:HOW_WE_MINISTER_QUIZ_STEPS.map((stepKey,index)=>({stepKey,complete:Boolean(flags[index])}))});
  assert.equal(orientationPrerequisite(section([false,false,false]),"mission_venture_plan"),null);
  assert.equal(orientationPrerequisite(section([false,false,false]),"global_missions").stepKey,"mission_venture_plan");
  assert.equal(orientationPrerequisite(section([true,false,false]),"connections").stepKey,"global_missions");
  assert.equal(orientationPrerequisite(section([true,true,false]),"connections"),null);
  assert.equal(orientationPrerequisite(section([true,true,true]),"connections"),null);
  assert.match(app,/quizRequired&&currentComplete&&<details className="pathway-quiz-review">/);
  assert.match(home,/Review lesson & quiz/);
  assert.doesNotMatch(migration,/delete\s+from\s+public\.applicant_pathway_step_progress/i);
  assert.doesNotMatch(migration,/update\s+public\.applicant_pathway_step_progress/i);
  assert.match(migration,/on conflict\(pathway_version_id,section_key,step_key\)/);
});
