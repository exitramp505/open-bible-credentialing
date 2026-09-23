import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Pathwright wave 2 stays in the unpublished 2026.1 correction draft",()=>{
  const sql=read("supabase/migrations/0059_pathwright_content_import_wave2.sql");
  assert.match(sql,/version_label='2026\.1'/);
  assert.match(sql,/status='draft'/);
  assert.match(sql,/draft_kind='correction'/);
  assert.doesNotMatch(sql,/publish_pathway_version/);
});

test("Pathwright wave 2 fills statements application prep and doctrine prep",()=>{
  const sql=read("supabase/migrations/0059_pathwright_content_import_wave2.sql");
  for(const key of ["official_statements","ministerial_standards","before_application","prepare_doctrine"]){
    assert.match(sql,new RegExp("'"+key+"'"));
  }
  assert.match(sql,/Open the current Open Bible Manual/);
  assert.match(sql,/Mark complete & continue/);
});

test("ministerial application prep matches native autosave and sealed submission behavior",()=>{
  const sql=read("supabase/migrations/0059_pathwright_content_import_wave2.sql");
  const app=read("apps/web/src/applicant/LiveMinisterialApplication.tsx");
  const shared=read("packages/shared/ministerial-application.js");
  assert.match(sql,/draft saves automatically/i);
  assert.match(sql,/responses are sealed unless credentialing staff reopens/i);
  assert.match(app,/autosaveLiveApplication/);
  assert.match(shared,/These acknowledgements replace the manual save\/signature page in the Jotform version/);
});

test("doctrine prep mirrors the current assessment rules",()=>{
  const sql=read("supabase/migrations/0059_pathwright_content_import_wave2.sql");
  const doctrine=read("apps/web/src/applicant/DoctrineAssessment.tsx");
  assert.match(sql,/21 objective questions and eight essay responses/);
  assert.match(sql,/three hours once you start/);
  assert.match(sql,/Your Bible is the only resource allowed/);
  assert.match(sql,/opens after your ministerial references are underway/);
  assert.match(doctrine,/21 objective questions and eight essay responses/);
  assert.match(doctrine,/Time limit:<\/strong> 3 hours/);
  assert.match(doctrine,/Allowed resource:<\/strong> Your Bible only/);
});

test("formal statement subscriptions remain in the ministerial application",()=>{
  const sql=read("supabase/migrations/0059_pathwright_content_import_wave2.sql");
  const application=read("packages/shared/ministerial-application.js");
  assert.match(sql,/formal affirmation is completed in the ministerial application/i);
  assert.match(sql,/formal subscription to the Ministerial Covenant of Ethics/i);
  assert.match(application,/officialStatements/);
  assert.match(application,/ministerialCovenantEthics/);
});
