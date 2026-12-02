
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {JOTFORM_FORMS,extractSubmission,matchApplicant,regionClass} from "../packages/shared/command-center-jotform.js";
import {dashboardSummary,filterApplicants,closedRequirement} from "../apps/web/src/command-center/commandCenterModel.js";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("only current numbered forms are allowed",()=>{assert.equal(JOTFORM_FORMS.length,13);assert.equal(new Set(JOTFORM_FORMS.map(f=>f.id)).size,13);assert.ok(JOTFORM_FORMS.every(f=>/^\d+(?:\.\d+)?\./.test(f.title)||/^\d+\.\d+ /.test(f.title)));assert.ok(!JOTFORM_FORMS.some(f=>f.id==="90226361537152"));});
test("extract East intake and retain only minimal data",()=>{const f=JOTFORM_FORMS[0];const answers={a:{text:f.region,answer:"East"},b:{text:f.name,answer:{first:"Test",last:"Person"}},c:{text:f.email,answer:"test@example.invalid"},d:{text:"Sensitive",answer:"do not copy"}};const row=extractSubmission(f,{id:"123",form_id:f.id,status:"ACTIVE",created_at:"2026-12-02 10:00:00",answers});assert.equal(row.metadata.applicant_name,"Test Person");assert.equal(row.metadata.applicant_email,"test@example.invalid");assert.ok(!JSON.stringify(row).includes("do not copy"));answers.a.answer="Central";assert.deepEqual(extractSubmission(f,{id:"123",form_id:f.id,status:"ACTIVE",answers}),{region:"other"});answers.a.answer="";assert.deepEqual(extractSubmission(f,{id:"123",form_id:f.id,status:"ACTIVE",answers}),{region:"unclassified"});assert.equal(regionClass("Southeast"),"other");});
test("referee email is never treated as applicant email; names alone need review",()=>{const f=JOTFORM_FORMS.find(f=>f.kind==="reference_pastor");const row=extractSubmission(f,{id:"123",form_id:f.id,status:"ACTIVE",answers:{a:{text:f.region,answer:"Open Bible East"},b:{text:f.name,answer:"Test Person"},c:{text:"Your Email",answer:"referee@example.invalid"}}});assert.equal(row.metadata.applicant_email,"");assert.equal(matchApplicant(row.metadata,[{id:"1",full_name:"Test Person",email:"referee@example.invalid"}]).match_status,"needs_review");});
test("automatic matching requires a unique exact identity",()=>{const m={applicant_name:" Test Person ",applicant_email:"TEST@example.invalid"},a={id:"1",full_name:"Test Person",email:"test@example.invalid",status:"active"};assert.deepEqual(matchApplicant(m,[a]),{applicant_id:"1",match_status:"matched"});assert.equal(matchApplicant(m,[a,{...a,id:"2"}]).match_status,"needs_review");assert.equal(matchApplicant({...m,applicant_name:"Another"},[a]).match_status,"needs_review");});
test("attention queue excludes paused and archived applicants and sorts due first",()=>{const rows=[{id:"a",full_name:"Alpha",status:"active",waiting_on:"applicant",stage:"entry",follow_up_on:"2026-12-01"},{id:"b",full_name:"Beta",status:"active",waiting_on:"staff",stage:"requirements"},{id:"c",full_name:"Gamma",status:"on_hold",waiting_on:"staff",stage:"entry",follow_up_on:"2026-01-01"}];const s=dashboardSummary(rows,"2026-12-02");assert.equal(s.active,2);assert.equal(s.due,1);assert.deepEqual(s.attention.map(a=>a.id),["a","b"]);assert.deepEqual(filterApplicants(rows,{query:"beta"}).map(a=>a.id),["b"]);assert.ok(closedRequirement("verified"));assert.ok(!closedRequirement("received"));});
test("legacy page is preserved in Settings, new staff routes exist, no mandatory evidence",()=>{const app=read("apps/web/src/App.tsx"),settings=read("apps/web/src/staff/StaffSettings.tsx"),sql=read("docs/command-center-schema-draft.sql");assert.match(app,/path="\/staff" element={<CommandCenterDashboard/);assert.match(app,/path="\/staff\/applicants\/:applicantId"/);assert.match(app,/path="\/staff\/:id" element={<StaffApplicantPage/);assert.match(settings,/section==="pathway-applicants"&&<LiveStaffHome embedded/);assert.match(sql,/create table if not exists public\.cc_staff/);assert.doesNotMatch(sql,/length\(trim\(evidence_note\)\) > 0/);assert.match(sql,/enable row level security/);});

import {parsePipelinePaste,PIPELINE_COLUMNS,importRequirementStatus} from "../packages/shared/command-center-pipeline.js";
test("pipeline import preserves source cells and skips duplicates without guessing scores",()=>{
 const headers=["Name","Status","License Type","Email","Phone number",...PIPELINE_COLUMNS.map(c=>c[0])];
 const row=["Test Person","Active","Level 1","test@example.invalid","555-0100",...PIPELINE_COLUMNS.map(c=>c[1]==="application_fee"?"TRUE":c[1]==="doctrine"?"92":c[1]==="references"?"2 returned":"")];
 const r=parsePipelinePaste(headers.join("\t")+"\n"+row.join("\t"));
 assert.equal(r.rows.length,1);
 assert.equal(r.rows[0].requirements.find(x=>x.requirement_key==="application_fee").status,"verified");
 assert.equal(r.rows[0].requirements.find(x=>x.requirement_key==="doctrine").status,"missing");
 assert.match(r.rows[0].requirements.find(x=>x.requirement_key==="references").evidence_note,/2 returned/);
 assert.equal(parsePipelinePaste(headers.join("\t")+"\n"+row.join("\t"),[{full_name:"Test Person",email:"other@example.invalid"}]).rows.length,0);
 assert.equal(importRequirementStatus("interview_date","12/2/2026"),"received");
 assert.equal(importRequirementStatus("approval","12/2/2026"),"verified");
 assert.equal(importRequirementStatus("approval","2/31/2026"),"missing");
});
test("source receipt never overrides completed or manually marked requirements",()=>{const sql=read("docs/command-center-schema-draft.sql");assert.match(sql,/where cc_requirements.status='missing' and cc_requirements.source <> 'Staff'/);assert.match(sql,/security invoker/);assert.match(sql,/cc_import_pipeline/);});
