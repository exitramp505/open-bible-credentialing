
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {JOTFORM_FORMS,extractSubmission,matchApplicant,selectEligibleSubmissions,regionClass} from "../packages/shared/command-center-jotform.js";
import {parseActiveRoster,PIPELINE_COLUMNS,importRequirementStatus} from "../packages/shared/command-center-pipeline.js";
import {dashboardSummary,filterApplicants,closedRequirement,progressGroups,isInitialReview,suggestedNextAction,reviewExplanation,initialActionDraft,nextActionPatch,contactPatch,mergeSavedSection,latestApplicantProgress,cardNextAction,validProgressDate,pipelineGroups,pipelineCellSymbol,referenceProgress,requirementPresentation,progressDescription,applicantStartedDate,sortApplicants,validApplicantSort,DEFAULT_APPLICANT_SORT,pendingSubmissionReviews} from "../apps/web/src/command-center/commandCenterModel.js";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const person={id:"1",full_name:"Test Person",email:"test@example.invalid",status:"active"};
const form=JOTFORM_FORMS[0];
function submission(f,name,region,email="",id="123"){
  return {id,form_id:f.id,status:"ACTIVE",created_at:"2026-12-02 10:00:00",answers:{a:{text:f.region,answer:region},b:{text:f.name,answer:name},c:{text:f.email||"Your Email",answer:email},d:{text:"Sensitive",answer:"do not copy"}}};
}
test("only verified numbered forms are allowed",()=>{
  assert.equal(JOTFORM_FORMS.length,13);assert.equal(new Set(JOTFORM_FORMS.map(f=>f.id)).size,13);
  assert.ok(JOTFORM_FORMS.every(f=>/^\d+\.(?:\d+)? /.test(f.title)));
  assert.ok(!JOTFORM_FORMS.some(f=>f.id==="90226361537152"));
});
test("East region required, minimal metadata only",()=>{
  const s=submission(form,{first:"Test",last:"Person"},"East","test@example.invalid");
  const row=extractSubmission(form,s);assert.equal(row.metadata.applicant_name,"Test Person");assert.ok(!JSON.stringify(row).includes("do not copy"));
  assert.deepEqual(extractSubmission(form,submission(form,"Test Person","Central")),{region:"other"});
  assert.deepEqual(extractSubmission(form,submission(form,"Test Person","")),{region:"unclassified"});
  assert.equal(regionClass("Southeast"),"other");
});
test("existing applicant identity and active status are mandatory",()=>{
  const m={applicant_name:"Test Person",applicant_email:"test@example.invalid"};
  assert.deepEqual(matchApplicant(m,[person]),{applicant_id:"1",match_status:"matched"});
  assert.equal(matchApplicant(m,[]),null);
  for(const status of ["on_hold","completed","archived"])assert.equal(matchApplicant(m,[{...person,status}]),null);
  assert.equal(matchApplicant(m,[person,{...person,id:"2"}]),null);
  assert.equal(matchApplicant({...m,applicant_email:"other@example.invalid"},[person]),null);
  assert.equal(matchApplicant({...m,applicant_name:"Another"},[person]),null);
});
test("reference sender email is not applicant email; exact unique name gets candidate only",()=>{
  const f=JOTFORM_FORMS.find(f=>f.kind==="reference_pastor");
  const row=extractSubmission(f,submission(f,"Test Person","Open Bible East","referee@example.invalid"));
  assert.equal(row.metadata.applicant_email,"");
  assert.deepEqual(matchApplicant(row.metadata,[person]),{applicant_id:"1",match_status:"needs_review"});
  assert.equal(matchApplicant(row.metadata,[]),null);
});
test("scan discards unknown East applicants and all other regions before persistence",()=>{
  const list=[submission(form,"Test Person","East","test@example.invalid","1"),submission(form,"Unknown","East","unknown@example.invalid","2"),submission(form,"Test Person","Southeast","test@example.invalid","3"),submission(form,"Test Person","","test@example.invalid","4"),submission(form,"Test Person","East","other@example.invalid","5"),submission(form,"Test Person","East","not an email","6")];
  const result=selectEligibleSubmissions(form,list,[person]);assert.equal(result.records.length,1);assert.equal(result.records[0].external_record_id,"1");assert.equal(result.unclassified,1);assert.equal(result.records[0].match_status,"matched");
});
test("only Active rows in live pipeline are used; fail on duplicates and empty snapshot",()=>{
  const headers=["Name","Status","License Type","Email","Phone number",...PIPELINE_COLUMNS.map(c=>c[0])];
  const row=["Test Person","Active","Level 1","test@example.invalid","555-0100",...PIPELINE_COLUMNS.map(c=>c[1]==="application_fee"?"TRUE":c[1]==="doctrine"?"92":c[1]==="references"?"2 returned":"")];
  const paused=[...row];paused[0]="Paused";paused[1]="Paused";paused[3]="paused@example.invalid";
  const result=parseActiveRoster([headers,row,paused]);assert.equal(result.length,1);
  assert.equal(result[0].requirements.find(x=>x.requirement_key==="application_fee").status,"verified");
  assert.equal(result[0].requirements.find(x=>x.requirement_key==="doctrine").status,"missing");
  assert.match(result[0].requirements.find(x=>x.requirement_key==="references").evidence_note,/2 returned/);
  assert.throws(()=>parseActiveRoster([headers,row,row]),/Duplicate/);
  assert.throws(()=>parseActiveRoster([headers,paused]),/Expected/);
  assert.throws(()=>parseActiveRoster([headers.slice(0,-1),row]),/column/);
  assert.equal(importRequirementStatus("approval","2/31/2026"),"missing");
});
test("attention queue excludes inactive applicants and puts overdue actions first",()=>{
  const rows=[{id:"a",full_name:"Alpha",status:"active",waiting_on:"applicant",stage:"entry",next_action:"Follow up",follow_up_on:"2026-12-01"},{id:"b",full_name:"Beta",status:"active",waiting_on:"staff",stage:"requirements",next_action:"Call applicant"},{id:"c",full_name:"Gamma",status:"on_hold",waiting_on:"staff",stage:"entry",follow_up_on:"2026-01-01"},{id:"d",full_name:"Delta",status:"archived",waiting_on:"staff",stage:"entry"}];
  const s=dashboardSummary(rows,"2026-12-02");assert.deepEqual(s.attention.map(a=>a.id),["a","b"]);assert.deepEqual(filterApplicants(rows,{query:"beta"}).map(a=>a.id),["b"]);assert.equal(filterApplicants(rows,{query:"delta"}).length,0);assert.ok(closedRequirement("verified"));assert.ok(!closedRequirement("received"));
});

