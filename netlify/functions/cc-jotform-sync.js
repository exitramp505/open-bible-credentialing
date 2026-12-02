
import {createClient} from "@supabase/supabase-js";
import {JOTFORM_FORMS,extractSubmission,matchApplicant} from "../../packages/shared/command-center-jotform.js";
const json=(statusCode,body)=>({statusCode,headers:{"Content-Type":"application/json","Cache-Control":"no-store"},body:JSON.stringify(body)});
const fail=(status,message)=>Object.assign(new Error(message),{status});
export async function handler(event){
  if(event.httpMethod!=="POST")return json(405,{error:"Method not allowed."});
  try{
    const token=(event.headers?.authorization||event.headers?.Authorization||"").match(/^Bearer (.+)$/i)?.[1];
    if(!token)return json(401,{error:"Sign in first."});
    const url=process.env.SUPABASE_URL,secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
    if(!url||!secret)throw fail(503,"Command Center database is not configured.");
    const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:auth,error:authError}=await db.auth.getUser(token);
    if(authError||!auth.user)return json(401,{error:"Sign in again."});
    const {data:member,error:memberError}=await db.from("cc_staff").select("user_id").eq("user_id",auth.user.id).maybeSingle();
    if(memberError)throw fail(503,"Command Center database is not ready.");
    if(!member)return json(403,{error:"Staff access required."});
    const apiKey=process.env.JOTFORM_API_KEY;
    if(!apiKey)throw fail(503,"Jotform API key has not been configured.");
    let body;try{body=JSON.parse(event.body||"{}");}catch{return json(400,{error:"Invalid request."});}
    const form=JOTFORM_FORMS.find(f=>f.id===body.formId);
    const since=typeof body.since==="string"?body.since:"";
    const date=new Date(since+"T00:00:00Z");
    if(!form||!/^\d{4}-\d{2}-\d{2}$/.test(since)||Number.isNaN(+date)||date.toISOString().slice(0,10)!==since||date>new Date())return json(400,{error:"Select a current numbered form and a valid cutoff date."});
    // Scan a single selected form, bounded to 1000 records; never send emails,
    // create applicants, approve requirements, or persist non-East records.
    const endpoint=new URL("https://api.jotform.com/form/"+form.id+"/submissions");
    endpoint.searchParams.set("limit","1000");
    endpoint.searchParams.set("offset","0");
    endpoint.searchParams.set("filter",JSON.stringify({"created_at:gt":since+" 00:00:00"}));
    endpoint.searchParams.set("orderby","created_at");
    const response=await fetch(endpoint,{headers:{APIKEY:apiKey,Accept:"application/json"},signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw fail(502,"Jotform did not return a successful response.");
    const result=await response.json();
    if(Number(result.responseCode)!==200||!Array.isArray(result.content))throw fail(502,"Jotform returned an unexpected response.");
    if(result.content.length>=1000)throw fail(422,"This date range may exceed 1000 records. Choose a more recent cutoff; no records were imported.");
    const {data:applicants,error:applicantError}=await db.from("cc_applicants").select("id,full_name,email,status").limit(1000);
    if(applicantError)throw fail(503,"Could not retrieve applicant identities.");
    if(applicants.length>=1000)throw fail(422,"Applicant matching requires pagination before importing more than 1000 applicants.");
    const records=[];let unclassified=0;
    for(const s of result.content){const extracted=extractSubmission(form,s);if(!extracted)continue;if(extracted.region==="unclassified"){unclassified++;continue;}if(extracted.region!=="east")continue;
      const {region,...record}=extracted;records.push({...record,source_system:"jotform",...matchApplicant(record.metadata,applicants)});
    }
    // Ignore conflicts rather than overwriting a staff match or re-importing
    // the same submission. Store only minimal identity/receipt metadata.
    let inserted=0;
    if(records.length){const {data,error}=await db.from("cc_source_records").upsert(records,{onConflict:"source_system,external_form_id,external_record_id",ignoreDuplicates:true}).select("id");if(error)throw fail(503,"Could not save source records.");inserted=(data||[]).length;}
    return json(200,{scanned:result.content.length,east:records.length,inserted,existing:records.length-inserted,unclassified});
  }catch(error){return json(error.status||500,{error:error.status?error.message:"Jotform scan could not complete. No confidential source answers were exposed."});}
}
