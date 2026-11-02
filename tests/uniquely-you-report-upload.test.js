import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {validDiscRank,validateUniquelyYou} from "../packages/shared/uniquely-you.js";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Uniquely You shows a single external link, private PDF upload, and four relevant questions",()=>{
  const page=read("apps/web/src/applicant/LivePathwayStep.tsx");
  const ui=read("apps/web/src/applicant/UniquelyYouReport.tsx");
  assert.match(page,/isUniquelyYou=sectionKey==="information_forms"&&stepKey==="uniquely_you"/);
  assert.match(page,/isUniquelyYou&&<UniquelyYouReport profileUrl=\{profileUrl\}\/>/);
  assert.match(page,/!isUniquelyYou&&<article className="card pathway-content-surface">/);
  assert.match(page,/!isUniquelyYou&&!\(step\.stepKey==="application_fee"/);
  assert.match(ui,/Actions → Download Report → Full Report/);
  assert.match(ui,/Open Uniquely You/);
  assert.equal((ui.match(/href=\{profileUrl\}/g)||[]).length,1);
  assert.match(ui,/Upload full report PDF/);
  assert.match(ui,/Complete the profiler/);
  assert.match(ui,/DISC order — “This is expected of me”/);
  assert.match(ui,/DISC order — “This is me”/);
  assert.match(ui,/Your top four spiritual gifts/);
  assert.match(ui,/What did you learn about yourself/);
  assert.match(ui,/Submit reflection/);
  assert.match(ui,/report&&<section className="profiler-part profiler-reflection"/);
  assert.doesNotMatch(ui,/Open assessment|Open the Uniquely You Profiler/);
});

test("DISC responses must rank D, I, S and C once each",()=>{
  for(const value of ["D, I, S, C","I S C D","DISC","d-i-s-c"])assert.equal(validDiscRank(value),true,value);
  for(const value of ["","D, I, S","D, I, I, C","D, I, S, A"])assert.equal(validDiscRank(value),false,value);
  assert.deepEqual(validateUniquelyYou({
    discExpected:"S, I, C, D",discSelf:"D, I, S, C",
    primaryGifts:"Teaching, faith, administration, mercy",
    learned:"I learned how my gifts shape my service."
  }),{discExpected:false,discSelf:false,primaryGifts:false,learned:false});
});

test("report and autosaved answers use scoped private backend access with server-side checks",()=>{
  const ui=read("apps/web/src/applicant/UniquelyYouReport.tsx");
  const lib=read("apps/web/src/lib/liveApplicant.ts");
  const api=read("apps/web/src/lib/uniquelyYou.ts");
  const sql=read("supabase/migrations/0080_uniquely_you_reflections.sql");
  const storage=read("supabase/migrations/0005_private_storage.sql");
  assert.match(lib,/ApplicantUploadKind = .*"uniquely_you"/);
  assert.match(lib,/prefix === "uniquely_you"/);
  assert.match(lib,/kind === "uniquely_you" \? "uniquely_you__full-report\.pdf"/);
  assert.match(lib,/upsert: true/);
  assert.match(ui,/type="file" accept="\.pdf,application\/pdf"/);
  assert.match(ui,/file\.size>MAX_BYTES/);
  assert.match(ui,/saveQueue\.current=saveQueue\.current\.catch/);
  assert.match(ui,/getApplicantUniquelyYou\(\)/);
  assert.match(ui,/submitApplicantUniquelyYou\(answers\)/);
  assert.match(ui,/await saveQueue\.current\.catch/);
  assert.match(api,/current_applicant_uniquely_you/);
  assert.match(api,/save_applicant_uniquely_you_draft/);
  assert.match(api,/submit_applicant_uniquely_you/);
  assert.match(storage,/credentialing-uploads', false/);
  assert.match(sql,/app_private\.current_applicant_pathway_application\(\)/);
  assert.match(sql,/app_private\.current_staff_can_view_application\(p_application_id\)/);
  assert.match(sql,/alter table app_private\.uniquely_you_reflections enable row level security/);
  assert.match(sql,/revoke all on app_private\.uniquely_you_reflections from public,anon,authenticated/);
  assert.match(sql,/o\.bucket_id='credentialing-uploads'/);
  assert.match(sql,/uniquely_you__full-report\.pdf/);
  assert.match(sql,/where r\.application_id=p_application_id and r\.status='submitted'/);
  assert.doesNotMatch(sql,/grant (all|select) on app_private\.uniquely_you_reflections to authenticated/);
});

test("staff sees the private PDF and submitted reflections, but does not automatically verify",()=>{
  const list=read("apps/web/src/staff/ApplicantMaterialsStep.tsx");
  const timeline=read("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  const staff=read("apps/web/src/staff/ApplicantUniquelyYouReview.tsx");
  assert.match(list,/key:"uniquely_you",label:"Uniquely You full report"/);
  assert.match(list,/const required=kinds\?KINDS\.filter/);
  assert.match(timeline,/ApplicantUniquelyYouReview applicationId=\{row\.applicationId\}/);
  assert.match(timeline,/View report in Documents/);
  assert.match(timeline,/externalTask\("uniquely-you","Review the uploaded full report and submitted reflection before verifying\."/);
  assert.match(staff,/getStaffUniquelyYou\(applicationId\)/);
  assert.match(staff,/record\.status!=="submitted"/);
  assert.match(staff,/StaffResponseView/);
  assert.match(read("apps/web/src/styles.css"),/\.profiler-submit-row/);
});
