import {referenceEmailReady} from "./_reference-server.js";
import {processDRNotifications} from "./_dr-notifications.js";

export default async(_request,context)=>{
  if((context?.deploy?.context&&context.deploy.context!=="production")||!referenceEmailReady())
    return new Response("No production delivery configured",{status:200});
  try{
    const result=await processDRNotifications({limit:20});
    return new Response(`Processed ${result.length} credentialing notifications`,{status:200});
  }catch(err){
    console.error("DR notifications could not be processed",err instanceof Error?err.message:"Unknown error");
    return new Response("Notification processor unavailable",{status:500});
  }
};
export const config={schedule:"*/15 * * * *"};
