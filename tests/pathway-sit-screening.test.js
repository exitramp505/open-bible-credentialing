import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("SIT pathway step uses the native eligibility screening instead of a fake generic condition",()=>{
  const sql=read("supabase/migrations/0063_sit_screening_and_readiness_cleanup.sql");
  assert.match(sql,/step_key='sit_waiver'/);
  assert.match(sql,/requirement_mode='required'/);
  assert.match(sql,/visibility_rule='\{\}'::jsonb/);
  assert.match(sql,/'nativeRoute','\/me\/sit-waiver'/);
  assert.match(sql,/three-question eligibility screening/);
  assert.match(sql,/native workflow determines applicable versus not applicable/);
});

test("external-link action validation accepts a populated link block",()=>{
  const sql=read("supabase/migrations/0063_sit_screening_and_readiness_cleanup.sql");
  assert.match(sql,/v_link_block_count/);
  assert.match(sql,/b\.block_type='link'/);
  assert.match(sql,/v_native is null and v_external is null and v_link_block_count=0/);
});

test("combined readiness removes the older duplicate external-link missing-url blocker",()=>{
  const sql=read("supabase/migrations/0063_sit_screening_and_readiness_cleanup.sql");
  assert.match(sql,/external_link_step_missing_url/);
  assert.match(sql,/pathway_action_destination_blockers/);
  assert.match(sql,/pathway_version_validation_with_actions/);
});

test("native SIT page owns applicability screening",()=>{
  const page=read("apps/web/src/applicant/SitWaiver.tsx");
  assert.match(page,/hasSecularIncome/);
  assert.match(page,/ministryOtherThanLeadPastor/);
  assert.match(page,/attendsAffiliatedOpenBibleChurch/);
  assert.match(page,/A SIT Waiver does not apply/);
  assert.match(page,/The waiver application only applies when all three conditions are met/);
});
