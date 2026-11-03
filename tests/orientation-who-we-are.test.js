import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  WHO_WE_ARE_QUIZ_STEPS,isWhoWeAreQuizStep,whoWeArePrerequisite
} from "../packages/shared/orientation-quiz-steps.js";

const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
const migration=read("supabase/migrations/0092_orientation_who_we_are_quiz.sql");
const applicant=read("apps/web/src/applicant/LivePathwayStep.tsx");
const quizUI=read("apps/web/src/applicant/ApplicantLessonQuiz.tsx");

test("Who We Are contains exactly the three lessons from the supplied screenshots",()=>{
  assert.deepEqual(WHO_WE_ARE_QUIZ_STEPS,[
    "mission_vision_values","heritage_horizons","we_believe"
  ]);
  for(const key of WHO_WE_ARE_QUIZ_STEPS)
    assert.equal(isWhoWeAreQuizStep("orientation_who_we_are",key),true);
  assert.equal(isWhoWeAreQuizStep("orientation_how_we_function","governance"),false);
  assert.match(migration,/st\.step_key='new_minister_orientation'/);
  assert.match(migration,/set is_enabled=false/);
  assert.match(migration,/Now that you have applied for ministerial credentials/);
  assert.match(migration,/EQcw7J2Ewgw/);
  assert.match(migration,/Mission, Vision & Values Orientation/);
  const imported=read("supabase/migrations/0065_new_minister_orientation_videos.sql");
  assert.match(imported,/Heritage & Horizons/);
  assert.match(imported,/We Believe/);
});

test("the three orientation checks match supplied choices and keep answers private",()=>{
  for(const id of ["mission_components","mission_example","early_distinctives",
                   "belief_tenets","culture_response"])
    assert.match(migration,new RegExp('"id":"'+id+'"'));
  assert.match(migration,/"correct":\["disciples","leaders","churches"\]/);
  assert.match(migration,/"correct":\["spirit","planting","missions","women"\]/);
  assert.match(migration,/"correct":"all"/);
  assert.match(migration,/question-'correct'/);
  assert.match(migration,/revoke all on app_private\.pathway_lesson_quizzes from public,anon,authenticated/);
  assert.match(migration,/revoke all on app_private\.applicant_lesson_quiz_answers from public,anon,authenticated/);
  assert.match(migration,/jsonb_array_elements_text\(v_question->'correct'\)/);
  assert.match(migration,/guard_lesson_quiz_completion/);
  assert.match(migration,/Complete the lesson verification questions before continuing/);
  assert.match(migration,/create or replace function app_private\.submit_applicant_lesson_quiz/);
  assert.match(migration,/app_private\.current_applicant_pathway_application/);
});

test("prior completion unlocks later lessons but incomplete prior quizzes do not",()=>{
  const section=done=>({sectionKey:"orientation_who_we_are",steps:[
    {stepKey:"mission_vision_values",complete:Boolean(done[0]),title:"Mission"},
    {stepKey:"heritage_horizons",complete:Boolean(done[1]),title:"Heritage"},
    {stepKey:"we_believe",complete:Boolean(done[2]),title:"Beliefs"}
  ]});
  assert.equal(whoWeArePrerequisite(section([false,false,false]),"mission_vision_values"),null);
  assert.equal(whoWeArePrerequisite(section([false,false,false]),"heritage_horizons").stepKey,"mission_vision_values");
  assert.equal(whoWeArePrerequisite(section([true,false,false]),"we_believe").stepKey,"heritage_horizons");
  assert.equal(whoWeArePrerequisite(section([true,true,false]),"we_believe"),null);
  assert.equal(whoWeArePrerequisite(section([true,true,true]),"we_believe"),null);
  assert.equal(whoWeArePrerequisite({sectionKey:"other",steps:[]},"governance"),null);
});

test("applicant UI cannot use generic mark-complete for a quiz lesson",()=>{
  assert.match(applicant,/quizRequired=isOrientationQuizStep\(sectionKey,stepKey\)/);
  assert.match(applicant,/manualCompletion=step&&!quizRequired/);
  assert.match(applicant,/if\(quizRequired\)/);
  assert.match(applicant,/orientationPrerequisite\(section,stepKey\)/);
  assert.match(applicant,/ApplicantLessonQuiz sectionKey=\{sectionKey\}/);
  assert.match(quizUI,/submitApplicantLessonQuiz/);
  assert.match(quizUI,/result\.passed/);
  assert.match(quizUI,/Not quite. This quiz answer is incorrect. Try again./);
  assert.doesNotMatch(quizUI,/correct\s*[:=]\s*\[/);
  const navigation=read("apps/web/src/components/ApplicantStepNavigation.tsx");
  assert.match(navigation,/disabled=\{item\.locked\}/);
});

test("no course content is removed destructively and completed legacy progress remains valid",()=>{
  assert.doesNotMatch(migration,/delete from public\.applicant_pathway_step_progress/i);
  assert.doesNotMatch(migration,/delete from public\.pathway_steps/i);
  assert.match(migration,/if TG_OP='UPDATE' and OLD.status='complete' then return NEW/);
  assert.match(migration,/on conflict\(application_id,section_key,step_key\) do nothing/);
  assert.match(migration,/select 1 from public\.applicant_pathway_step_progress pr/);
});
