import {createSign,createHash} from "node:crypto";
import {UPLOAD_FORM_ID} from "../../packages/shared/command-center-documents.js";
import {DRIVE_FOLDER_MIME,eligibleDriveSource,uniqueDriveFolder,matchDriveDocuments,MAX_DRIVE_FILE_BYTES} from "../../packages/shared/command-center-drive.js";

const TOKEN_URL="https://oauth2.googleapis.com/token";
const DRIVE_API="https://www.googleapis.com/drive/v3/files";
const BUCKET="cc-private-documents";
const enc=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
function configuration(){
 const folder=process.env.CC_DRIVE_UPLOAD_FOLDER_ID;
 const raw=process.env.CC_DRIVE_SERVICE_ACCOUNT_JSON;
 if(!folder||!raw)return null;
 if(!/^[\w-]+$/.test(folder))throw Error("Invalid Drive folder configuration");
 let key;try{key=JSON.parse(raw);}catch{throw Error("Invalid Drive credentials");}
 if(key.type!=="service_account"||!key.client_email?.endsWith(".gserviceaccount.com")||!key.private_key)throw Error("Invalid Drive credentials");
 return {folder,key};
}
export async function driveAccessToken(key){
 const now=Math.floor(Date.now()/1000);
 const header=enc({alg:"RS256",typ:"JWT"});
 const payload=enc({iss:key.client_email,scope:"https://www.googleapis.com/auth/drive.readonly",aud:TOKEN_URL,iat:now,exp:now+3600});
 const unsigned=header+"."+payload;
 const signer=createSign("RSA-SHA256");signer.update(unsigned);signer.end();
 const jwt=unsigned+"."+signer.sign(key.private_key,"base64url");
 const response=await fetch(TOKEN_URL,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:jwt}),signal:AbortSignal.timeout(8000),redirect:"error"});
 if(!response.ok)throw Error("Drive authorization failed");
 const result=await response.json();
 if(typeof result.access_token!=="string")throw Error("Drive authorization failed");
 return result.access_token;
}
async function listDriveChildren(token,parent,foldersOnly=false){
 if(!/^[\w-]+$/.test(parent))throw Error("Invalid Drive folder");
 const items=[];let pageToken;
 for(let page=0;page<20;page++){
   const url=new URL(DRIVE_API);
   url.searchParams.set("q","trashed = false and '"+parent+"' in parents"+(foldersOnly?" and mimeType = '"+DRIVE_FOLDER_MIME+"'":""));
   url.searchParams.set("fields","nextPageToken,incompleteSearch,files(id,name,mimeType,size,md5Checksum,capabilities(canDownload))");
   url.searchParams.set("pageSize","100");
   url.searchParams.set("supportsAllDrives","true");url.searchParams.set("includeItemsFromAllDrives","true");
   if(pageToken)url.searchParams.set("pageToken",pageToken);
   const response=await fetch(url,{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(8000),redirect:"error"});
   if(!response.ok)throw Error("Drive folder could not be listed");
   const result=await response.json();
   if(result.incompleteSearch||!Array.isArray(result.files))throw Error("Drive listing incomplete");
   items.push(...result.files);pageToken=result.nextPageToken;
   if(!pageToken)return items;
 }
 throw Error("Drive folder exceeds safe listing limit");
}
async function downloadDriveFile(token,file){
 const response=await fetch(DRIVE_API+"/"+encodeURIComponent(file.driveId)+"?alt=media&supportsAllDrives=true",{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(12000),redirect:"error"});
 if(!response.ok||!response.body)throw Error("Drive download failed");
 const reader=response.body.getReader(),chunks=[];let total=0;
 try{
   for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;
     if(total>MAX_DRIVE_FILE_BYTES||total>file.size)throw Error("Drive file size changed");
     chunks.push(Buffer.from(value));
   }
 }catch(e){await reader.cancel().catch(()=>{});throw e;}
 const bytes=Buffer.concat(chunks,total);
 if(bytes.length!==file.size)throw Error("Drive file size mismatch");
 if(file.md5&&createHash("md5").update(bytes).digest("hex")!==String(file.md5).toLowerCase())throw Error("Drive file checksum mismatch");
 return bytes;
}
/** Inline previews are limited to recognized PDF/image signatures. Other
 * originals remain downloadable but are never served as executable HTML. */
