import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("draft pathway sections and steps can be reordered as complete ordered sets",()=>{
  const sql=read("supabase/migrations/0054_pathway_drag_reorder.sql");
  assert.match(sql,/reorder_pathway_sections/);
  assert.match(sql,/reorder_pathway_steps/);
  assert.match(sql,/require_draft_pathway_version/);
  assert.match(sql,/Reorder must include every active section exactly once/);
  assert.match(sql,/Reorder must include every active step exactly once/);
  assert.match(sql,/ordinality\*10/);
});

test("Pathway Builder exposes drag handles while preserving button reorder fallbacks",()=>{
  const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  assert.match(builder,/Drag step to reorder/);
  assert.match(builder,/Drag section to reorder/);
  assert.match(builder,/reorderPathwaySections/);
  assert.match(builder,/reorderPathwaySteps/);
  assert.match(builder,/movePathwayItem\("step"/);
  assert.match(builder,/movePathwayItem\("section"/);
});

test("dragging is enabled only for editable drafts",()=>{
  const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  assert.match(builder,/draggable=\{editable\}/);
  assert.match(builder,/if\(!editable\)return/);
  assert.match(builder,/editable\?\?false/);
});
