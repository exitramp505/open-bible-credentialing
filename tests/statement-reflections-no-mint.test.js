import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {STATEMENT_REFLECTION_PROMPTS,isStatementReflectionStep,validStatementReflection}
 from "../packages/shared/statement-reflection-prompts.js";

const read=(p)=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("all five Our Statements lessons ask a specific reflection, not a generic checkbox",()=>{
 const keys=["open_bible_manual","our_statements","statement_of_faith","official_statements","ministerial_standards"];
 assert.deepEqual(Object.keys(STATEMENT_REFLECTION_PROMPTS).sort(),keys.slice().sort());
 const prompts=Object.values(STATEMENT_REFLECTION_PROMPTS);
 assert.equal(new Set(prompts).size,5);
 assert.ok(prompts.every(s=>s.length>=45&&s.includes("?")));
 for(const key of keys)assert.equal(isStatementReflectionStep("our_statements",key),true);
 assert.equal(isStatementReflectionStep("orientation_who_we_are","new_minister_orientation"),false);
 assert.equal(isStatementReflectionStep("our_statements","application_fee"),false);
 assert.equal(validStatementReflection("I agree"),false);
 assert.equal(validStatementReflection("Something meaningful stood out"),true);
});

test("applicant reflections autosave drafts with an optional questions field",()=>{
 const page=read("apps/web/src/applicant/LivePathwayStep.tsx");
 const api=read("apps/web/src/lib/statementReflections.ts");
 assert.match(page,/getApplicantStatementReflection\(stepKey\)/);
 assert.match(page,/saveApplicantStatementReflection\(stepKey,reflectionText,reflectionQuestions\)/);
 assert.match(page,/window\.setTimeout/);
 assert.match(page,/await reflectionQueue\.current\.catch/);
 assert.match(page,/validStatementReflection\(reflectionText\)/);
 assert.match(page,/Save response & continue/);
 assert.match(page,/Questions or concerns you'd like to discuss/);
 assert.match(page,/role="status" aria-live="polite"/);
 assert.match(api,/current_applicant_statement_reflection/);
 assert.match(api,/save_applicant_statement_reflection/);
});

test("server validates each reflection before marking lesson complete",()=>{
 const migration=read("supabase/migrations/0073_applicant_statement_reflections.sql");
 assert.match(migration,/create table public\.applicant_statement_reflections/);
 assert.match(migration,/primary key \(application_id,step_key\)/);
 assert.match(migration,/enable row level security/);
 assert.match(migration,/revoke all on public\.applicant_statement_reflections from public,anon,authenticated/);
 assert.match(migration,/grant all on public\.applicant_statement_reflections to service_role/);
 assert.match(migration,/p_section_key='our_statements'/);
 assert.match(migration,/char_length\(trim\(r\.reflection_text\)\)>=12/);
 assert.match(migration,/Write a short reflection about this reading before continuing/);
 assert.match(migration,/app_private\.current_applicant_pathway_application\(\)/);
 assert.match(migration,/and ps\.section_key='our_statements'/);
});

test("only regional credentialing staff with matching roles or national admin can view answers",()=>{
 const m=read("supabase/migrations/0073_applicant_statement_reflections.sql");
 const staff=m.slice(m.indexOf("create or replace function public.current_staff_statement_reflections("));
 assert.match(staff,/a\.region_id into v_region/);
 assert.match(staff,/u\.status='active'/);
 for(const role of ["credentialing_manager","regional_administrator","red"]){
  assert.match(staff,new RegExp("user_has_role\\('"+role+"',v_region\\)"));
 }
 assert.match(staff,/app_private\.user_is_national_admin\(\)/);
 assert.match(m,/revoke all on function public.current_staff_statement_reflections\(uuid\) from public,anon,authenticated/);
 const panel=read("apps/web/src/staff/ApplicantStatementReflectionsPanel.tsx");
 const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
 assert.match(panel,/getStaffStatementReflections\(applicationId\)/);
 assert.match(panel,/Questions or concerns for the credentialing team/);
 assert.match(timeline,/canReviewStatements/);
 assert.match(timeline,/ApplicantStatementReflectionsPanel/);
});

test("introductory acknowledgement prose is hidden without removing manual completion controls",()=>{
 const blocks=read("apps/web/src/components/PathwayContentBlocks.tsx");
 const page=read("apps/web/src/applicant/LivePathwayStep.tsx");
 assert.match(blocks,/block\.blockType === "acknowledgement"/);
 assert.match(blocks,/return null;/);
 assert.doesNotMatch(blocks,/I am ready to begin the New Ministers Orientation/);
 assert.match(page,/completeApplicantPathwayStep/);
 assert.match(page,/Mark complete & continue/);
});

test("Credentialing bans mint/teal while reserving forest green for completed status",()=>{
 const files=[
  "apps/web/src/cmc-design-tokens.css",
  "apps/web/src/styles.css",
  "apps/web/src/applicant/applicant-experience.css",
  "apps/web/src/staff/interview-committee.css",
  "apps/web/src/staff/interview-packet.css"
 ];
 const palette=files.map(read).join("\n").toLowerCase();
 for(const forbidden of ["#4da79c","#236f68","#ecfdf5","#a7f3d0","#d4eae4","#e8f6ed","#eef8f0","#166534"]){
  assert.ok(!palette.includes(forbidden),"Mint/green color still present: "+forbidden);
 }
 const tokens=read(files[0]),css=read(files[1]);
 assert.match(tokens,/--cmcSage: #b7a78a;/);
 assert.match(tokens,/--cmcSageText: #51493c;/);
 assert.match(tokens,/--cmcFocusRing: 2px solid var\(--cmcEmberText\);/);
 assert.match(css,/\.ok \{ background: var\(--obe-complete-soft\);/);
 assert.match(css,/\.inline-status\.complete \{\s*background: var\(--obe-complete-soft\);\s*color: var\(--obe-complete\);/);
 assert.match(css,/\.reference-simple-indicator\.completed \{[\s\S]*?background: var\(--obe-complete\);/);
 assert.match(css,/\.reference-reminder-success \{ color: var\(--obe-complete\);/);
 assert.match(css,/\.credentialing-phase\.complete \.credentialing-phase-dot \{\s*background: var\(--obe-complete\);/);
 assert.match(read("apps/web/src/applicant/applicant-experience.css"),/\.applicant-step-nav \.complete > span:first-child \{ color: var\(--obe-complete-on-dark\); \}/);
 assert.match(read("apps/web/src/applicant/applicant-experience.css"),/\.doctrine-section-content \.choice-card:has\(input:checked\) \{ border-color: var\(--obe-gold-text\);/);
 assert.match(read("docs/ui-design-system.md"),/forest green for genuine completion and success/);
 assert.match(read("docs/ui-design-system.md"),/forest green for genuine completion and success/);
});
