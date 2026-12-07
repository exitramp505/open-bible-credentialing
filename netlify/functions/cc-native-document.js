import {json,staffDatabase,fail} from "../lib/cc-server.js";
export async function handler(event){
 if(event.httpMethod!=="POST")return json(405,{error:"Method not allowed."});
 try{
  const {db}=await staffDatabase(event);
  let body;try{body=JSON.parse(event.body||"{}");}catch{return json(400,{error:"Invalid request."});}
  const id=body.id;
  if(typeof id!=="string"||!/^[0-9a-f-]{36}$/i.test(id))throw fail(400,"Invalid document.");
  const {data:doc,error}=await db.from("cc_native_documents").select("storage_path,media_type,source_id,category").eq("id",id).maybeSingle();
  if(error||!doc)throw fail(404,"Document not available.");
  if((doc.category==="background_report")!==(body.backgroundReport===true))throw fail(404,"Document not available in this section.");
  const {data:source,error:sourceError}=await db.from("cc_source_records").select("id,applicant_id,match_status,metadata").eq("id",doc.source_id).maybeSingle();
  if(sourceError||!source||source.match_status!=="matched"||source.metadata?.region!=="East"||!source.applicant_id)throw fail(404,"Document not available.");
  if(!doc.storage_path.startsWith(source.applicant_id+"/"+source.id+"/"))throw fail(404,"Document storage reference is invalid.");
  const {data:signed,error:signError}=await db.storage.from("cc-private-documents").createSignedUrl(doc.storage_path,120,{download:!["application/pdf","image/jpeg","image/png","image/webp","image/gif"].includes(doc.media_type)});
  if(signError||!signed?.signedUrl)throw fail(404,"Stored file is not available.");
  return json(200,{url:signed.signedUrl,mediaType:doc.media_type});
 }catch(e){return json(e.status||500,{error:e.status?e.message:"Document could not be opened."});}
}
