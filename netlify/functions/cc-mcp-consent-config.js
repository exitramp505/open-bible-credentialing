import {json,staffDatabase} from "../lib/cc-server.js";
import {configuration} from "../lib/cc-mcp.js";
export async function handler(event){
 if(event.httpMethod!=="GET")return json(405,{error:"Method not allowed."});
 try{await staffDatabase(event);const {clientId,redirectUri}=configuration();return json(200,{clientId,redirectUri});}
 catch(e){return json(e.status||500,{error:e.status?e.message:"Authorization unavailable."});}
}
