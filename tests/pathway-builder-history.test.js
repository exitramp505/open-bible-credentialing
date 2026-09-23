import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Master Administrator can read pathway revision activity history",()=>{
  const sql=read("supabase/migrations/0057_pathway_builder_history.sql");
  assert.match(sql,/current_pathway_builder_history/);
  assert.match(sql,/Only a master administrator can view pathway history/);
  assert.match(sql,/pathway_admin_events/);
  assert.match(sql,/actorName/);
  assert.match(sql,/actorEmail/);
  assert.match(sql,/limit greatest\(1,least\(coalesce\(p_limit,100\),250\)\)/);
});

test("common builder edits add audit events",()=>{
  const sql=read("supabase/migrations/0057_pathway_builder_history.sql");
  for(const action of [
    "section_created",
    "section_updated",
    "step_created",
    "step_updated",
    "item_enabled",
    "item_disabled",
    "step_visibility_rule_updated",
    "sections_reordered",
    "steps_reordered",
    "content_block_created",
    "content_block_updated"
  ]){
    assert.match(sql,new RegExp("'"+action+"'"));
  }
  assert.match(sql,/record_pathway_admin_event/);
});

test("Pathway Builder shows selected-revision activity history",()=>{
  const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  const api=read("apps/web/src/lib/pathwayBuilder.ts");
  assert.match(builder,/Activity history/);
  assert.match(builder,/historyLabel/);
  assert.match(builder,/event\.actorName/);
  assert.match(builder,/getPathwayBuilderHistory/);
  assert.match(api,/current_pathway_builder_history/);
  assert.match(api,/PathwayHistoryEvent/);
});
