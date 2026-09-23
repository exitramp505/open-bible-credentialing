import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("publish readiness validates enabled sections and conditional rules",()=>{
  const sql=read("supabase/migrations/0058_pathway_publish_readiness.sql");
  assert.match(sql,/no_enabled_sections/);
  assert.match(sql,/section_has_no_enabled_steps/);
  assert.match(sql,/conditional_step_missing_rule/);
  assert.match(sql,/requirement_mode='conditional'/);
  assert.match(sql,/visibility_rule/);
});

test("publish readiness blocks incomplete applicant learning resources",()=>{
  const sql=read("supabase/migrations/0058_pathway_publish_readiness.sql");
  assert.match(sql,/learning_step_has_no_content/);
  assert.match(sql,/acknowledgement_step_missing_acknowledgement/);
  assert.match(sql,/video_step_missing_video/);
  assert.match(sql,/external_link_step_missing_url/);
  assert.match(sql,/content_block_missing_url/);
  assert.match(sql,/owner_kind in \('applicant','shared'\)/);
});

test("blank low-risk content is a warning rather than a publish blocker",()=>{
  const sql=read("supabase/migrations/0058_pathway_publish_readiness.sql");
  assert.match(sql,/content_block_blank_text/);
  assert.match(sql,/checklist_has_no_items/);
  assert.match(sql,/'severity','warning'/);
  assert.match(sql,/'warningCount'/);
});

test("server refuses publish when readiness blockers remain",()=>{
  const sql=read("supabase/migrations/0058_pathway_publish_readiness.sql");
  assert.match(sql,/v_validation:=app_private\.pathway_version_validation\(p_version_id\)/);
  assert.match(sql,/blockerCount/);
  assert.match(sql,/This pathway is not ready to publish/);
  assert.match(sql,/applicationsUpdated/);
});

test("Master Administrator sees readiness blockers before publish",()=>{
  const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  const client=read("apps/web/src/lib/pathwayBuilder.ts");
  assert.match(builder,/Publish readiness/);
  assert.match(builder,/Must fix before publishing/);
  assert.match(builder,/getPathwayVersionValidation/);
  assert.match(builder,/validation\.blockerCount>0/);
  assert.match(builder,/disabled=\{busy\|\|!validation\|\|validation\.blockerCount>0\}/);
  assert.match(client,/current_pathway_version_validation/);
  assert.match(client,/PathwayValidationResult/);
});

test("publish validation RPC is Master-Administrator-only",()=>{
  const sql=read("supabase/migrations/0058_pathway_publish_readiness.sql");
  assert.match(sql,/Only a master administrator can validate pathway versions/);
  assert.match(sql,/current_user_can_manage_pathways\(\)/);
  assert.match(sql,/revoke all on function public\.current_pathway_version_validation\(uuid\) from public,anon/);
  assert.match(sql,/grant execute on function public\.current_pathway_version_validation\(uuid\) to authenticated/);
});
