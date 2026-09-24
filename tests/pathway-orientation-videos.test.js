import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("New Ministers Orientation uses the eight verified Vimeo links from the supplied video-link document",()=>{
  const sql=read("supabase/migrations/0065_new_minister_orientation_videos.sql");
  const urls=[
    "https://vimeo.com/362337311/d87e85004a?fl=pl&fe=vl",
    "https://vimeo.com/362368460/04222b9ce5?fl=pl&fe=vl",
    "https://vimeo.com/362334337/d99e949fa2?f",
    "https://vimeo.com/362352135/c5f49b468e?fl=pl&fe=vl",
    "https://vimeo.com/360876514/5dc73305f3?fl=pl&fe=vl",
    "https://vimeo.com/362345416/3f8ab89b31?fl=pl&fe=vl",
    "https://vimeo.com/362330284/d7514b6d42?fl=pl&fe=vl",
    "https://vimeo.com/362643174/20fcb3f5e1?fl=pl&fe=vl"
  ];
  for(const url of urls) assert.equal(sql.includes(url),true,`missing ${url}`);
  assert.match(sql,/verifiedVideoCount\',8/);
});

test("the two orientation overview steps without supplied videos become native content",()=>{
  const sql=read("supabase/migrations/0065_new_minister_orientation_videos.sql");
  assert.match(sql,/step_key=\'new_minister_orientation\'/);
  assert.match(sql,/step_key=\'mission_vision_values\'/);
  assert.match(sql,/step_type=\'content\'/);
  assert.match(sql,/Open Bible Churches exists to globally make disciples, develop leaders, and multiply churches/);
  assert.match(sql,/MULTIPLY Core Values/);
});

test("unlisted Vimeo URLs preserve their privacy hash when embedded",()=>{
  const component=read("apps/web/src/components/PathwayContentBlocks.tsx");
  assert.match(component,/const privateHash/);
  assert.match(component,/embed\.searchParams\.set\("h", privateHash\)/);
  assert.match(component,/player\.vimeo\.com\/video/);
});

test("orientation migration stays in the unpublished 2026.1 correction draft",()=>{
  const sql=read("supabase/migrations/0065_new_minister_orientation_videos.sql");
  assert.match(sql,/version_label=\'2026\.1\'/);
  assert.match(sql,/status=\'draft\'/);
  assert.match(sql,/draft_kind=\'correction\'/);
  assert.doesNotMatch(sql,/publish_pathway_version/);
});
