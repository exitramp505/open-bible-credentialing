import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("pathway asset storage is public-read but Master-Administrator-write only",()=>{
  const sql=read("supabase/migrations/0053_pathway_asset_storage.sql");
  assert.match(sql,/'pathway-assets'/);
  assert.match(sql,/public,\s*file_size_limit/);
  assert.match(sql,/104857600/);
  assert.match(sql,/pathway_assets_master_insert/);
  assert.match(sql,/pathway_assets_master_update/);
  assert.match(sql,/pathway_assets_master_delete/);
  assert.match(sql,/current_user_can_manage_pathways\(\)/);
});

test("pathway asset bucket restricts first-release media and document types",()=>{
  const sql=read("supabase/migrations/0053_pathway_asset_storage.sql");
  for(const mime of ["image/jpeg","image/png","image/webp","image/gif","application/pdf","video/mp4","video/webm"]){
    assert.match(sql,new RegExp(mime.replace("/","\\/")));
  }
});

test("Pathway Builder can upload image video and file blocks directly",()=>{
  const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  const assets=read("apps/web/src/lib/pathwayAssets.ts");
  assert.match(builder,/uploadPathwayAsset/);
  assert.match(builder,/Upload asset/);
  assert.match(builder,/type==="image"\|\|type==="video"\|\|type==="file"/);
  assert.match(builder,/storagePath/);
  assert.match(assets,/MAX_PATHWAY_ASSET_BYTES = 100 \* 1024 \* 1024/);
  assert.match(assets,/getPublicUrl/);
  assert.match(assets,/versions/);
  assert.match(assets,/crypto\.randomUUID/);
});

test("manual public URL remains available as a fallback",()=>{
  const builder=read("apps/web/src/staff/PathwayBuilderSettings.tsx");
  assert.match(builder,/Or paste a public URL below/);
  assert.match(builder,/placeholder="https:\/\/…"/);
});
