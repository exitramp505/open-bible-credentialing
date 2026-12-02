
import {createClient} from "@supabase/supabase-js";
import {isDirectWebClaims} from "../../packages/shared/command-center-mcp.js";
import {parseActiveRoster,parseTabular} from "../../packages/shared/command-center-pipeline.js";
import {JOTFORM_FORMS,selectEligibleSubmissions} from "../../packages/shared/command-center-jotform.js";
import {nativeAnswers} from "../../packages/shared/command-center-native-records.js";

export const json=(statusCode,body)=>({statusCode,headers:{"Content-Type":"application/json","Cache-Control":"no-store"},body:JSON.stringify(body)});
export const fail=(status,message)=>Object.assign(new Error(message),{status});
export function database(){
  const url=process.env.SUPABASE_URL,secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!secret)throw fail(503,"Command Center database is not configured.");
  return createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
}
export async function staffDatabase(event){
  const token=(event.headers?.authorization||event.headers?.Authorization||"").match(/^Bearer (.+)$/i)?.[1];
  if(!token)throw fail(401,"Sign in first.");
  const db=database();
  const {data:auth,error}=await db.auth.getUser(token);
  if(error||!auth.user)throw fail(401,"Sign in again.");
  let claims;try{claims=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));}catch{throw fail(401,"Sign in again.");}
  if(!isDirectWebClaims(claims)||claims.sub!==auth.user.id)throw fail(403,"Use a normal staff login for the website.");
  const {data:member,error:memberError}=await db.from("cc_staff").select("user_id").eq("user_id",auth.user.id).maybeSingle();
  if(memberError)throw fail(503,"Command Center database is not ready.");
  if(!member)throw fail(403,"Staff access required.");
  return {db,staffId:auth.user.id,claims};
}
function dateValue(value){
  const date=new Date(value+"T00:00:00Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(+date)&&date.toISOString().slice(0,10)===value;
}
export async function seedPipeline(db,paste,intakeStartDate){
  if(typeof intakeStartDate!=="string"||!dateValue(intakeStartDate))throw fail(400,"Choose the date new East inquiries should begin entering the Command Center.");
  const {data:existing,error:configError}=await db.from("cc_launch_config").select("seeded_at").maybeSingle();
  if(configError)throw fail(503,"Command Center database is not ready.");
  if(existing)throw fail(409,"The initial pipeline has already been imported. The spreadsheet is no longer used.");
  let rows;try{rows=parseActiveRoster(parseTabular(paste));}catch(e){throw fail(422,e.message);}
  const {data,error}=await db.rpc("cc_seed_pipeline",{p_rows:rows,p_intake_start_date:intakeStartDate});
  if(error)throw fail(409,"Initial pipeline could not be imported. Check duplicate identities; no partial import was saved.");
  return data;
}
export async function enrollIntake(db,staffId,sourceId){
  if(typeof sourceId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sourceId))throw fail(400,"Invalid submission.");
  const {data,error}=await db.rpc("cc_enroll_intake",{p_source_id:sourceId,p_staff_id:staffId});
  if(error)throw fail(409,"Intake could not be enrolled. It may already be reviewed or match an existing applicant.");
  return {applicantId:data};
}
export function parseScanRequest(body){
  const form=JOTFORM_FORMS.find(f=>f.id===body?.formId);
  const since=typeof body?.since==="string"?body.since:"";
  if(!form)throw fail(400,"Select a current numbered form.");
  if(since){
    const date=new Date(since+"T00:00:00Z");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(since)||Number.isNaN(+date)||date.toISOString().slice(0,10)!==since||date>new Date())throw fail(400,"Choose a valid cutoff date.");
  }
  return {form,since};
}
export async function scanJotform(db,form,since=""){
  const apiKey=process.env.JOTFORM_API_KEY;
  if(!apiKey)throw fail(503,"Jotform API key is not configured.");
  const {data:launch,error:launchError}=await db.from("cc_launch_config").select("intake_start_date").maybeSingle();
  if(launchError)throw fail(503,"Command Center database is not ready.");
  if(!launch)throw fail(409,"Import the initial active pipeline before scanning Jotform.");
  const {data:applicants,error:applicantError}=await db.from("cc_applicants").select("id,full_name,email,status").limit(1000);
  if(applicantError||!Array.isArray(applicants)||applicants.length>=1000)throw fail(503,"Could not verify existing applicant identities.");
  const endpoint=new URL("https://api.jotform.com/form/"+form.id+"/submissions");
  const limit=1000;
  endpoint.searchParams.set("limit",String(limit));
  endpoint.searchParams.set("offset","0");
  if(since)endpoint.searchParams.set("filter",JSON.stringify({"created_at:gt":since+" 00:00:00"}));
  endpoint.searchParams.set("orderby","created_at");
  const response=await fetch(endpoint,{headers:{APIKEY:apiKey,Accept:"application/json"},signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw fail(502,"Jotform did not return a successful response.");
  const result=await response.json();
  if(Number(result.responseCode)!==200||!Array.isArray(result.content))throw fail(502,"Jotform returned an unexpected response.");
  // Do not imply a complete import if the API may have truncated results.
  if(result.content.length>=limit)throw fail(422,"The form may contain over 1,000 results. Select a more recent cutoff; no submissions were imported.");
  const {records,unclassified}=selectEligibleSubmissions(form,result.content,applicants,launch.intake_start_date);
  let inserted=0;
  if(records.length){
    const {data,error}=await db.from("cc_source_records").upsert(records,{onConflict:"source_system,external_form_id,external_record_id",ignoreDuplicates:true}).select("id");
    if(error)throw fail(409,"The source import was not saved. Refresh the roster and retry.");
    inserted=(data||[]).length;
  }
  if(records.length){
    const rawById=new Map(result.content.map(s=>[String(s.id),s]));
    const {data:linked,error:linkError}=await db.from("cc_source_records").select("id,applicant_id,external_record_id,match_status").eq("source_system","jotform").eq("external_form_id",form.id).in("external_record_id",records.map(r=>r.external_record_id));
    if(linkError)throw fail(503,"Submitted answers could not be associated.");
    const expected=new Map(records.map(r=>[r.external_record_id,r]));
    const details=(linked||[]).filter(s=>s.match_status!=="ignored"&&expected.has(s.external_record_id)&&s.applicant_id===expected.get(s.external_record_id).applicant_id&&["matched","needs_review","new_intake"].includes(s.match_status)).map(s=>({source_id:s.id,answers:nativeAnswers(rawById.get(s.external_record_id)?.answers),imported_at:new Date().toISOString()}));
    if(details.length){const {error}=await db.from("cc_native_submissions").upsert(details,{onConflict:"source_id"});if(error)throw fail(503,"Submitted answers could not be saved.");}
  }
  if(form.kind==="uploads"){
    // Backfill file metadata for an already matched source without touching a
    // staff rejection or changing the linked identity. Inserted records already
    // contain this metadata. Do not overwrite other source metadata.
    for(const record of records){
      const {data:prior,error:lookupError}=await db.from("cc_source_records").select("id,applicant_id,match_status,metadata").eq("source_system","jotform").eq("external_form_id",form.id).eq("external_record_id",record.external_record_id).maybeSingle();
      if(lookupError)throw fail(503,"Upload inventory could not be reconciled.");
      if(!prior||prior.applicant_id!==record.applicant_id||prior.match_status!=="matched")continue;
      const {error:writeError}=await db.from("cc_source_records").update({metadata:{...prior.metadata,documents:record.metadata.documents,documents_checked_at:new Date().toISOString()}}).eq("id",prior.id).eq("applicant_id",record.applicant_id).eq("match_status","matched");
      if(writeError)throw fail(503,"Upload inventory could not be saved.");
    }
    if(!since){
      const active=applicants.filter(a=>a.status==="active");
      const checks=active.map(a=>({applicant_id:a.id,check_key:"jotform_uploads",checked_at:new Date().toISOString(),coverage:"complete",source:"Jotform API"}));
      if(checks.length){const {error}=await db.from("cc_reconciliation_checks").upsert(checks,{onConflict:"applicant_id,check_key"});if(error)throw fail(503,"Upload check status could not be recorded.");}
    }
  }
  return {matched:records.filter(r=>r.match_status==="matched").length,review:records.filter(r=>r.match_status==="needs_review").length,newIntake:records.filter(r=>r.match_status==="new_intake").length,inserted,existing:records.length-inserted,unclassified};
}
