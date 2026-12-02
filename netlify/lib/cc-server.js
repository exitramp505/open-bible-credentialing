
import {createClient} from "@supabase/supabase-js";
import {createSign} from "node:crypto";
import {parseActiveRoster} from "../../packages/shared/command-center-pipeline.js";
import {JOTFORM_FORMS,selectRosterSubmissions} from "../../packages/shared/command-center-jotform.js";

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
  const {data:member,error:memberError}=await db.from("cc_staff").select("user_id").eq("user_id",auth.user.id).maybeSingle();
  if(memberError)throw fail(503,"Command Center database is not ready.");
  if(!member)throw fail(403,"Staff access required.");
  return db;
}
const TOKEN_URL="https://oauth2.googleapis.com/token";
const SHEET_ID="1ptxSLXjeozYmpgL2_1lwh4S_754dM9_sURwTAe0DjTc";
const SHEET_RANGE="'Credentialing Pipeline'!A1:T";
const b64=v=>Buffer.from(JSON.stringify(v)).toString("base64url");
async function googleToken(){
  let credentials;
  try{credentials=JSON.parse(process.env.CC_GOOGLE_SERVICE_ACCOUNT_JSON||"{}");}catch{throw fail(503,"Pipeline read-only credentials are invalid.");}
  if(credentials.type!=="service_account"||!credentials.client_email||!credentials.private_key)throw fail(503,"Pipeline read-only Google credentials are not configured.");
  const now=Math.floor(Date.now()/1000);
  const unsigned=b64({alg:"RS256",typ:"JWT",...(credentials.private_key_id?{kid:credentials.private_key_id}:{})})+"."+b64({iss:credentials.client_email,scope:"https://www.googleapis.com/auth/spreadsheets.readonly",aud:TOKEN_URL,iat:now,exp:now+300});
  let signature;
  try{signature=createSign("RSA-SHA256").update(unsigned).sign(credentials.private_key,"base64url");}catch{throw fail(503,"Pipeline read-only credentials could not be used.");}
  const result=await fetch(TOKEN_URL,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:unsigned+"."+signature}),signal:AbortSignal.timeout(8000)});
  if(!result.ok)throw fail(502,"Google denied the pipeline read-only connection.");
  const payload=await result.json();
  if(typeof payload.access_token!=="string"||!payload.access_token)throw fail(502,"Google did not return an access token.");
  return payload.access_token;
}
export async function syncPipeline(db){
  const token=await googleToken();
  const readAt=new Date().toISOString();
  const url=new URL("https://sheets.googleapis.com/v4/spreadsheets/"+SHEET_ID+"/values/"+encodeURIComponent(SHEET_RANGE));
  url.searchParams.set("valueRenderOption","FORMATTED_VALUE");
  const response=await fetch(url,{headers:{Authorization:"Bearer "+token,Accept:"application/json"},signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw fail(502,"Could not read the active Credentialing Pipeline tab. No roster changes were made.");
  const payload=await response.json();
  let rows;try{rows=parseActiveRoster(payload.values);}catch(e){throw fail(422,e.message);}
  const {data,error}=await db.rpc("cc_sync_pipeline",{p_rows:rows,p_read_at:readAt});
  if(error)throw fail(409,"Pipeline roster could not be reconciled. Review duplicate or conflicting names and emails; no partial roster was saved.");
  return data;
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
  const {data:applicants,error:applicantError}=await db.from("cc_applicants").select("id,full_name,email,status,roster_active").eq("roster_active",true).eq("status","active").limit(251);
  if(applicantError||!Array.isArray(applicants)||applicants.length>250)throw fail(503,"Could not verify the active roster.");
  if(!applicants.length)return {matched:0,review:0,inserted:0,existing:0,unclassified:0};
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
  const {records,unclassified}=selectRosterSubmissions(form,result.content,applicants);
  let inserted=0;
  if(records.length){
    const {data,error}=await db.from("cc_source_records").upsert(records,{onConflict:"source_system,external_form_id,external_record_id",ignoreDuplicates:true}).select("id");
    if(error)throw fail(409,"The source import was not saved. Refresh the roster and retry.");
    inserted=(data||[]).length;
  }
  return {matched:records.filter(r=>r.match_status==="matched").length,review:records.filter(r=>r.match_status==="needs_review").length,inserted,existing:records.length-inserted,unclassified};
}
