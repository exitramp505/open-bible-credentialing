
import { requireSupabase } from "../lib/supabase";

export type Applicant = {
  id:string; full_name:string; email:string|null; phone:string|null; district:string|null;
  credential_type:string|null; status:string; stage:string; waiting_on:string; next_action:string;
  follow_up_on:string|null; assigned_to:string|null; notes:string; created_at:string; updated_at:string;
};
export type Requirement = {id:string;applicant_id:string;requirement_key:string;label:string;status:string;source:string;evidence_note:string};
export type ProgressSource = {id:string;external_record_id:string;match_status:string;source_created_at:string|null;metadata:Record<string,unknown>};
export type ApplicantWithRequirements = Applicant & {cc_requirements:Requirement[];cc_source_records:ProgressSource[]};
export type SourceRecord = {id:string;source_system:string;external_form_id:string;external_record_id:string;match_status:string;applicant_id:string|null;source_created_at:string|null;metadata:Record<string,unknown>;cc_applicants?:{id:string;status:string;full_name:string;email:string|null}|null};
export type NativeAnswer = {id:string;question:string;answer:unknown};
export type NativeSubmission = {source_id:string;answers:NativeAnswer[];imported_at:string};
export type NativeDocument = {id:string;source_id:string;category:string;filename:string;media_type:string;imported_at:string};
export type ReconciliationCheck = {check_key:string;checked_at:string;coverage:"partial"|"complete";source:string};
export type Activity = {id:string;event_type:string;created_at:string;details:Record<string,unknown>};
export async function commandCenterAccess():Promise<"signed_out"|"denied"|"allowed"> {
  const client=requireSupabase();
  const {data:auth,error:authError}=await client.auth.getUser();
  if(authError && !auth.user) { const {data}=await client.auth.getSession(); if(!data.session)return "signed_out"; throw authError; }
  if(!auth.user)return "signed_out";
  const {data,error}=await client.from("cc_staff").select("user_id").eq("user_id",auth.user.id).maybeSingle();
  if(error)throw error;
  return data?"allowed":"denied";
}
export async function listApplicants():Promise<ApplicantWithRequirements[]> {
  const client=requireSupabase(); const {data,error}=await client.from("cc_applicants").select("*,cc_requirements(id,applicant_id,requirement_key,label,status,source,evidence_note),cc_source_records(id,external_record_id,match_status,source_created_at,metadata)").order("full_name");
  if(error)throw error; return (data||[]) as ApplicantWithRequirements[];
}
export async function loadApplicant(id:string) {
  const client=requireSupabase();
  const [a,r,s,h,c]=await Promise.all([
    client.from("cc_applicants").select("*").eq("id",id).single(),
    client.from("cc_requirements").select("*").eq("applicant_id",id).order("created_at",{ascending:true}),
    client.from("cc_source_records").select("*").eq("applicant_id",id).in("match_status",["matched","needs_review"]).order("last_seen_at",{ascending:false}),
    client.from("cc_activity").select("*").eq("applicant_id",id).order("created_at",{ascending:false}).limit(100),
    client.from("cc_reconciliation_checks").select("check_key,checked_at,coverage,source").eq("applicant_id",id)
  ]);
  for(const result of [a,r,s,h,c])if(result.error)throw result.error;
  return {applicant:a.data as Applicant,requirements:(r.data||[]) as Requirement[],sources:(s.data||[]) as SourceRecord[],activity:(h.data||[]) as Activity[],checks:(c.data||[]) as ReconciliationCheck[]};
}
export async function updateApplicant(id:string,patch:Partial<Applicant>,expectedUpdatedAt:string) {
  const {data,error}=await requireSupabase().from("cc_applicants").update(patch).eq("id",id).eq("updated_at",expectedUpdatedAt).select("id").maybeSingle(); if(error)throw error;if(!data)throw new Error("This applicant was updated by another staff member. Reopen the record before saving.");
}
export async function addRequirement(applicantId:string,label:string) {
  const {error}=await requireSupabase().from("cc_requirements").insert({applicant_id:applicantId,requirement_key:"manual:"+crypto.randomUUID(),label:label.trim()}); if(error)throw error;
}
export async function updateRequirement(id:string,status:string) {
  const {data,error}=await requireSupabase().from("cc_requirements").update({status,source:"Staff"}).eq("id",id).select("id").single(); if(error||!data)throw error||new Error("Requirement was not saved.");
}