test("only post-launch East Getting Acquainted inquiries may become new candidates",()=>{
  const current=submission(form,"New Applicant","East","new@example.invalid","11");
  const old={...current,id:"12",created_at:"2026-11-30 12:00:00"};
  const other=submission(form,"Other Region","Central","central@example.invalid","13");
  const later=selectEligibleSubmissions(form,[current,old,other],[person],"2026-12-02");
  assert.equal(later.records.length,1);assert.equal(later.records[0].match_status,"new_intake");assert.equal(later.records[0].applicant_id,null);
  assert.equal(selectEligibleSubmissions(form,[current],[],null).records.length,0);
  assert.equal(selectEligibleSubmissions(form,[current],[{id:"2",full_name:"New Applicant",email:"new@example.invalid",status:"archived"}],"2026-12-02").records.length,0);
  const application=JOTFORM_FORMS.find(f=>f.kind==="application");
  assert.equal(selectEligibleSubmissions(application,[submission(application,"New Applicant","East","new@example.invalid")],[],"2026-12-02").records.length,0);
});
test("one-time seed, independent Jotform intake, no dashboard metric tiles; legacy preserved",()=>{
  const app=read("apps/web/src/App.tsx"),settings=read("apps/web/src/staff/StaffSettings.tsx"),cc=read("apps/web/src/command-center/CommandCenter.tsx"),api=read("apps/web/src/command-center/commandCenterApi.ts"),sql=read("docs/command-center-schema-draft.sql"),scan=read("netlify/functions/cc-jotform-sync.js"),server=read("netlify/lib/cc-server.js");
  assert.match(app,/path="\/staff" element={<CommandCenterDashboard/);
  assert.match(settings,/section==="pathway-applicants"&&<LiveStaffHome embedded/);
  assert.doesNotMatch(cc,/cc-metrics|Active applicants|Sync active pipeline/);
  assert.doesNotMatch(api,/function addApplicant|roster_active|syncActivePipeline/);
  assert.doesNotMatch(scan,/syncPipeline|seedPipeline/);
  assert.doesNotMatch(server,/CC_GOOGLE|sheets.googleapis.com|roster_active/);
  assert.match(sql,/Initial pipeline was already imported/);
  assert.match(sql,/grant execute on function public\.cc_seed_pipeline\(jsonb,date\) to service_role/);
  assert.match(sql,/grant execute on function public\.cc_enroll_intake\(uuid,uuid\) to service_role/);
  assert.doesNotMatch(sql,/cc_sync_pipeline|roster_active|as \$\n|\n\$;/);
  assert.match(sql,/where cc_requirements.status='missing' and cc_requirements.source <> 'Staff'/);
  assert.doesNotMatch(sql,/length\(trim\(evidence_note\)\) > 0/);
});

test("progress bars reflect actual requirement status and never fabricate completed segments",()=>{
 const req=[{requirement_key:"application",label:"Application",status:"verified"},{requirement_key:"uploads",label:"Uploads",status:"received"},{requirement_key:"education",label:"Education",status:"waived"}];
 const items=progressGroups(req).flatMap(g=>g.items);
 assert.equal(items.length,16);
 assert.equal(items.find(i=>i.key==="application").status,"verified");
 assert.equal(items.find(i=>i.key==="uploads").status,"received");
 assert.equal(items.find(i=>i.key==="education").status,"waived");
 assert.equal(items.find(i=>i.key==="references").status,"unknown");
 assert.equal(suggestedNextAction(req),"Review uploads");
 assert.equal(isInitialReview({next_action:"Review imported pipeline record"}),true);
 assert.equal(isInitialReview({next_action:"Call applicant"}),false);
});
test("review explanation distinguishes identity comparison from new intake",()=>{
 const base={match_status:"needs_review",metadata:{applicant_name:"Test Person",applicant_email:""},cc_applicants:{full_name:"Test Person",email:"test@example.invalid"}};
 assert.match(reviewExplanation(base),/names match.*no applicant email/);
 assert.match(reviewExplanation({...base,metadata:{applicant_name:"Test P",applicant_email:"test@example.invalid"}}),/email matches.*name differs/);
 assert.match(reviewExplanation({...base,match_status:"new_intake"}),/begin the credentialing process/);
});
test("applicant progress is sourced from requirements and reviews have focused actions",()=>{
 const cc=read("apps/web/src/command-center/CommandCenter.tsx"),api=read("apps/web/src/command-center/commandCenterApi.ts");
 assert.match(api,/cc_requirements\(id,applicant_id,requirement_key,label,status/);
 assert.match(api,/cc_applicants!inner\(id,status,full_name,email\)/);
 assert.match(cc,/function ProgressTrack/);
 assert.match(cc,/reviewUrl\(s\.id\)/);
 assert.match(cc,/Confirm — same applicant/);
 assert.match(cc,/UploadedDocuments sources=\{data.sources\}/);
 assert.match(cc,/cc-req-/);
});

test("initial migration placeholder is not a required staff action",()=>{
 const a={id:"a",next_action:"Review imported pipeline record",full_name:"Test Person",waiting_on:"staff",assigned_to:null,follow_up_on:null,stage:"requirements",updated_at:"old"};
 const r=[{requirement_key:"uploads",label:"Uploads",status:"missing"}];
 const draft={...a,next_action:initialActionDraft(a,r)};
 assert.equal(draft.next_action,"");
 assert.equal(a.next_action,"Review imported pipeline record");
 assert.equal(nextActionPatch(draft),null);
 assert.equal(nextActionPatch({...draft,next_action:" "}),null);
 assert.equal(nextActionPatch(a),null);
 assert.equal(initialActionDraft({...a,next_action:"Call applicant"},r),"Call applicant");
});
test("contact save is independent of initial action and separate saves preserve unsaved draft fields",()=>{
 const draft={full_name:" Test Person ",next_action:"Check uploads",email:"test@example.invalid",updated_at:"old",waiting_on:"applicant",status:"active",notes:"my unsaved note"};
 const patch=contactPatch({...draft,next_action:""});
 assert.equal(patch.full_name,"Test Person");
 assert.ok(!("next_action" in patch));
 assert.ok(!("notes" in nextActionPatch(draft)));
 const merged=mergeSavedSection(draft,{...draft,updated_at:"new",next_action:"Review imported pipeline record",full_name:"Test Person"},"contact");
 assert.equal(merged.updated_at,"new");
 assert.equal(merged.next_action,"Check uploads");
 assert.equal(merged.full_name,"Test Person");
 const action=mergeSavedSection(draft,{...draft,updated_at:"new",notes:"old note"},"action");
 assert.equal(action.notes,"my unsaved note");
 assert.equal(action.updated_at,"new");
});
test("profile buttons submit independent forms and display errors next to save controls",()=>{
 const source=read("apps/web/src/command-center/CommandCenter.tsx");
 assert.match(source,/initialActionDraft\(r\.applicant,r\.requirements\)/);
 assert.match(source,/void saveSection\("action"\)/);
 assert.match(source,/void saveSection\("contact"\)/);
 assert.match(source,/saveFeedback\?\.section==="action"/);
 assert.match(source,/saveFeedback\?\.section==="contact"/);
 assert.match(source,/type="submit" className="btn btn-primary" disabled=\{busy\}/);
});

test("cards omit migration placeholders and only show explicitly saved next actions",()=>{
 assert.equal(cardNextAction({next_action:"Review imported pipeline record",waiting_on:"staff"}),null);
 assert.equal(cardNextAction({next_action:"",waiting_on:"staff"}),null);
 assert.deepEqual(cardNextAction({next_action:"Request photo",waiting_on:"applicant",follow_up_on:"2026-12-05"}),{text:"Request photo",owner:"Waiting on applicant",followUp:"2026-12-05"});
 assert.equal(cardNextAction({next_action:"Call applicant",waiting_on:"staff"}).owner,"Staff action needed");
});
test("last recorded progress uses real applicant submission and dated completion, not import or staff activity",()=>{
 const applicant={updated_at:"2026-12-02T18:00:00Z",cc_requirements:[
  {requirement_key:"getting_acquainted",status:"verified",evidence_note:"Original pipeline value: 10/19/2026",updated_at:"2026-12-02"},
  {requirement_key:"application",status:"verified",evidence_note:"Original pipeline value: 11/1/2026"},
  {requirement_key:"approval",status:"verified",evidence_note:"Original pipeline value: 12/2/2026"},
  {requirement_key:"uploads",status:"missing",evidence_note:"Original pipeline value: 12/1/2026"}
 ],cc_source_records:[
  {match_status:"matched",metadata:{kind:"doctrine",source_date:"2026-11-07 19:28:26"},last_seen_at:"2026-12-02"},
  {match_status:"needs_review",metadata:{kind:"uploads",source_date:"2026-11-30 10:00:00"}},
  {match_status:"matched",metadata:{kind:"reference_pastor",source_date:"2026-11-29 10:00:00"}},
  {match_status:"matched",metadata:{kind:"application",source_date:"2027-01-01 00:00:00"}}
 ]};
 assert.deepEqual(latestApplicantProgress(applicant,"2026-12-02"),{date:"2026-11-07",label:"Doctrine assessment submitted"});
 assert.equal(latestApplicantProgress({updated_at:"2026-12-02",cc_requirements:[{requirement_key:"uploads",status:"verified",evidence_note:"Original pipeline value: Completed",updated_at:"2026-12-02"}]},"2026-12-02"),null);
 assert.equal(validProgressDate("2/31/2026","2026-12-02"),null);
 assert.equal(validProgressDate("2026-02-29","2026-12-02"),null);
 assert.equal(validProgressDate("2024-02-29","2026-12-02"),"2024-02-29");
});
test("applicant card fetches submission dates and displays progress only when known",()=>{
 const cc=read("apps/web/src/command-center/CommandCenter.tsx"),api=read("apps/web/src/command-center/commandCenterApi.ts");
 assert.match(api,/cc_source_records\(id,external_record_id,match_status,source_created_at,metadata\)/);
 assert.match(cc,/latestApplicantProgress\(a\)/);
 assert.match(cc,/progress&&<span className="cc-last-progress"/);
 assert.match(cc,/action&&<footer className="cc-card-action"/);
 assert.doesNotMatch(cc,/Check imported requirements and set next action/);
});

test("matrix shares card requirement order and maps each actual status without guessing",()=>{
 const req=[{requirement_key:"application",label:"Application",status:"verified"},{requirement_key:"uploads",label:"Uploads",status:"received"},{requirement_key:"education",label:"Education",status:"waived"}];
 const groups=pipelineGroups(req),items=groups.flatMap(g=>g.items);
 assert.deepEqual(groups.map(g=>g.items.length),[2,9,3,2]);
 assert.deepEqual(items.map(i=>i.key),progressGroups(req).flatMap(g=>g.items.map(i=>i.key)));
 assert.equal(items.find(i=>i.key==="application").status,"verified");
 assert.equal(items.find(i=>i.key==="references").status,"unknown");
 assert.equal(pipelineCellSymbol("verified"),"✓");
 assert.equal(pipelineCellSymbol("received"),"•");
 assert.equal(pipelineCellSymbol("missing"),"–");
 assert.equal(pipelineCellSymbol("waived"),"N/A");
 assert.equal(pipelineCellSymbol("not_applicable"),"N/A");
 assert.equal(pipelineCellSymbol("unknown"),"?");
});
test("dashboard and applicants both expose the persistent pipeline display",()=>{
 const source=read("apps/web/src/command-center/CommandCenter.tsx");
 assert.match(source,/usePipelineView\("cc-dashboard-view"\)/);
 assert.match(source,/usePipelineView\("cc-applicants-view"\)/);
 assert.match(source,/defaultLabel="Work queue"/);
 assert.match(source,/defaultLabel="Cards"/);
 assert.match(source,/pipeline\?<DashboardPipeline rows=\{rows\}/);
 assert.match(source,/pipeline\?<PipelineMatrix rows=\{visible\}/);
 assert.match(source,/scope="row" className="cc-matrix-person"/);
 assert.match(source,/pipelineGroups\(a\.cc_requirements,a\.cc_source_records\)/);
 assert.match(source,/aria-pressed=\{pipeline\}/);
 const css=read("apps/web/src/command-center/command-center.css");
 assert.match(css,/\.cc-matrix thead\{position:sticky;top:0/);
 assert.match(css,/\.cc-matrix-person\{position:sticky;left:0/);
});

import {extractUploadDocuments,safeDocumentUrl,documentInventory,matchUploadApplicant,UPLOAD_FORM_ID} from "../packages/shared/command-center-documents.js";
test("uploads link only validated Jotform files under the correct submission",()=>{
 const id="123",url="https://www.jotform.com/uploads/OpenBibleChurches/"+UPLOAD_FORM_ID+"/"+id+"/resume.pdf";
 const answers={a:{name:"fileUpload32",text:"Ministerial Experience Resume",type:"control_fileupload",answer:[url,url,"https://example.invalid/a","https://www.jotform.com/uploads/OpenBibleChurches/"+UPLOAD_FORM_ID+"/999/other.pdf"]}};
 const docs=extractUploadDocuments(answers,id);
 assert.deepEqual(docs,[{category:"resume",url,filename:"resume.pdf"}]);
 assert.equal(safeDocumentUrl(url+"?apiKey=secret",id),null);
 assert.equal(safeDocumentUrl(url.replace("resume.pdf","%2fetc"),id),null);
 const inventory=documentInventory([{match_status:"matched",external_form_id:UPLOAD_FORM_ID,external_record_id:id,metadata:{documents:docs,source_date:"2026-12-02"}}]);
 assert.equal(inventory.groups.find(x=>x.key==="resume").files.length,1);
 assert.equal(inventory.groups.find(x=>x.key==="photos").files.length,0);
});
test("upload form has no email, so match only unique exact or unambiguous shortened name",()=>{
 const a={id:"1",full_name:"Jane Marie Example",status:"active"};
 assert.deepEqual(matchUploadApplicant({applicant_name:"Jane Example"},[a]),{applicant_id:"1",match_status:"matched"});
 assert.equal(matchUploadApplicant({applicant_name:"Jane Other Example"},[a]),null);
 assert.equal(matchUploadApplicant({applicant_name:"Jane Example"},[a,{id:"2",full_name:"Jane Other Example",status:"archived"}]),null);
 assert.equal(matchUploadApplicant({applicant_name:"Jane Example"},[{...a,status:"on_hold"}]),null);
});
test("routine migration placeholder is absent from attention and profile review",()=>{
 const r={id:"1",full_name:"Example",status:"active",waiting_on:"staff",next_action:"Review imported pipeline record"};
 assert.equal(dashboardSummary([r],"2026-12-02").attention.length,0);
 const cc=read("apps/web/src/command-center/CommandCenter.tsx");
 assert.doesNotMatch(cc,/Initial file check|Complete check & save next action|Set next steps for imported files/);
 assert.match(cc,/View file/);
});

import {nativeAnswers,answerText,sourceSection,jotformSubmissionUrl} from "../packages/shared/command-center-native-records.js";
test("native submission answers preserve fields as text and exclude secrets and static content",()=>{
 const values=nativeAnswers({a:{type:"control_textarea",text:"Essay",answer:"<script>alert(1)</script>",order:"2"},b:{type:"control_fullname",text:"Name",answer:{first:"Test",last:"Person"},order:"1"},c:{type:"control_textbox",text:"Social Security Number",answer:"private"},d:{type:"control_text",text:"Heading",answer:"ignored"},e:{type:"control_fileupload",text:"File",answer:["url"]}});
 assert.equal(values.length,2);assert.equal(values[0].question,"Name");assert.equal(answerText(values[0].answer),"Test Person");assert.equal(values[1].answer,"<script>alert(1)</script>");
 assert.equal(sourceSection("reference_pastor"),"references");
});
test("profile displays native answers and files only in expandable requirement sections",()=>{
 const cc=read("apps/web/src/command-center/CommandCenter.tsx");
 assert.match(cc,/function NativeSubmissionView/);assert.match(cc,/className="cc-file-section cc-requirement-row"/);
 assert.match(cc,/function openRequirement/);assert.match(cc,/wide title=\{activeItem/);
 assert.match(cc,/File transfer pending/);assert.doesNotMatch(cc,/href=\{file.url\}/);
});

test("native records load only when a requirement is opened; scheduled sync is server-side",()=>{
 const cc=read("apps/web/src/command-center/CommandCenter.tsx");
 assert.match(cc,/function RequirementRow/);
 assert.match(cc,/\(activeItem\|\|activeSource\)&&!editor&&<ProfileDialog/);
 assert.match(cc,/expanded=\{activeSources.length===1\}/);
 const config=read("netlify.toml"),job=read("netlify/functions/jobs-cc-jotform-sync.js");
 assert.match(config,/\[functions\."jobs-cc-jotform-sync"\]/);
 assert.match(job,/const db=database\(\)/);
 assert.match(job,/scanJotform\(db,form\)/);
 assert.match(job,/process.env.JOTFORM_API_KEY/);
});

import {driveFolderName,uniqueDriveFolder,matchDriveDocuments,eligibleDriveSource,DRIVE_FOLDER_MIME} from "../packages/shared/command-center-drive.js";
test("Drive bridge requires an active matched East upload source and excludes test",()=>{
 const source={source_system:"jotform",external_form_id:UPLOAD_FORM_ID,external_record_id:"123",applicant_id:"a",match_status:"matched",metadata:{region:"East"},cc_applicants:{status:"active"}};
 assert.equal(driveFolderName(source),"123East");
 assert.equal(eligibleDriveSource({...source,external_record_id:"6720474255122150301"}),false);
 assert.equal(eligibleDriveSource({...source,cc_applicants:{status:"archived"}}),false);
 assert.equal(eligibleDriveSource({...source,metadata:{region:"West"}}),false);
 assert.equal(eligibleDriveSource({...source,match_status:"needs_review"}),false);
 const f={id:"folder-id",name:"123East",mimeType:DRIVE_FOLDER_MIME};
 assert.equal(uniqueDriveFolder(source,[f]).id,f.id);
 assert.equal(uniqueDriveFolder(source,[f,{...f,id:"duplicate"}]),null);
 assert.equal(uniqueDriveFolder(source,[{...f,name:"123West"}]),null);
});
test("Drive bridge matches only unique original uploaded filenames, not generated summaries",()=>{
 const source={source_system:"jotform",external_form_id:UPLOAD_FORM_ID,external_record_id:"123",applicant_id:"a",match_status:"matched",metadata:{region:"East",documents:[{category:"resume",url:"https://www.jotform.com/uploads/OpenBibleChurches/"+UPLOAD_FORM_ID+"/123/resume.pdf"}]},cc_applicants:{status:"active"},cc_native_documents:[]};
 const folder={name:"123East",id:"folder-id",mimeType:DRIVE_FOLDER_MIME};
 const file={id:"file-id",name:"resume.pdf",mimeType:"application/pdf",size:"1024",capabilities:{canDownload:true},md5Checksum:"abc"};
 const summary={...file,id:"summary-id",name:"Applicant-East.pdf"};
 assert.deepEqual(matchDriveDocuments(source,folder,[file,summary]).map(x=>[x.category,x.filename,x.driveId]),[["resume","resume.pdf","file-id"]]);
 assert.equal(matchDriveDocuments(source,folder,[file,{...file,id:"dup"}]).length,0);
 assert.equal(matchDriveDocuments(source,folder,[{...file,size:"999999999"}]).length,0);
 assert.equal(matchDriveDocuments(source,folder,[{...file,capabilities:{canDownload:false}}]).length,0);
 assert.equal(matchDriveDocuments({...source,cc_native_documents:[{category:"resume",filename:"resume.pdf"}]},folder,[file]).length,0);
});
test("Drive job uses private storage and writes document records only after byte upload",()=>{
 const server=read("netlify/lib/cc-drive.js"),job=read("netlify/functions/jobs-cc-drive-sync.js"),config=read("netlify.toml");
 assert.match(server,/drive\.readonly/);
 assert.match(server,/bucket\.public!==false/);
 assert.match(server,/downloadDriveFile\(token,file\)/);
 assert.ok(server.indexOf(".upload(storagePath,bytes")<server.indexOf('.from("cc_native_documents").upsert'));
 assert.match(job,/CC_DRIVE_SERVICE_ACCOUNT_JSON/);
 assert.match(config,/\[functions\."jobs-cc-drive-sync"\]/);
});

test("profile puts contact and task editors in accessible dialogs and only displays actual saved tasks",()=>{
 const cc=read("apps/web/src/command-center/CommandCenter.tsx");
 assert.match(cc,/function ProfileDialog/);
 assert.match(cc,/dialog\.showModal\(\)/);
 assert.match(cc,/aria-label="Edit contact information, credentials and notes"/);
 assert.match(cc,/task\?"Edit task":"\+ Add task"/);
 assert.match(cc,/task&&<div className="cc-profile-task"/);
 assert.match(cc,/next_action:"",assigned_to:null,follow_up_on:null/);
 assert.doesNotMatch(cc,/<summary>Next action<\/summary>|<summary>Contact, credentials and notes<\/summary>/);
 const row={id:"a",full_name:"A",status:"active",waiting_on:"staff",next_action:""};
 assert.equal(dashboardSummary([row],"2026-12-02").attention.length,0);
 assert.ok(!("stage" in nextActionPatch({...row,next_action:"Call"})));
 assert.equal(contactPatch({...row,stage:"interview"}).stage,"interview");
});

test("partial reference receipts display blue without changing verified decisions or guessing a target",()=>{
 const row={requirement_key:"references",label:"References",status:"missing"};
 const sources=[
 {match_status:"matched",external_record_id:"r1",metadata:{kind:"reference_pastor"}},
 {match_status:"matched",external_record_id:"r2",metadata:{kind:"reference_individual_1"}},
 {match_status:"matched",external_record_id:"r2",metadata:{kind:"reference_individual_1"}},
 {match_status:"matched",external_record_id:"request",metadata:{kind:"reference_request"}},
 {match_status:"needs_review",external_record_id:"r3",metadata:{kind:"reference_individual_2"}}
 ];
 assert.deepEqual(referenceProgress(sources),{requested:true,received:2});
 assert.deepEqual(requirementPresentation(row,sources),{status:"in_progress",detail:"2 reference responses received"});
 assert.equal(requirementPresentation({...row,status:"verified"},sources).status,"verified");
 assert.equal(requirementPresentation({...row,status:"received"},sources).status,"received");
 assert.equal(requirementPresentation(row,[]).status,"missing");
 assert.equal(requirementPresentation(row,[sources[3]]).status,"in_progress");
 assert.equal(pipelineGroups([row],sources).flatMap(g=>g.items).find(i=>i.key==="references").status,"in_progress");
 assert.equal(pipelineCellSymbol("in_progress"),"◐");
 assert.equal(progressDescription(requirementPresentation(row,sources)),"In progress · 2 reference responses received");
});
test("partial document inventories are recognized without inferring eligibility",()=>{
 const row={requirement_key:"uploads",status:"received",source:"Jotform"};
 const source={match_status:"matched",metadata:{kind:"uploads",documents:[{category:"photos",url:"https://www.jotform.com/uploads/example"}]}};
 assert.equal(requirementPresentation(row,[source]).status,"in_progress");
 assert.equal(requirementPresentation({...row,status:"verified"},[source]).status,"verified");
 assert.equal(requirementPresentation({...row,source:"Staff"},[source]).status,"received");
 assert.equal(requirementPresentation({...row,status:"missing"},[{...source,match_status:"needs_review"}]).status,"missing");
});
test("requirement dialogs are accessible, URL-addressable and shared by all progress views",()=>{
 const cc=read("apps/web/src/command-center/CommandCenter.tsx"),css=read("apps/web/src/command-center/command-center.css");
 assert.match(cc,/aria-haspopup="dialog"/);
 assert.match(cc,/next.set\("requirement",key\)/);
 assert.match(cc,/next.delete\("requirement"\)/);
 assert.match(cc,/preventScrollReset:true/);
 assert.match(cc,/onOpen=\{openRequirement\}/);
 assert.match(cc,/function closeRequirement/);
 assert.match(cc,/dialog\.showModal\(\)/);
 assert.match(cc,/previous\.focus\(\{preventScroll:true\}\)/);
 assert.doesNotMatch(cc,/function RequirementDisclosure/);
 assert.ok(css.includes(".cc-requirement-dialog-body{overflow:visible"));
 assert.ok(css.includes("html.cc-modal-open,html.cc-modal-open body{overflow:hidden"));
 assert.ok(css.includes("overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch"));
 assert.ok(cc.includes('classList.add("cc-modal-open")'));
 assert.ok(cc.includes('classList.remove("cc-modal-open")'));
 assert.match(css,/\.cc-matrix-mark\[data-state=in_progress\]/);
 assert.match(cc,/data-state="in_progress"\/> In progress/);
});

test("applicant sorting uses surname and actual intake or progress dates, never migration timestamps",()=>{
 const rows=[
 {id:"z",full_name:"Alice Zimmerman",created_at:"2026-12-02",cc_requirements:[{requirement_key:"getting_acquainted",status:"verified",evidence_note:"Original pipeline value: 3/10/2024"}],cc_source_records:[]},
 {id:"a",full_name:"Zach Adams Jr.",created_at:"2026-12-02",cc_source_records:[{match_status:"matched",metadata:{kind:"intake",source_date:"2026-02-04"}},{match_status:"matched",metadata:{kind:"doctrine",source_date:"2026-11-07"}}]},
 {id:"b",full_name:"Beth Baker",created_at:"2026-12-02",cc_source_records:[{match_status:"needs_review",metadata:{kind:"intake",source_date:"2026-01-01"}}]},
 {id:"v",full_name:"Mary van der Meer",cc_source_records:[{match_status:"matched",metadata:{kind:"intake",source_date:"2025-01-09"}}]}
 ];
 const ids=order=>sortApplicants(rows,order,"2026-12-02").map(x=>x.id);
 assert.deepEqual(ids("surname_asc"),["a","b","v","z"]);
 assert.deepEqual(ids("surname_desc"),["z","v","b","a"]);
 assert.deepEqual(ids("first_asc"),["z","b","v","a"]);
 assert.deepEqual(ids("first_desc"),["a","v","b","z"]);
 assert.deepEqual(ids("started_asc"),["z","v","a","b"]);
 assert.deepEqual(ids("started_desc"),["a","v","z","b"]);
 assert.deepEqual(ids("progress_desc"),["a","v","z","b"]);
 assert.deepEqual(ids("progress_asc"),["z","v","a","b"]);
 assert.deepEqual(rows.map(x=>x.id),["z","a","b","v"]);
 assert.equal(applicantStartedDate(rows[2],"2026-12-02"),null);
 assert.equal(validApplicantSort("invalid"),DEFAULT_APPLICANT_SORT);
 assert.equal(validApplicantSort(null),DEFAULT_APPLICANT_SORT);
 assert.equal(applicantStartedDate({cc_requirements:[{requirement_key:"getting_acquainted",status:"verified",evidence_note:"Original pipeline value: 3/10/2024"}],cc_source_records:[{match_status:"matched",metadata:{kind:"intake",source_date:"2023-02-04"}}]},"2026-12-02"),"2023-02-04");
});
test("applicant list tools hide detailed filters and remember sort in both list views",()=>{
 const cc=read("apps/web/src/command-center/CommandCenter.tsx"),css=read("apps/web/src/command-center/command-center.css");
 assert.match(cc,/function ApplicantTools/);
 assert.match(cc,/const \[panel,setPanel\]=useState<ApplicantToolPanel\|null>\(null\)/);
 assert.match(cc,/panel&&<div className="cc-tool-popover"/);
 assert.match(cc,/localStorage\.setItem\(APPLICANT_SORT_KEY,next\)/);
 assert.equal((cc.match(/const \[sort,setSort\]=useApplicantSort\(\)/g)||[]).length,2);
 assert.equal((cc.match(/<ApplicantTools query=/g)||[]).length,2);
 assert.match(css,/\.cc-tool-popover\{position:absolute/);
 assert.doesNotMatch(cc,/className="cc-filters cc-filter-bar"/);
});

test("contextual submission links only appear for real outstanding identity checks",()=>{
 const applicant={id:"a",status:"active",cc_source_records:[
  {id:"matched",match_status:"matched"},{id:"question",match_status:"needs_review"},
  {id:"ignored",match_status:"ignored"},{id:"inquiry",match_status:"new_intake"},
  {id:"",match_status:"needs_review"}
 ]};
 assert.deepEqual(pendingSubmissionReviews(applicant).map(s=>s.id),["question"]);
 assert.deepEqual(pendingSubmissionReviews({...applicant,status:"archived"}),[]);
 assert.deepEqual(pendingSubmissionReviews(applicant,[{id:"question",match_status:"matched"}]),[]);
 assert.deepEqual(pendingSubmissionReviews({id:"b",status:"active"}),[]);
 assert.deepEqual(pendingSubmissionReviews(null),[]);
});
test("submission review is contextual across cards, pipeline and profile; inquiries remain discoverable on both dashboard views",()=>{
 const cc=read("apps/web/src/command-center/CommandCenter.tsx"),api=read("apps/web/src/command-center/commandCenterApi.ts");
 assert.match(cc,/function ApplicantReviewLink/);
 assert.match(cc,/if\(!pending.length\)return null/);
 assert.equal((cc.match(/<ApplicantReviewLink applicant=/g)||[]).length,3);
 assert.doesNotMatch(cc,/>Submission review<\/Link>/);
 assert.match(cc,/reviewUrl\(pending.length===1\?pending\[0\].id:undefined,applicant.id\)/);
 assert.match(cc,/listSourceReview\(applicantScope\)/);
 assert.match(api,/\.eq\("applicant_id",applicantId\)\.eq\("cc_applicants.status","active"\)/);
 assert.match(cc,/New inquiries/);
 assert.match(cc,/Forms needing confirmation/);
 assert.match(cc,/!error&&!loading&&<DashboardSubmissionAttention/);
 assert.match(cc,/if\(!sources\?\.length\)return null/);
 assert.match(cc,/useApplicants\(params.get\("view"\)\|\|""\)/);
});

test("applicant cards and pipeline use the available workspace without changing other pages",()=>{
 const cc=read("apps/web/src/command-center/CommandCenter.tsx"),css=read("apps/web/src/command-center/command-center.css");
 assert.ok(cc.includes('!view?" cc-applicants-workspace"+(pipeline?" cc-applicants-pipeline":"")'));
 assert.ok(css.includes(".cc-page.cc-applicants-workspace{width:min(max(1280px,82%),calc(100% - 48px));max-width:1760px"));
 assert.ok(css.includes("@media(max-width:800px){.cc-page.cc-applicants-workspace{width:calc(100% - 24px);}}"));
 assert.ok(css.includes(".cc-page.cc-applicants-pipeline{padding-bottom:12px;}"));
 assert.ok(css.includes(".cc-applicants-pipeline .cc-matrix-scroll{flex:0 1 auto;min-height:0;max-height:none;}"));
 assert.ok(css.includes(".cc-matrix thead{position:sticky;top:0"));
 assert.ok(css.includes(".cc-matrix-person{position:sticky;left:0"));
});

test("new minister orientation keeps its persisted key and follows references",()=>{
 const items=progressGroups([{requirement_key:"pathwright",label:"Pathwright",status:"verified"}]).flatMap(g=>g.items);
 const i=items.findIndex(x=>x.key==="pathwright");
 assert.equal(items[i-1].key,"references");
 assert.equal(items[i+1].key,"doctrine");
 assert.equal(items[i].shortLabel,"New Minister Orientation");
 assert.equal(items[i].requirement.label,"New Minister Orientation");
 assert.equal(items[i].status,"verified");
});
test("confidential background reports are excluded from general uploads and generic MCP downloads",()=>{
 const cc=read("apps/web/src/command-center/CommandCenter.tsx");
 const api=read("apps/web/src/command-center/commandCenterApi.ts");
 const endpoint=read("netlify/functions/cc-native-document.js");
 const management=read("netlify/lib/cc-management.js");
 const mcp=read("netlify/lib/cc-mcp.js");
 assert.equal(sourceSection("background_report"),"background_check");
 assert.ok(cc.includes('activeItem?.key==="background_check"&&<UploadedDocuments'));
 assert.ok(api.includes('query.neq("category","background_report")'));
 assert.ok(endpoint.includes('(doc.category==="background_report")!==(body.backgroundReport===true)'));
 assert.ok(management.includes('if(doc.category==="background_report")throw fail(403'));
 assert.ok(mcp.includes('args.category==="background_report"&&mediaType!=="application/pdf"'));
 assert.ok(mcp.includes('bucket.public!==false'));
});

test("original Jotform links retain full submission IDs and reject untrusted destinations",()=>{
 const id="1234567890123456789",original="9876543210987654321";
 const source={source_system:"jotform",external_record_id:id,metadata:{}};
 assert.equal(jotformSubmissionUrl(source),"https://www.jotform.com/submission/"+id);
 assert.equal(jotformSubmissionUrl({...source,external_record_id:"split:receipt",metadata:{original_jotform_submission_id:original}}),"https://www.jotform.com/submission/"+original);
 for(const invalid of ["","123/456","https://example.org","123\n","abc",123,undefined]){
  assert.equal(jotformSubmissionUrl({...source,external_record_id:invalid}),null);
 }
 assert.equal(jotformSubmissionUrl({...source,metadata:{original_jotform_submission_id:"bad"}}),null);
 assert.equal(jotformSubmissionUrl({...source,source_system:"staff"}),null);
 assert.equal(jotformSubmissionUrl(null),null);
});
test("Jotform links are available in the shared form viewer and original upload submissions",()=>{
 const cc=read("apps/web/src/command-center/CommandCenter.tsx");
 assert.ok(cc.includes('href={url} target="_blank" rel="noopener noreferrer"'));
 assert.ok(cc.includes('View in Jotform'));
 assert.ok(cc.includes('jotformSubmissionUrl(source)&&<div className="cc-actions cc-native-source-actions"><JotformSubmissionLink source={source}/>'));
 assert.ok(cc.includes('const originalUploads=backgroundOnly?[]:'));
 assert.ok(cc.includes('originalUploads.map(source=>'));
 assert.ok(cc.includes('s.match_status==="matched"&&(s.external_form_id===UPLOAD_FORM_ID'));
});