export function documentMediaType(bytes,declared){
 if(declared==="application/pdf"&&bytes.subarray(0,1024).includes(Buffer.from("%PDF-")))return declared;
 if(declared==="image/jpeg"&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return declared;
 if(declared==="image/png"&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return declared;
 if(declared==="image/gif"&&/^GIF8[79]a$/.test(bytes.subarray(0,6).toString("ascii")))return declared;
 if(declared==="image/webp"&&bytes.subarray(0,4).toString("ascii")==="RIFF"&&bytes.subarray(8,12).toString("ascii")==="WEBP")return declared;
 return "application/octet-stream";
}
const sourceFields="id,applicant_id,source_system,external_form_id,external_record_id,match_status,metadata,cc_applicants!inner(status),cc_native_documents(category,filename)";
export async function reconcileDriveDocuments(db){
 const config=configuration();
 if(!config)return {configured:false,imported:0,failed:0};
 const {data:bucket,error:bucketError}=await db.storage.getBucket(BUCKET);
 if(bucketError||!bucket||bucket.public!==false)throw Error("Private document storage unavailable");
 const {data:rows,error}=await db.from("cc_source_records").select(sourceFields).eq("source_system","jotform").eq("external_form_id",UPLOAD_FORM_ID).eq("match_status","matched").eq("cc_applicants.status","active").limit(1000);
 if(error||!Array.isArray(rows)||rows.length>=1000)throw Error("Source inventory incomplete");
 const sources=rows.filter(eligibleDriveSource);
 if(!sources.length)return {configured:true,imported:0,failed:0};
 const started=Date.now(),token=await driveAccessToken(config.key),folders=await listDriveChildren(token,config.folder,true);
 let imported=0,failed=0,attempted=0;
 for(const source of sources){
   if(Date.now()-started>18000||attempted>=5)break;
   const folder=uniqueDriveFolder(source,folders);
   if(!folder)continue;
   let files;try{files=await listDriveChildren(token,folder.id);}catch{failed++;continue;}
   for(const file of matchDriveDocuments(source,folder,files)){
     if(Date.now()-started>18000||attempted>=5)break;
     attempted++;
     try{
       const bytes=await downloadDriveFile(token,file);
       // Re-read eligibility before storing actual bytes; never attach to a
       // paused/archived/reassigned source or overwrite a recorded file.
       const {data:current,error:readError}=await db.from("cc_source_records").select(sourceFields).eq("id",source.id).maybeSingle();
       if(readError||!eligibleDriveSource(current)||current.applicant_id!==source.applicant_id)throw Error("Source changed");
       if(current.cc_native_documents?.some(x=>x.category===file.category&&x.filename===file.filename))continue;
       if(!matchDriveDocuments(current,folder,files).some(x=>x.driveId===file.driveId&&x.category===file.category&&x.filename===file.filename))throw Error("Source file changed");
       const digest=createHash("sha256").update(file.category+"\0"+file.filename+"\0").update(bytes).digest("hex");
       const storagePath=source.applicant_id+"/"+source.id+"/"+digest;
       const mediaType=documentMediaType(bytes,file.mimeType);
       const {data:stored,error:storeError}=await db.storage.from(BUCKET).upload(storagePath,bytes,{contentType:mediaType,cacheControl:"0",upsert:true});
       if(storeError||stored?.path!==storagePath)throw Error("File storage failed");
       const {error:recordError}=await db.from("cc_native_documents").upsert({source_id:source.id,category:file.category,filename:file.filename,storage_path:storagePath,media_type:mediaType},{onConflict:"source_id,category,filename",ignoreDuplicates:true});
       if(recordError)throw Error("File record could not be saved");
       const {data:confirmed,error:confirmError}=await db.from("cc_native_documents").select("storage_path").eq("source_id",source.id).eq("category",file.category).eq("filename",file.filename).maybeSingle();
       if(confirmError||confirmed?.storage_path!==storagePath)throw Error("File record verification failed");
       imported++;
     }catch{failed++;}
   }
 }
 return {configured:true,imported,failed,attempted};
}
