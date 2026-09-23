import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("applicant pathway progress survives same-label correction revisions by stable keys",()=>{
  const sql=read("supabase/migrations/0050_applicant_pathway_content_runtime.sql");
  assert.match(sql,/applicant_pathway_step_progress/);
  assert.match(sql,/section_key text not null/);
  assert.match(sql,/step_key text not null/);
  assert.match(sql,/unique\(application_id,section_key,step_key\)/);
});

test("applicant pathway RPC exposes only assigned active applicant/shared content",()=>{
  const sql=read("supabase/migrations/0050_applicant_pathway_content_runtime.sql");
  assert.match(sql,/current_applicant_pathway/);
  assert.match(sql,/a\.pathway_version_id|pathway_version_id/);
  assert.match(sql,/owner_kind in \('applicant','shared'\)/);
  assert.match(sql,/archived_at is null/);
  assert.match(sql,/is_enabled/);
  assert.doesNotMatch(sql,/'versionLabel'/);
});

test("manual completion is limited to learning content, not dedicated workflows",()=>{
  const sql=read("supabase/migrations/0050_applicant_pathway_content_runtime.sql");
  assert.match(sql,/step_type not in \('content','video','external_link','acknowledgement'\)/);
  assert.match(sql,/This requirement is completed through its dedicated workflow/);
});

test("applicant content route renders builder blocks and mark-complete flow",()=>{
  const app=read("apps/web/src/App.tsx");
  const page=read("apps/web/src/applicant/LivePathwayStep.tsx");
  const blocks=read("apps/web/src/components/PathwayContentBlocks.tsx");
  const home=read("apps/web/src/applicant/LiveApplicantHome.tsx");
  assert.match(app,/\/me\/pathway\/:sectionKey\/:stepKey/);
  for(const type of ["heading","paragraph","image","video","file","link","callout","checklist","acknowledgement"]){
    assert.match(blocks,new RegExp('block\\.blockType === "'+type+'"'));
  }
  assert.match(page,/PathwayContentBlocks/);
  assert.match(page,/Mark complete & continue/);
  assert.match(page,/completeApplicantPathwayStep/);
  assert.match(home,/applicantStepPath/);
  assert.match(home,/learningSteps/);
});

test("empty placeholder builder steps stay hidden from applicants until content exists",()=>{
  const client=read("apps/web/src/lib/applicantPathway.ts");
  assert.match(client,/step\.blocks\.length > 0 \|\| Boolean\(step\.externalUrl\)/);
});
