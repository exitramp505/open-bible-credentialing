import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Pathwright wave 1 imports into an unpublished 2026.1 correction draft",()=>{
  const sql=read("supabase/migrations/0051_pathwright_content_import_wave1.sql");
  assert.match(sql,/version_label='2026\.1'/);
  assert.match(sql,/draft_kind='correction'/);
  assert.match(sql,/clone_pathway_version/);
  assert.doesNotMatch(sql,/publish_pathway_version/);
  assert.match(sql,/Pathwright content migration wave 1/);
});

test("Pathwright wave 1 seeds the first five learning steps",()=>{
  const sql=read("supabase/migrations/0051_pathwright_content_import_wave1.sql");
  for(const key of ["introduction","credential_levels","open_bible_manual","our_statements","statement_of_faith"]){
    assert.match(sql,new RegExp("'"+key+"'"));
  }
  assert.match(sql,/Mark complete & continue/);
  assert.match(sql,/https:\/\/www\.openbible\.org\/resources\/open-bible-manual/);
});

test("formal statement affirmation remains in the ministerial application",()=>{
  const sql=read("supabase/migrations/0051_pathwright_content_import_wave1.sql");
  const application=read("packages/shared/ministerial-application.js");
  assert.match(sql,/formal subscription.*recorded in the ministerial application/i);
  assert.match(application,/statementsOfFaith/);
  assert.match(application,/ministerialCovenantEthics/);
  assert.match(application,/officialStatements/);
});

test("legacy course links are flagged for verification rather than published blindly",()=>{
  const sql=read("supabase/migrations/0051_pathwright_content_import_wave1.sql");
  assert.match(sql,/Course-link review before publication/);
  assert.match(sql,/Legacy Pathwright course links are being verified/);
});
