import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("native applicant pathway lessons show regional credentialing help",()=>{
  const page=read("apps/web/src/applicant/LivePathwayStep.tsx");
  assert.match(page,/getLiveRegionContact/);
  assert.match(page,/Ask your credentialing team/);
  assert.match(page,/You do not have to figure out the pathway alone/);
  assert.match(page,/mailto:/);
  assert.match(page,/tel:/);
  assert.match(page,/Credentialing Pathway question/);
});

test("pathway help uses the applicant region instead of hard-coded East contact data",()=>{
  const page=read("apps/web/src/applicant/LivePathwayStep.tsx");
  assert.match(page,/context\?\.regionCode/);
  assert.match(page,/getLiveRegionContact\(context\.regionCode\)/);
  assert.doesNotMatch(page,/credentials@openbibleeast\.org/);
  assert.doesNotMatch(page,/937-898-2864/);
});

test("legacy Pathwright help block is removed from the correction draft",()=>{
  const sql=read("supabase/migrations/0058_replace_pathwright_help_with_regional_contact.sql");
  assert.match(sql,/version_label='2026\.1'/);
  assert.match(sql,/draft_kind='correction'/);
  assert.match(sql,/lower\(coalesce\(b\.content->>'title',''\)\)='need help\?'/);
  assert.match(sql,/pathwright_help_replaced/);
  assert.match(sql,/Regional credentialing help card on every native pathway lesson/);
  assert.doesNotMatch(sql,/publish_pathway_version/);
});

test("pathway help stays responsive without introducing hard-coded typography",()=>{
  const css=read("apps/web/src/styles.css");
  assert.match(css,/\.pathway-help-card/);
  assert.match(css,/\.pathway-help-actions/);
  assert.match(css,/@media \(max-width: 760px\)/);
  const block=css.slice(css.indexOf("/* Applicant pathway help */"));
  assert.doesNotMatch(block,/font-size:\s*\d+px/);
});
