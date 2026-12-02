import {json,staffDatabase,enrollIntake} from "../lib/cc-server.js";
export async function handler(event){
  if(event.httpMethod!=="POST")return json(405,{error:"Method not allowed."});
  try{
    const {db,staffId}=await staffDatabase(event);
    let body;try{body=JSON.parse(event.body||"{}");}catch{return json(400,{error:"Invalid request."});}
    return json(200,await enrollIntake(db,staffId,body.sourceId));
  }catch(e){return json(e.status||500,{error:e.status?e.message:"Enrollment could not complete."});}
}
