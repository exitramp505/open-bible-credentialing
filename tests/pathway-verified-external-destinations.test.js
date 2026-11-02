import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("verified external requirements are added only to the unpublished 2026.1 correction draft",()=>{
  const sql=read("supabase/migrations/0064_verified_external_pathway_destinations.sql");
  assert.match(sql,/version_label='2026\.1'/);
  assert.match(sql,/status='draft'/);
  assert.match(sql,/draft_kind='correction'/);
  assert.doesNotMatch(sql,/publish_pathway_version/);
});

test("Uniquely You uses the verified current online profile destination",()=>{
  const sql=read("supabase/migrations/0064_verified_external_pathway_destinations.sql");
  assert.match(sql,/step_key='uniquely_you'/);
  assert.match(sql,/step_type='assessment'/);
  assert.match(sql,/https:\/\/uniquelyyou\.org\/content\/combining-16-spiritual-gifts-and-4-disc-personality-types-online-profile/);
  assert.match(sql,/credentialing team confirms this external requirement after your results are received/);
});

test("Life Benefit Plan now has a secure in-app National form",()=>{
  const sql=read("supabase/migrations/0088_replace_jotform_beneficiary_pathway_link.sql");
  const routes=read("packages/shared/pathway-navigation.js");
  assert.match(sql,/step_key='life_beneficiary'/);
  assert.match(sql,/'externalUrl'/);
  assert.match(sql,/'nativeRoute','\/me\/beneficiary'/);
  assert.match(routes,/stepKey==="life_beneficiary"/);
  assert.match(routes,/"\/me\/beneficiary"/);
  assert.match(read("apps/web/src/App.tsx"),/LiveLifeBenefit/);
  assert.match(read("apps/web/src/applicant/LivePathwayStep.tsx"),/jotform\\.com/);
});

test("external forms and assessments cannot self-complete through the learning page",()=>{
  const client=read("apps/web/src/lib/applicantPathway.ts");
  const page=read("apps/web/src/applicant/LivePathwayStep.tsx");
  assert.match(client,/canApplicantCompleteLearningStep\(step\)/);
  assert.match(client,/step\.stepType === "form"/);
  assert.match(client,/step\.stepType === "assessment"/);
  assert.match(page,/manualCompletion/);
  assert.match(page,/confirmed separately by your credentialing team/);
  assert.match(page,/manualCompletion\s*\?/);
});
