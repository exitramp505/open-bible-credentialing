import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("pathway builder foundation is versioned and assigns applications to a version",()=>{
  const sql=read("supabase/migrations/0048_pathway_builder_foundation.sql");
  assert.match(sql,/create table public\.pathway_versions/);
  assert.match(sql,/status text not null default 'draft'.*'published'.*'retired'/s);
  assert.match(sql,/add column pathway_version_id uuid references public\.pathway_versions/);
  assert.match(sql,/assign_default_pathway_version/);
  assert.match(sql,/version_label,'2026\.1','published'/);
});

test("published pathways are edited through drafts, not in place",()=>{
  const sql=read("supabase/migrations/0048_pathway_builder_foundation.sql");
  assert.match(sql,/require_draft_pathway_version/);
  assert.match(sql,/create_pathway_draft/);
  assert.match(sql,/publish_pathway_version/);
  assert.match(sql,/set status='retired'/);
});

test("pathway builder exposes sections, steps, owners, types, and ordering",()=>{
  const sql=read("supabase/migrations/0048_pathway_builder_foundation.sql");
  assert.match(sql,/create table public\.pathway_sections/);
  assert.match(sql,/create table public\.pathway_steps/);
  assert.match(sql,/owner_kind/);
  assert.match(sql,/step_type/);
  assert.match(sql,/requirement_mode/);
  assert.match(sql,/move_pathway_item/);
  assert.match(sql,/set_pathway_item_enabled/);
});

test("Pathway Builder is a Settings section for master administrators",()=>{
  const settings=read("apps/web/src/staff/StaffSettings.tsx");
  assert.match(settings,/Pathway Builder/);
  assert.match(settings,/isMaster\?\["pathway"/);
  assert.match(settings,/<PathwayBuilderSettings/);
});

test("internal applicant views show the assigned pathway version subtly",()=>{
  const card=read("apps/web/src/staff/ApplicantSummaryCard.tsx");
  const file=read("apps/web/src/staff/StaffApplicantPage.tsx");
  assert.match(card,/Pathway \{row\.pathwayVersionLabel\}/);
  assert.match(file,/Pathway \{row\.pathwayVersionLabel\}/);
  assert.match(card,/applicant-pathway-version/);
});
