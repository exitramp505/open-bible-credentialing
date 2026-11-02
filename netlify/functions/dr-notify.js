import {createClient} from "@supabase/supabase-js";
import {requireUser,json,referenceSendingError} from "./_reference-server.js";
import {processDRNotifications} from "./_dr-notifications.js";

// Recheck authorization against the caller's JWT. This endpoint cannot choose
// the recipient or email body; only the application's RED can be reminded.
export default async(request,context)=>{
  if(request.method!=="POST")return json(405,{error:"POST only"});
  const unavailable=referenceSendingError(context);
  if(unavailable)return json(409,{error:"Send reminders from the live Credentialing Pathway."});
  try{
    await requireUser(request);
    const body=await request.json().catch(()=>({}));
    const caseId=String(body.caseId||"");
    if(!/^[0-9a-f-]{36}$/i.test(caseId))return json(400,{error:"A valid case is required."});
    const bearer=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
    const url=Netlify.env.get("SUPABASE_URL");
    const key=Netlify.env.get("VITE_SUPABASE_PUBLISHABLE_KEY");
    if(!url||!key)throw new Error("Credentialing auth is not configured.");
    const staff=createClient(url,key,{
      auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
      global:{headers:{Authorization:`Bearer ${bearer}`}}
    });
    const {data,error}=await staff.rpc("staff_dr_queue_reminder",{p_case_id:caseId});
    if(error)throw error;
    const result=await processDRNotifications({notificationId:String(data.notificationId),limit:1});
    if(result.some(item=>item.id===data.notificationId&&item.sent)){
      return json(200,{sent:true,message:"Reminder emailed to the regional executive director."});
    }
    return json(202,{sent:false,message:"Reminder queued. Email delivery will be retried automatically."});
  }catch(err){
    if(err instanceof Error&&err.message==="AUTH_REQUIRED")
      return json(401,{error:"Sign in again to continue."});
    return json(400,{error:err instanceof Error?err.message:"Unable to notify the RED."});
  }
};
export const config={path:"/api/dr-notify"};
