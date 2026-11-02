import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Uniquely You has one profiler link and one on-page PDF upload, without duplicate generic actions",()=>{
  const page=read("apps/web/src/applicant/LivePathwayStep.tsx");
  const ui=read("apps/web/src/applicant/UniquelyYouReport.tsx");
  assert.match(page,/isUniquelyYou=sectionKey==="information_forms"&&stepKey==="uniquely_you"/);
  assert.match(page,/isUniquelyYou&&<UniquelyYouReport profileUrl=\{profileUrl\}\/>/);
  assert.match(page,/!isUniquelyYou&&<article className="card pathway-content-surface">/);
  assert.match(page,/!isUniquelyYou&&!\(step\.stepKey==="application_fee"/);
  assert.match(ui,/My Account/);
  assert.match(ui,/Actions → Download Report → Full Report/);
  assert.match(ui,/Open Uniquely You/);
  assert.equal((ui.match(/href=\{profileUrl\}/g)||[]).length,1);
  assert.match(ui,/type="file" accept="\.pdf,application\/pdf"/);
  assert.match(ui,/Complete and upload your profile/);
  assert.match(ui,/Full report uploaded/);
});

test("profiler upload reuses the private applicant storage prefix and overwrites one deterministic PDF",()=>{
  const lib=read("apps/web/src/lib/liveApplicant.ts");
  const ui=read("apps/web/src/applicant/UniquelyYouReport.tsx");
  const storage=read("supabase/migrations/0005_private_storage.sql");
  const staff=read("supabase/migrations/0076_staff_applicant_submitted_materials.sql");
  assert.match(lib,/ApplicantUploadKind = .*"uniquely_you"/);
  assert.match(lib,/prefix === "uniquely_you"/);
  assert.match(lib,/kind === "uniquely_you" \? "uniquely_you__full-report\.pdf"/);
  assert.match(lib,/\.upload\(\x60\$\{root\}\/\$\{name\}\x60, file, \{ upsert: true/);
  assert.match(ui,/getLiveApplicantContext/);
  assert.match(ui,/uploadLiveDocument\(context,"uniquely_you",file\)/);
  assert.match(ui,/deleteLiveDocument\(context,report\.name\)/);
  assert.match(ui,/file\.size>MAX_BYTES/);
  assert.match(storage,/credentialing-uploads', false/);
  assert.match(storage,/applicant_upload_own_files/);
  assert.match(storage,/staff_read_scoped_uploads/);
  assert.match(staff,/'kind',split_part/);
});

test("staff can find and review the report without counting it among standard documents",()=>{
  const list=read("apps/web/src/staff/ApplicantMaterialsStep.tsx");
  const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  assert.match(list,/key:"uniquely_you",label:"Uniquely You full report"/);
  assert.match(list,/const required=KINDS\.slice\(0,3\)/);
  assert.match(timeline,/materials\?\.documents\.some\(doc=>doc\.kind==="uniquely_you"\)/);
  assert.match(timeline,/View report in Documents/);
  assert.match(timeline,/externalTask\("uniquely-you","Review the uploaded full report before marking this requirement verified\."/);
  const css=read("apps/web/src/styles.css");
  assert.match(css,/\.profiler-upload-controls/);
  assert.match(css,/\.profiler-received strong/);
});
