import {json,staffDatabase,seedPipeline} from "../lib/cc-server.js";
export async function handler(event){
  if(event.httpMethod!=="POST")return json(405,{error:"Method not allowed."});
  try{
    const {db}=await staffDatabase(event);
    let body;try{body=JSON.parse(event.body||"{}");}catch{return json(400,{error:"Invalid request."});}
    return json(200,await seedPipeline(db,body.paste,body.intakeStartDate));
  }catch(e){return json(e.status||500,{error:e.status?e.message:"Initial pipeline import could not complete."});}
}
