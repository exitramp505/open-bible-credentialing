import {json,staffDatabase} from "../lib/cc-server.js";
import {configuration} from "../lib/cc-mcp.js";
export async function handler(event){
 if(event.httpMethod!=="GET")return json(405,{error:"Method not allowed."});
 try{const {claims}=await staffDatabase(event);if(claims.cc_mcp_hook_version!==1)return json(409,{error:"Secure plugin authorization is not activated yet."});const {clientId,redirectUri}=configuration();return json(200,{clientId,redirectUri});}
 catch(e){return json(e.status||500,{error:e.status?e.message:"Authorization unavailable."});}
}
