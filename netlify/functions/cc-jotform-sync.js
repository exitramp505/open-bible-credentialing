import {json,staffDatabase,parseScanRequest,scanJotform} from "../lib/cc-server.js";
export async function handler(event){
  if(event.httpMethod!=="POST")return json(405,{error:"Method not allowed."});
  try{
    const {db}=await staffDatabase(event);
    let body;try{body=JSON.parse(event.body||"{}");}catch{return json(400,{error:"Invalid request."});}
    const {form,since}=parseScanRequest(body);
    // After one-time seeding, Jotform uses the Command Center database only.
    return json(200,await scanJotform(db,form,since));
  }catch(e){return json(e.status||500,{error:e.status?e.message:"Jotform scan could not complete."});}
}
