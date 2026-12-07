import {createHash} from "node:crypto";
import {fail,parseScanRequest,scanJotform} from "./cc-server.js";
import {UUID,MANAGEMENT_TOOLS} from "../../packages/shared/command-center-mcp.js";
const closed=new Set(["verified","waived","not_applicable"]);
const safeId=(id)=>{if(typeof id!=="string"||!UUID.test(id))throw fail(400,"Use the exact record ID.");return id;};
const checked=(r,message="Credentialing records could not be loaded.")=>{if(r.error)throw fail(503,message);return r.data;};
const summaryFields="id,full_name,credential_type,status,stage,waiting_on,next_action,follow_up_on,assigned_to,updated_at";
const applicantSourceFields="id,source_system,external_form_id,external_record_id,match_status,source_created_at,metadata";
export function operationId(action,args,actor){
 const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==="object"?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
 if(args.operation_id!=null){if(typeof args.operation_id!=="string"||args.operation_id.length<1||args.operation_id.length>300)throw fail(400,"Invalid operation ID.");return "cc:"+createHash("sha256").update(JSON.stringify([action,args.operation_id,args.applicant_id||args.source_id||args.source||"",actor||"automation"])).digest("hex");}
 return "cc:"+createHash("sha256").update(JSON.stringify(canonical([action,args,actor||"automation"]))).digest("hex");
}
export async function manageAction(db,actor,action,args){
 const id=operationId(action,args,actor);
 const payload={...args};delete payload.operation_id;
 const r=await db.rpc("cc_management_action",{p_actor_id:actor,p_operation_id:id,p_action:action,p_args:payload});
 if(r.error)throw fail(409,"Credentialing update was not saved: "+String(r.error.message||"Operation rejected").slice(0,250));
 return r.data;
}
async function loadApplicant(db,id){
 safeId(id);
 const a=checked(await db.from("cc_applicants").select("*").eq("id",id).maybeSingle());
 if(!a)throw fail(404,"Applicant not found.");
 const [requirements,sources,activity,checks]=await Promise.all([
  db.from("cc_requirements").select("id,requirement_key,label,status,source,evidence_note,updated_at").eq("applicant_id",id).order("created_at"),
  db.from("cc_source_records").select(applicantSourceFields).eq("applicant_id",id).in("match_status",["matched","needs_review"]).order("last_seen_at",{ascending:false}).limit(500),
  db.from("cc_activity").select("id,event_type,details,created_at").eq("applicant_id",id).order("created_at",{ascending:false}).limit(50),
  db.from("cc_reconciliation_checks").select("check_key,coverage,source,checked_at").eq("applicant_id",id)
 ]);
 const records=checked(sources)||[];
 const documents=records.length?checked(await db.from("cc_native_documents").select("id,source_id,category,filename,media_type,imported_at").in("source_id",records.filter(x=>x.match_status==="matched").map(x=>x.id)))||[]:[];
 return {applicant:a,requirements:checked(requirements)||[],sources:records,activity:checked(activity)||[],checks:checked(checks)||[],documents};
}
export async function workQueue(db){
 const [apps,inquiries,integrations,events]=await Promise.all([
  db.from("cc_applicants").select(summaryFields+",cc_requirements(requirement_key,label,status)").eq("status","active").order("full_name").limit(1000),
  db.from("cc_source_records").select(applicantSourceFields+",applicant_id").in("match_status",["new_intake","needs_review"]).order("source_created_at",{ascending:false}).limit(200),
  db.from("cc_integration_state").select("*").order("source"),
  db.from("cc_activity").select("id,applicant_id,event_type,details,created_at,cc_applicants(full_name)").eq("event_type","management.action").order("created_at",{ascending:false}).limit(30)
 ]);
 const rows=checked(apps)||[];
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 return {applicants:rows.map(a=>({...a,remaining_requirements:a.cc_requirements.filter(r=>!closed.has(r.status)),cc_requirements:undefined})),staff_actions:rows.filter(a=>a.next_action&&a.next_action!=="Review imported pipeline record"&&(a.waiting_on==="staff"||a.waiting_on==="ready"||(a.follow_up_on&&a.follow_up_on<=today))).map(({cc_requirements,...a})=>a),inquiries:checked(inquiries)||[],integrations:checked(integrations)||[],recent_actions:checked(events)||[]};
}
export async function managementTool(name,db,actor,args){
 if(!MANAGEMENT_TOOLS.some(t=>t.name===name))throw fail(400,"Unknown tool.");
 switch(name){
  case "list_applicants":{
   const status=args.status||"active";
   if(!["active","on_hold","completed","archived","all"].includes(status))throw fail(400,"Invalid applicant status.");
   let q=db.from("cc_applicants").select(summaryFields+",cc_requirements(requirement_key,label,status)").order("full_name").limit(1000);
   if(status!=="all")q=q.eq("status",status);
   return checked(await q)||[];
  }
  case "get_applicant":return loadApplicant(db,args.applicant_id);
  case "get_work_queue":return workQueue(db);
  case "get_submission":{
   const source=checked(await db.from("cc_source_records").select("id,applicant_id,match_status,metadata").eq("id",safeId(args.source_id)).eq("applicant_id",safeId(args.applicant_id)).eq("match_status","matched").maybeSingle());
   if(!source||source.metadata?.region!=="East")throw fail(404,"Matched submission not found.");
   const answers=checked(await db.from("cc_native_submissions").select("source_id,answers,imported_at").eq("source_id",source.id).maybeSingle());
   return {source,submission:answers};
  }
  case "get_document":{
   const doc=checked(await db.from("cc_native_documents").select("id,filename,media_type,storage_path,source_id,category").eq("id",safeId(args.document_id)).maybeSingle());
   if(!doc)throw fail(404,"Document not found.");
   if(doc.category==="background_report")throw fail(403,"Open confidential background reports directly in the staff-only Command Center.");
   const source=checked(await db.from("cc_source_records").select("id,applicant_id,match_status,metadata").eq("id",doc.source_id).eq("applicant_id",safeId(args.applicant_id)).eq("match_status","matched").maybeSingle());
   if(!source||source.metadata?.region!=="East"||!doc.storage_path.startsWith(source.applicant_id+"/"+source.id+"/"))throw fail(404,"Document not available.");
   const r=await db.storage.from("cc-private-documents").createSignedUrl(doc.storage_path,120,{download:doc.filename});
   if(r.error||!r.data?.signedUrl)throw fail(404,"Stored file not available.");
   return {filename:doc.filename,media_type:doc.media_type,download_url:r.data.signedUrl,expires_in_seconds:120};
  }
  case "sync_jotform":{
   const {form,since}=parseScanRequest({formId:args.form_id,since:args.since});
   return scanJotform(db,form,since);
  }
  case "record_integration_check":return manageAction(db,actor,"integration_check",args);
  default:return manageAction(db,actor,name,args);
 }
}
