import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("conditional pathway rules read only supported applicant form sources",()=>{
  const sql=read("supabase/migrations/0056_pathway_conditional_rules.sql");
  assert.match(sql,/getting_acquainted/);
  assert.match(sql,/ministerial_credentials_application/);
  assert.match(sql,/ministerial_application/);
  assert.match(sql,/pathway_rule_source_answers/);
  assert.match(sql,/answers #> string_to_array\(v_field,'\.'\)/);
});

test("conditional rule evaluator supports safe comparisons and future all/any groups",()=>{
  const sql=read("supabase/migrations/0056_pathway_conditional_rules.sql");
  for(const operator of ["equals","not_equals","is_true","is_false","is_set","is_not_set"]){
    assert.match(sql,new RegExp("'"+operator+"'"));
  }
  assert.match(sql,/jsonb_typeof\(p_rule->'all'\)='array'/);
  assert.match(sql,/jsonb_typeof\(p_rule->'any'\)='array'/);
});

test("applicant runtime hides unmet conditional steps and blocks direct completion",()=>{
  const sql=read("supabase/migrations/0056_pathway_conditional_rules.sql");
  assert.match(sql,/st\.requirement_mode<>'conditional'/);
  assert.match(sql,/pathway_visibility_rule_matches\(v_application_id,st\.visibility_rule\)/);
  assert.match(sql,/This conditional pathway step is not currently available/);
});

test("Master Administrator builder offers a simple human-readable condition editor",()=>{
  const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  const conditions=read("apps/web/src/lib/pathwayConditions.ts");
  assert.match(builder,/Show this step when…/);
  assert.match(builder,/Applicant answer/);
  assert.match(builder,/Does not equal/);
  assert.match(builder,/Has an answer/);
  assert.match(builder,/Has no answer/);
  assert.match(builder,/savePathwayStepVisibilityRule/);
  assert.match(conditions,/Getting Acquainted/);
  assert.match(conditions,/Ministerial application/);
  assert.match(conditions,/marital\.previousMarriages/);
  assert.match(conditions,/applicantPreviousMarriages/);
  assert.match(conditions,/criminalConviction/);
  assert.match(conditions,/countryOfCurrentCitizenship/);
});

test("non-conditional steps clear old visibility rules when saved",()=>{
  const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  assert.match(builder,/if\(mode!=="conditional"\)return \{\};/);
  assert.match(builder,/savePathwayStepVisibilityRule\(step\.id,rule\)/);
});
