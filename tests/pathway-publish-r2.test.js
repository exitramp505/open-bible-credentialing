import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Pathway 2026.1 revision 2 publish migration refuses unresolved blockers",()=>{
  const sql=read("supabase/migrations/0067_publish_pathway_2026_1_revision_2.sql");
  assert.match(sql,/version_label=\'2026\.1\'/);
  assert.match(sql,/revision_number=2/);
  assert.match(sql,/pathway_version_validation_with_actions/);
  assert.match(sql,/still has % publish blocker/);
});

test("publish migration retires the prior revision and migrates same-label applicants",()=>{
  const sql=read("supabase/migrations/0067_publish_pathway_2026_1_revision_2.sql");
  assert.match(sql,/set status=\'retired\'/);
  assert.match(sql,/set status=\'published\'/);
  assert.match(sql,/set pathway_version_id=v_version\.id/);
  assert.match(sql,/old\.version_label=v_version\.version_label/);
  assert.match(sql,/applicationsUpdated/);
});

test("publish migration is idempotent once revision 2 is already published",()=>{
  const sql=read("supabase/migrations/0067_publish_pathway_2026_1_revision_2.sql");
  assert.match(sql,/if v_version\.status=\'published\' then/);
  assert.match(sql,/return;/);
});
