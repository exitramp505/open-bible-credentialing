import {database,json} from "../lib/cc-server.js";
import {reconcileDriveDocuments} from "../lib/cc-drive.js";
/** Netlify scheduled function, not a staff-facing HTTP import endpoint. */
export async function handler(){
 try{
   if(!process.env.CC_DRIVE_SERVICE_ACCOUNT_JSON||!process.env.CC_DRIVE_UPLOAD_FOLDER_ID)return json(200,{ok:false,reason:"Private Drive connection not configured"});
   const result=await reconcileDriveDocuments(database());
   console.log("Command Center Drive reconciliation:",result.imported,"imported;",result.failed,"transfer failures");
   return json(result.failed?503:200,{ok:!result.failed,...result});
 }catch{
   console.error("Command Center Drive reconciliation failed");
   return json(503,{ok:false,error:"Private Drive document reconciliation did not complete"});
 }
}
