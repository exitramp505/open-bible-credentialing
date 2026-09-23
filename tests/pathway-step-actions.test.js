import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("pathway step actions allow only known native applicant workflows or HTTPS external URLs",()=>{
  const sql=read("supabase/migrations/0061_pathway_step_action_destinations.sql");
  for(const route of ["/me/application","/me/uploads","/me/references","/me/doctrine","/me/sit-waiver"]){
    assert.match(sql,new RegExp(route.replaceAll("/","\\/")));
  }
  assert.match(sql,/External pathway destinations must use HTTPS/);
  assert.match(sql,/Choose either a native workflow or an external URL, not both/);
  assert.match(sql,/require_draft_pathway_version/);
});

test("Master Administrator can configure applicant action destinations without raw JSON",()=>{
  const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  const client=read("apps/web/src/lib/pathwayBuilder.ts");
  assert.match(builder,/Applicant action destination/);
  assert.match(builder,/Native workflow/);
  assert.match(builder,/External URL/);
  assert.match(builder,/Ministerial application/);
  assert.match(builder,/Doctrine assessment/);
  assert.match(builder,/Secular Income Tithe Waiver/);
  assert.match(builder,/savePathwayStepAction/);
  assert.match(client,/save_pathway_step_action/);
});

test("workflow destinations are shown only for applicant or shared non-content steps",()=>{
  const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  assert.match(builder,/owner==="applicant"\|\|owner==="shared"/);
  assert.match(builder,/!\["content","video","acknowledgement"\]\.includes\(type\)/);
});

test("publish readiness blocks actionable applicant steps without a destination",()=>{
  const sql=read("supabase/migrations/0062_pathway_action_publish_validation.sql");
  assert.match(sql,/applicant_step_missing_action_destination/);
  assert.match(sql,/applicant_step_has_multiple_destinations/);
  assert.match(sql,/step_type in \('form','upload','payment','assessment','external_link'\)/);
  assert.match(sql,/pathway_version_validation_with_actions/);
  assert.match(sql,/publish_pathway_version/);
});
