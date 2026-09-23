import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Pathwright wave 3 stays in the unpublished 2026.1 correction draft",()=>{
  const sql=read("supabase/migrations/0060_pathwright_content_import_wave3.sql");
  assert.match(sql,/version_label='2026\.1'/);
  assert.match(sql,/status='draft'/);
  assert.match(sql,/draft_kind='correction'/);
  assert.doesNotMatch(sql,/publish_pathway_version/);
});

test("Pathwright wave 3 fills Open Bible East multiplication and approval-process lessons",()=>{
  const sql=read("supabase/migrations/0060_pathwright_content_import_wave3.sql");
  assert.match(sql,/pioneering_new_churches/);
  assert.match(sql,/approval_process/);
  assert.match(sql,/Church Multiplication Collective/);
  assert.match(sql,/Credential interview/);
  assert.match(sql,/Regional decision/);
  assert.match(sql,/National review/);
  assert.match(sql,/Credential issuance and next steps/);
});

test("multiplication lesson points to current Open Bible East church-planting page",()=>{
  const sql=read("supabase/migrations/0060_pathwright_content_import_wave3.sql");
  assert.match(sql,/https:\/\/www\.openbibleeast\.org\/church-planting/);
  assert.match(sql,/Planter and team assessment/);
  assert.match(sql,/Mentorship and coaching/);
  assert.match(sql,/Governance and sending-church partnership/);
});

test("approval lesson preserves human credentialing decisions",()=>{
  const sql=read("supabase/migrations/0060_pathwright_content_import_wave3.sql");
  const guide=read("docs/current-product-guide.md");
  assert.match(sql,/Human review remains part of the process/);
  assert.match(sql,/does not itself guarantee or issue a credential/);
  assert.match(guide,/Preserve human judgment/);
});