export async function getLaunchConfig():Promise<{seeded_at:string;intake_start_date:string}|null> {
  const {data,error}=await requireSupabase().from("cc_launch_config").select("seeded_at,intake_start_date").maybeSingle();
  if(error)throw error;return data;
}
export async function listSourceReview(applicantId?:string):Promise<SourceRecord[]> {
  const client=requireSupabase();
  if(applicantId){
    const {data,error}=await client.from("cc_source_records").select("*,cc_applicants!inner(id,status,full_name,email)").eq("match_status","needs_review").eq("applicant_id",applicantId).eq("cc_applicants.status","active").order("last_seen_at",{ascending:false});
    if(error)throw error;
    return (data||[]) as SourceRecord[];
  }
  const [matches,intake]=await Promise.all([
    client.from("cc_source_records").select("*,cc_applicants!inner(id,status,full_name,email)").eq("match_status","needs_review").eq("cc_applicants.status","active").order("last_seen_at",{ascending:false}).limit(200),
    client.from("cc_source_records").select("*").eq("match_status","new_intake").order("last_seen_at",{ascending:false}).limit(200)
  ]);
  if(matches.error)throw matches.error;if(intake.error)throw intake.error;
  return [...(intake.data||[]),...(matches.data||[])] as SourceRecord[];
}
async function decideSource(id:string,match_status:"matched"|"ignored"){
  let q=requireSupabase().from("cc_source_records").update({match_status}).eq("id",id);
  q=match_status==="matched"?q.eq("match_status","needs_review"):q.in("match_status",["needs_review","new_intake"]);
  const {data,error}=await q.select("id").maybeSingle();
  if(error||!data)throw error||new Error("Source was already reviewed or is unavailable.");
}
export const confirmSource=(id:string)=>decideSource(id,"matched");
export const ignoreSource=(id:string)=>decideSource(id,"ignored");
async function staffPost(path:string,body:unknown){
  const {data,error}=await requireSupabase().auth.getSession();
  if(error||!data.session)throw new Error("Sign in again.");
  const response=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+data.session.access_token},body:JSON.stringify(body)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||"Sync failed.");
  return result;
}
export async function syncJotform(formId:string,since:string){
  return staffPost("/api/cc-jotform-sync",{formId,since}) as Promise<{matched:number;review:number;newIntake:number;inserted:number;existing:number;unclassified:number}>;
}
export async function seedInitialPipeline(paste:string,intakeStartDate:string){
  return staffPost("/api/cc-pipeline-sync",{paste,intakeStartDate}) as Promise<{inserted:number;intake_start_date:string}>;
}
export async function enrollNewIntake(sourceId:string){
  return staffPost("/api/cc-enroll-intake",{sourceId}) as Promise<{applicantId:string}>;
}

export async function loadNativeSubmission(sourceId:string):Promise<NativeSubmission|null>{
 const {data,error}=await requireSupabase().from("cc_native_submissions").select("source_id,answers,imported_at").eq("source_id",sourceId).maybeSingle();
 if(error)throw error;return data as NativeSubmission|null;
}
export async function loadNativeDocuments(sourceIds:string[],backgroundOnly=false):Promise<NativeDocument[]>{
 if(!sourceIds.length)return [];
 const query=requireSupabase().from("cc_native_documents").select("id,source_id,category,filename,media_type,imported_at").in("source_id",sourceIds);
 const {data,error}=await (backgroundOnly?query.eq("category","background_report"):query.neq("category","background_report"));
 if(error)throw error;return (data||[]) as NativeDocument[];
}
export async function openNativeDocument(id:string,backgroundReport=false):Promise<{url:string;mediaType:string}>{
 return staffPost("/api/cc-native-document",{id,backgroundReport}) as Promise<{url:string;mediaType:string}>;
}

export type IntegrationState={source:string;status:"healthy"|"partial"|"blocked"|"not_checked";detail:string;checked_at:string|null;last_success_at:string|null};
export type ManagementEvent={id:string;applicant_id:string;created_at:string;details:Record<string,unknown>;cc_applicants?:{full_name:string}|null};
export async function loadOperationsOverview():Promise<{integrations:IntegrationState[];events:ManagementEvent[]}>{
 const client=requireSupabase();
 const [i,e]=await Promise.all([client.from("cc_integration_state").select("source,status,detail,checked_at,last_success_at").order("source"),client.from("cc_activity").select("id,applicant_id,created_at,details,cc_applicants(full_name)").eq("event_type","management.action").order("created_at",{ascending:false}).limit(25)]);
 if(i.error)throw i.error;if(e.error)throw e.error;
 return {integrations:(i.data||[]) as IntegrationState[],events:(e.data||[]) as unknown as ManagementEvent[]};
}
