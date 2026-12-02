
import {json,staffDatabase,syncPipeline} from "../lib/cc-server.js";
export async function handler(event){
  if(event.httpMethod!=="POST")return json(405,{error:"Method not allowed."});
  try{return json(200,await syncPipeline(await staffDatabase(event)));}
  catch(e){return json(e.status||500,{error:e.status?e.message:"Pipeline sync could not complete."});}
}
