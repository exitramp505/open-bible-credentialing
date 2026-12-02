import {createHash} from "node:crypto";
import {database,fail} from "./cc-server.js";
import {documentMediaType} from "./cc-drive.js";
import {CC_MCP_RESOURCE,CC_MCP_ISSUER,UUID,DOCUMENT_CATEGORIES,safeCallback,validMcpClaims,permittedFileUrl,safeDocumentName} from "../../packages/shared/command-center-mcp.js";
const BUCKET="cc-private-documents",MAX_BYTES=20*1024*1024;
export function configuration(){
 const clientId=process.env.CC_MCP_CLIENT_ID||"",redirectUri=process.env.CC_MCP_REDIRECT_URI||"";
 if(!UUID.test(clientId)||!safeCallback(redirectUri,redirectUri))throw fail(503,"Plugin authorization has not been configured.");
 return {clientId,redirectUri,hosts:(process.env.CC_MCP_FILE_HOSTS||"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean)};
}
export async function mcpStaff(event,config){
 const token=(event.headers?.authorization||event.headers?.Authorization||"").match(/^Bearer ([A-Za-z0-9_.-]+)$/i)?.[1];
 if(!token||token.length>16000)throw fail(401,"Authorize the Credentialing Command Center.");
 const db=database();
 // The Auth server verifies the signature. Only inspect token claims AFTER verification.
 const {data,error}=await db.auth.getUser(token);
 if(error||!data?.user)throw fail(401,"Authorize the Credentialing Command Center again.");
 let claims;try{claims=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));}catch{throw fail(401,"Invalid access token.");}
 if(!validMcpClaims(claims,config.clientId)||claims.sub!==data.user.id)throw fail(401,"An access token issued specifically for this plugin is required.");
 const {data:member,error:memberError}=await db.from("cc_staff").select("user_id").eq("user_id",data.user.id).maybeSingle();
 if(memberError)throw fail(503,"Staff authorization unavailable.");
 if(!member)throw fail(403,"Staff access required.");
 return {db,staffId:data.user.id};
}
export async function findApplicant(db,name){
 if(typeof name!=="string"||name.trim().length<2||name.length>100)throw fail(400,"Enter the applicant's name.");
 const query=name.trim().normalize("NFKC").toLocaleLowerCase("en-US");
 const {data,error}=await db.from("cc_applicants").select("id,full_name,credential_type,status").eq("status","active").limit(1000);
 if(error||!Array.isArray(data)||data.length>=1000)throw fail(503,"Applicant lookup unavailable.");
 const terms=query.split(/\s+/);
 return data.filter(x=>terms.every(t=>String(x.full_name||"").normalize("NFKC").toLocaleLowerCase("en-US").includes(t))).slice(0,12).map(({id,full_name,credential_type})=>({id,full_name,credential_type}));
}
async function downloadFile(file,hosts){
 if(!file||typeof file.file_id!=="string"||!/^file[-_][A-Za-z0-9_-]{5,200}$/.test(file.file_id))throw fail(400,"Select an actual ChatGPT attachment.");
 const url=permittedFileUrl(file.download_url,hosts);
 if(!url)throw fail(400,"The attachment download host is not authorized. Use a supported ChatGPT attachment.");
 const filename=safeDocumentName(file.file_name);
 if(!filename)throw fail(400,"The attachment must have a safe original filename.");
 const extension=filename.toLowerCase().split(".").pop();
 const extensions=["pdf","jpeg","jpg","png","gif","webp","doc","docx","xls","xlsx","txt"];
 if(!extensions.includes(extension))throw fail(400,"Unsupported document type.");
 const res=await fetch(url,{method:"GET",redirect:"error",signal:AbortSignal.timeout(12000)});
 if(!res.ok||!res.body)throw fail(422,"Could not retrieve the original attachment. Select the file again.");
 const length=Number(res.headers.get("content-length")||0);
 if(length>MAX_BYTES)throw fail(413,"Attachment exceeds 20 MB.");
 const reader=res.body.getReader(),chunks=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BYTES)throw fail(413,"Attachment exceeds 20 MB.");chunks.push(Buffer.from(value));}}catch(e){await reader.cancel().catch(()=>{});throw e;}
 if(!total||length&&length!==total)throw fail(422,"Attachment download was incomplete.");
 const bytes=Buffer.concat(chunks,total);
 const declarations={pdf:"application/pdf",jpeg:"image/jpeg",jpg:"image/jpeg",png:"image/png",gif:"image/gif",webp:"image/webp"};
 const declared=declarations[extension]||"application/octet-stream";
 const mediaType=documentMediaType(bytes,declared);
 if(declarations[extension]&&mediaType!==declared)throw fail(422,"Attachment content does not match its file extension.");
 if(["docx","xlsx"].includes(extension)&&!bytes.subarray(0,4).equals(Buffer.from([80,75,3,4])))throw fail(422,"Invalid Office document.");
 if(["doc","xls"].includes(extension)&&!bytes.subarray(0,8).equals(Buffer.from([208,207,17,224,161,177,26,225])))throw fail(422,"Invalid Office document.");
 return {bytes,filename,mediaType};
}
export async function attachDocument(db,staffId,args,config){
 if(!UUID.test(args?.applicant_id||"")||!DOCUMENT_CATEGORIES.includes(args?.category))throw fail(400,"Select an applicant and document category.");
 const {data:a,error:aError}=await db.from("cc_applicants").select("id,full_name,status").eq("id",args.applicant_id).eq("status","active").maybeSingle();
 if(aError||!a)throw fail(404,"Active applicant not found.");
 const {data:bucket,error:bucketError}=await db.storage.getBucket(BUCKET);
 if(bucketError||!bucket||bucket.public!==false)throw fail(503,"Private document storage unavailable.");
 const {bytes,filename,mediaType}=await downloadFile(args.file,config.hosts);
 const digest=createHash("sha256").update(bytes).digest("hex");
 const key=a.id+":"+args.category+":"+digest;
 const sourceQuery=()=>db.from("cc_source_records").select("id,applicant_id,match_status,metadata").eq("source_system","staff").eq("external_form_id","mcp_document").eq("external_record_id",key);
 let {data:source,error:sourceError}=await sourceQuery().maybeSingle();
 if(sourceError)throw fail(503,"Could not check existing document receipt.");
 if(!source){
  const now=new Date().toISOString();
  const {error}=await db.from("cc_source_records").upsert({source_system:"staff",external_form_id:"mcp_document",external_record_id:key,applicant_id:a.id,match_status:"matched",source_created_at:now,metadata:{kind:"manual_documents",form_title:"Staff-supplied document",applicant_name:a.full_name,region:"East",received_date:now.slice(0,10),sha256:digest,staff_id:staffId,category:args.category,filename}},{onConflict:"source_system,external_form_id,external_record_id",ignoreDuplicates:true});
  if(error)throw fail(409,"Document receipt could not be created.");
  const read=await sourceQuery().maybeSingle();source=read.data;if(read.error)throw fail(503,"Document receipt could not be verified.");
 }
 if(!source||source.applicant_id!==a.id||source.match_status!=="matched"||source.metadata?.sha256!==digest||source.metadata?.region!=="East")throw fail(409,"Document receipt does not match the applicant.");
 // The content hash identifies a retry. Never replace unrelated files.
 const path=a.id+"/"+source.id+"/"+digest;
 const {data:current,error:currentError}=await db.from("cc_applicants").select("id").eq("id",a.id).eq("status","active").maybeSingle();
 if(currentError||!current)throw fail(409,"Applicant is no longer active.");
 const {data:existing,error:existingError}=await db.from("cc_native_documents").select("id,filename,storage_path").eq("storage_path",path).maybeSingle();
 if(existingError)throw fail(503,"Document inventory unavailable.");
 if(existing){
  const {data:original,error}=await db.storage.from(BUCKET).download(path);
  if(error||!original||createHash("sha256").update(Buffer.from(await original.arrayBuffer())).digest("hex")!==digest)throw fail(409,"Existing file could not be verified.");
  return {applicant:a.full_name,document_id:existing.id,filename:existing.filename,category:args.category,bytes:bytes.length,already_present:true};
 }
 const {data:stored,error:storeError}=await db.storage.from(BUCKET).upload(path,bytes,{contentType:mediaType,cacheControl:"0",upsert:true});
 if(storeError||stored?.path!==path)throw fail(503,"Private file upload failed.");
 const {data:original,error:verifyError}=await db.storage.from(BUCKET).download(path);
 if(verifyError||!original||createHash("sha256").update(Buffer.from(await original.arrayBuffer())).digest("hex")!==digest)throw fail(503,"Stored bytes could not be verified.");
 const canonicalName=source.metadata.filename;
 const {error:recordError}=await db.from("cc_native_documents").upsert({source_id:source.id,category:args.category,filename:canonicalName,storage_path:path,media_type:mediaType},{onConflict:"source_id,category,filename",ignoreDuplicates:true});
 if(recordError)throw fail(503,"File stored but document index could not be saved. Retry the same attachment.");
 const {data:confirmed,error:confirmError}=await db.from("cc_native_documents").select("id,filename,storage_path").eq("storage_path",path).maybeSingle();
 if(confirmError||!confirmed)throw fail(503,"Document index could not be verified.");
 return {applicant:a.full_name,document_id:confirmed.id,filename:confirmed.filename,category:args.category,bytes:bytes.length,already_present:false};
}
