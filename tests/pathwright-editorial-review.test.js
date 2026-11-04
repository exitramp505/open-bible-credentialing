import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const sql=read("supabase/migrations/0095_pathwright_content_polish_and_regional_scope.sql");
const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
const fields=read("apps/web/src/lib/pathwayConditions.ts");
const minister=read("supabase/migrations/0094_orientation_how_we_minister_quizzes.sql");

test("Pathwright polish changes an unpublished revision, not live applicants",()=>{
  assert.match(sql,/revision_number=2 and status='published'/);
  assert.match(sql,/revision_number=3 and status='draft'/);
  assert.match(sql,/app_private\.clone_pathway_version/);
  assert.match(sql,/Expected revision 3 to be the next correction/);
  assert.doesNotMatch(sql,/update public\.applicant_pathway_step_progress/i);
  assert.doesNotMatch(sql,/delete from public\.applicant_pathway_step_progress/i);
  assert.match(sql,/pathway_version_id=v_draft/);
  assert.match(sql,/where q\.pathway_version_id=v_published/);
  assert.match(sql,/if v_source_count<>9/);
  assert.match(sql,/if v_draft_count<>9/);
});

test("East-only region is an actual server-side requirement, not a UI label",()=>{
  assert.match(sql,/join public\.regions r on r\.id=a\.region_id/);
  assert.match(sql,/if v_source='region'/);
  assert.match(sql,/v_field<>'code'/);
  assert.match(sql,/requirement_mode='conditional'/);
  assert.match(sql,/"source":"region","field":"code","operator":"equals","value":"east"/);
  assert.match(sql,/st\.step_key='uniquely_you'/);
  assert.match(sql,/st\.step_key='pioneering_new_churches'/);
  assert.match(builder,/rule\.source==="region"/);
  assert.match(fields,/source: "region"/);
  assert.match(fields,/value: "east"/);
  assert.match(fields,/value: "pacific"/);
});

test("new editorial content restores substantive reading and preparation",()=>{
  for(const text of [
    "Galatians 2:9","Practice 1","Practice 2","Practice 3",
    "Four groups to review","Ministerial Covenant of Ethics",
    "What Happens Next?","Three areas of responsibility",
    "quiet place","your Bible","National review"
  ])assert.ok(sql.includes(text),text);
  assert.ok(sql.includes("The Uniquely You Profiler is required for Open Bible East applicants"));
  // No legacy discussion box or external Pathwright completion process is imported.
  assert.doesNotMatch(sql,/discussion box at the bottom of every step/i);
});

test("Part 3 quiz uses Pathwright teaching objectives with server-side grading",()=>{
  const banks=[...minister.matchAll(/\$quiz\$([\s\S]*?)\$quiz\$::jsonb/g)].map(match=>JSON.parse(match[1]));
  assert.deepEqual(banks.map(b=>b.length),[2,3,2]);
  for(const questions of banks)for(const q of questions){
    assert.ok(["single_select","multi_select"].includes(q.type));
    const ids=q.options.map(option=>option.id);
    const answers=Array.isArray(q.correct)?q.correct:[q.correct];
    assert.ok(answers.every(answer=>ids.includes(answer)));
    assert.ok(ids.length>answers.length);
  }
  assert.deepEqual(banks[0][1].correct,["individual","church","region"]);
  assert.deepEqual(banks[1][2].correct,["orphans","studies","education"]);
  assert.deepEqual(banks[2][1].correct,["newsletters","training","websites","social"]);
});

test("Ministerial License has no required WE BELIEVE book and application fee is $100",()=>{
  const guide=read("docs/current-product-guide.md");
  const review=read("docs/pathwright-31-step-content-review-2026-11-03.md");
  assert.match(sql,/For a Ministerial License, the WE BELIEVE book is an optional study resource/);
  assert.match(sql,/It is not required for the Ministerial License/);
  assert.doesNotMatch(sql,/National credentialing guidance identifies the book as a doctrinal study text/);
  assert.match(guide,/application fee is \*\*\$100\*\*/);
  assert.match(review,/The correct current credentialing application fee is \*\*\$100\*\*/);
});
