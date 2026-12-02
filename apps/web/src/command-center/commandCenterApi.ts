
import { requireSupabase } from "../lib/supabase";

export type Applicant = {
  id:string; full_name:string; email:string|null; phone:string|null; district:string|null;
  credential_type:string|null; status:string; stage:string; waiting_on:string; next_action:string;
  follow_up_on:string|null; assigned_to:string|null; notes:string; created_at:string; updated_at:string;
};
export type Requirement = {id:string;applicant_id:string;requirement_key:string;label:string;status:string;source:string;evidence_note:string};
export type SourceRecord = {id:string;source_system:string;external_form_id:string;external_record_id:string;match_status:string;applicant_id:string|null;source_created_at:string|null;metadata:Record<string,unknown>};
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
export async function listApplicants():Promise<Applicant[]> {
  const client=requireSupabase(); const {data,error}=await client.from("cc_applicants").select("*").order("full_name");
  if(error)throw error; return (data||[]) as Applicant[];
}
export async function addApplicant(fullName:string,email:string):Promise<Applicant> {
  const {data,error}=await requireSupabase().from("cc_applicants").insert({full_name:fullName.trim(),email:email.trim().toLowerCase()||null}).select("*").single();
  if(error)throw error; return data as Applicant;
}
export async function loadApplicant(id:string) {
  const client=requireSupabase();
  const [a,r,s,h]=await Promise.all([
    client.from("cc_applicants").select("*").eq("id",id).single(),
    client.from("cc_requirements").select("*").eq("applicant_id",id).order("created_at",{ascending:true}),
    client.from("cc_source_records").select("*").eq("applicant_id",id).order("last_seen_at",{ascending:false}),
    client.from("cc_activity").select("*").eq("applicant_id",id).order("created_at",{ascending:false}).limit(100)
  ]);
  for(const result of [a,r,s,h])if(result.error)throw result.error;
  return {applicant:a.data as Applicant,requirements:(r.data||[]) as Requirement[],sources:(s.data||[]) as SourceRecord[],activity:(h.data||[]) as Activity[]};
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
export async function listSourceReview():Promise<SourceRecord[]> {
  const {data,error}=await requireSupabase().from("cc_source_records").select("*").in("match_status",["unmatched","needs_review"]).order("last_seen_at",{ascending:false}).limit(200);
  if(error)throw error; return (data||[]) as SourceRecord[];
}
export async function linkSource(id:string,applicantId:string) {
  const {data,error}=await requireSupabase().from("cc_source_records").update({applicant_id:applicantId,match_status:"matched"}).eq("id",id).select("id").single(); if(error||!data)throw error||new Error("Source was not linked.");
}
export async function ignoreSource(id:string) {
  const {data,error}=await requireSupabase().from("cc_source_records").update({applicant_id:null,match_status:"ignored"}).eq("id",id).select("id").single(); if(error||!data)throw error||new Error("Source was not updated.");
}
export async function syncJotform(formId:string,since:string) {
  const {data,error}=await requireSupabase().auth.getSession(); if(error||!data.session)throw new Error("Sign in again.");
  const response=await fetch("/api/cc-jotform-sync",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+data.session.access_token},body:JSON.stringify({formId,since})});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||"Jotform sync failed.");
  return result as {scanned:number;east:number;inserted:number;existing:number;unclassified:number};
}

export async function importPipeline(rows:unknown[]) {
  const {data,error}=await requireSupabase().rpc("cc_import_pipeline",{p_rows:rows});if(error)throw error;return data as {inserted:number;skipped:number};
}
export async function createFromIntake(sourceId:string):Promise<string> {
  const {data,error}=await requireSupabase().rpc("cc_create_from_intake",{p_source_id:sourceId});if(error)throw error;return String(data);
}
