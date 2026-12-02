import {UPLOAD_FORM_ID,DOCUMENT_GROUPS,safeDocumentUrl} from "./command-center-documents.js";

const TEST_SUBMISSION_ID="6720474255122150301";
const allowedCategories=new Set(DOCUMENT_GROUPS.map(g=>g.key));
export const DRIVE_FOLDER_MIME="application/vnd.google-apps.folder";
export const MAX_DRIVE_FILE_BYTES=20*1024*1024;
export function eligibleDriveSource(source){
 return Boolean(source?.source_system==="jotform"&&source.external_form_id===UPLOAD_FORM_ID&&source.match_status==="matched"&&source.metadata?.region==="East"&&source.cc_applicants?.status==="active"&&source.applicant_id&&/^\d+$/.test(source.external_record_id)&&source.external_record_id!==TEST_SUBMISSION_ID);
}
/** An exact East submission folder, not a name-based applicant lookup. */
export function driveFolderName(source){
 return eligibleDriveSource(source)?source.external_record_id+"East":null;
}
export function uniqueDriveFolder(source,folders){
 const name=driveFolderName(source);
 if(!name)return null;
 const matches=folders.filter(f=>f.name===name&&f.mimeType===DRIVE_FOLDER_MIME&&/^[\w-]+$/.test(f.id));
 return matches.length===1?matches[0]:null;
}
/** Only exact original uploaded filenames, independently verified by Jotform.
 * Do not import the generated submission PDF or duplicate/ambiguous names. */
export function matchDriveDocuments(source,folder,files){
 if(!eligibleDriveSource(source)||folder?.name!==driveFolderName(source))return [];
 const docs=(Array.isArray(source.metadata.documents)?source.metadata.documents:[]).map(d=>{
   const file=safeDocumentUrl(d?.url,source.external_record_id);
   return file&&allowedCategories.has(d.category)?{...file,category:d.category}:null;
 }).filter(Boolean);
 const existing=Array.isArray(source.cc_native_documents)?source.cc_native_documents:[];
 const output=[];
 for(const d of docs){
   if(docs.filter(x=>x.filename===d.filename).length!==1)continue;
   if(existing.some(x=>x.category===d.category&&x.filename===d.filename))continue;
   const matching=files.filter(f=>f.name===d.filename);
   if(matching.length!==1)continue;
   const f=matching[0],size=Number(f.size);
   if(!/^[\w-]+$/.test(f.id)||!Number.isSafeInteger(size)||size<1||size>MAX_DRIVE_FILE_BYTES||f.capabilities?.canDownload!==true||String(f.mimeType||"").startsWith("application/vnd.google-apps."))continue;
   output.push({category:d.category,filename:d.filename,driveId:f.id,size,md5:f.md5Checksum||null,mimeType:f.mimeType||"application/octet-stream"});
 }
 return output;
}
