import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Master Administrator can preview applicant-facing draft content without completing it",()=>{
  const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  assert.match(builder,/Preview applicant view/);
  assert.match(builder,/Master Administrator preview/);
  assert.match(builder,/This preview is not visible to applicants/);
  assert.match(builder,/Preview only — completion is disabled/);
  assert.doesNotMatch(builder,/completeApplicantPathwayStep/);
});

test("admin preview reuses the same renderer as the applicant content page",()=>{
  const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  const applicant=read("apps/web/src/applicant/LivePathwayStep.tsx");
  const shared=read("apps/web/src/components/PathwayContentBlocks.tsx");
  assert.match(builder,/import PathwayContentBlocks/);
  assert.match(applicant,/import PathwayContentBlocks/);
  assert.match(builder,/<PathwayContentBlocks blocks=\{step\.blocks\}/);
  assert.match(applicant,/<PathwayContentBlocks blocks=\{step\.blocks\}/);
  for(const type of ["heading","paragraph","image","video","file","link","callout","checklist","acknowledgement"]){
    assert.match(shared,new RegExp('block\\.blockType === "'+type+'"'));
  }
});

test("admin preview includes only populated enabled applicant/shared steps",()=>{
  const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  assert.match(builder,/step\.enabled/);
  assert.match(builder,/step\.ownerKind==="applicant" \|\| step\.ownerKind==="shared"/);
  assert.match(builder,/step\.blocks\.length>0 \|\| Boolean\(step\.config\?\.externalUrl\)/);
  assert.match(builder,/filter\(\(section\)=>section\.enabled\)/);
});

test("internal Pathwright review concern is removed from applicant content and retained in admin metadata",()=>{
  const sql=read("supabase/migrations/0052_internalize_pathwright_review_note.sql");
  assert.match(sql,/Course-link review before publication/);
  assert.match(sql,/delete from public\.pathway_step_blocks/);
  assert.match(sql,/Internal review before publication:/);
  assert.match(sql,/Specialized License/);
  assert.match(sql,/draft_review_note_internalized/);
});
