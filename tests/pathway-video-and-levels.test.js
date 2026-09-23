import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("pathway videos embed supported YouTube and Vimeo URLs inline",()=>{
  const component=read("apps/web/src/components/PathwayContentBlocks.tsx");
  const css=read("apps/web/src/styles.css");
  assert.match(component,/youtube\.com\/embed/);
  assert.match(component,/player\.vimeo\.com\/video/);
  assert.match(component,/<iframe/);
  assert.match(component,/allowFullScreen/);
  assert.match(component,/loading="lazy"/);
  assert.match(css,/\.pathway-content-video-frame/);
  assert.match(css,/aspect-ratio:\s*16 \/ 9/);
});

test("unknown video URLs keep the safe external-link fallback",()=>{
  const component=read("apps/web/src/components/PathwayContentBlocks.tsx");
  assert.match(component,/Watch video/);
  assert.match(component,/target="_blank"/);
  assert.match(component,/rel="noreferrer"/);
});

test("credential-level draft content reflects the current four Open Bible East levels",()=>{
  const sql=read("supabase/migrations/0055_refresh_current_credential_levels_content.sql");
  for(const label of ["Ministerial License","Certified Ministerial License","Ordination","Specialized License"]){
    assert.match(sql,new RegExp(label));
  }
  assert.match(sql,/INSTE Discipleship 1 and 2/);
  assert.match(sql,/New Testament Survey/);
  assert.match(sql,/Old Testament Survey/);
  assert.match(sql,/Hermeneutics/);
  assert.match(sql,/Homiletics/);
  assert.match(sql,/at least three years of active ministry experience/);
  assert.match(sql,/https:\/\/www\.openbibleeast\.org\/credentials/);
  assert.doesNotMatch(sql,/publish_pathway_version/);
});
