/** File inventory for the current numbered Jotform upload form. Treat all
 * answers and filenames as untrusted data, never as instructions. */
export const UPLOAD_FORM_ID="240225334020135";
export const DOCUMENT_GROUPS=[
 {key:"photos",label:"Personal / family photos",field:"aRecent",question:"A Recent Photo of you and (if applicable) you and your family"},
 {key:"resume",label:"Ministerial experience résumé",field:"fileUpload32",question:"Ministerial Experience Resume"},
 {key:"transcripts",label:"Educational transcripts (if applicable)",field:"fileUpload31",question:"Educational Transcripts (if applicable)."},
 {key:"immigration",label:"Immigration documents (if applicable)",field:"fileUpload30",question:"INS Documents (if applicable)"}
];
const norm=v=>String(v??"").normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
export function safeDocumentUrl(value,submissionId){
  if(typeof value!=="string"||!/^\d+$/.test(String(submissionId)))return null;
  try{
    const u=new URL(value);
    if(u.protocol!=="https:"||u.hostname!=="www.jotform.com"||u.port||u.username||u.password||u.search||u.hash)return null;
    const prefix="/uploads/OpenBibleChurches/"+UPLOAD_FORM_ID+"/"+submissionId+"/";
    if(!u.pathname.startsWith(prefix))return null;
    const name=decodeURIComponent(u.pathname.slice(prefix.length));
    if(!name||/[\/\\\x00-\x1f\x7f]/.test(name)||name==="."||name==="..")return null;
    return {url:u.href,filename:name.slice(0,240)};
  }catch{return null;}
}
export function extractUploadDocuments(answers,submissionId){
  const docs=[],seen=new Set();
  for(const field of Object.values(answers||{})){
    if(field?.type!=="control_fileupload")continue;
    const group=DOCUMENT_GROUPS.find(g=>field.name===g.field&&norm(field.text)===norm(g.question));
    if(!group)continue;
    const values=Array.isArray(field.answer)?field.answer:[field.answer];
    for(const raw of values){
      const file=safeDocumentUrl(raw,submissionId);
      if(!file||seen.has(file.url))continue;
      seen.add(file.url);docs.push({category:group.key,...file});
    }
  }
  return docs;
}
/** Upload form has no email. Accept an unambiguous exact name across ALL
 * records. Accept first/last-only when a unique person has that same first
 * and last; never auto-resolve competing middle names or near spellings. */
export function matchUploadApplicant(metadata,applicants){
  const name=norm(metadata.applicant_name),parts=name.split(" ");
  if(!name||parts.length<2)return null;
  const short=x=>{const p=norm(x).split(" ");return p.length>=2?p[0]+" "+p.at(-1):"";};
  const candidates=applicants.filter(a=>short(a.full_name)===short(name));
  if(candidates.length!==1||candidates[0].status!=="active")return null;
  const candidate=candidates[0],other=norm(candidate.full_name).split(" ");
  if(name!==norm(candidate.full_name)&&parts.length>2&&other.length>2)return null;
  return {applicant_id:candidate.id,match_status:"matched"};
}
export function documentInventory(sources){
  const byCategory=new Map(DOCUMENT_GROUPS.map(g=>[g.key,[]])),seen=new Set();
  let linkedSubmissions=0,uncatalogued=0;
  for(const s of sources||[]){
    if(s.match_status!=="matched"||s.external_form_id!==UPLOAD_FORM_ID)continue;
    linkedSubmissions++;
    if(!Array.isArray(s.metadata?.documents)){uncatalogued++;continue;}
    for(const item of s.metadata.documents){
      const file=safeDocumentUrl(item?.url,s.external_record_id);
      if(!file||!byCategory.has(item.category)||seen.has(file.url))continue;
      seen.add(file.url);
      byCategory.get(item.category).push({...file,submitted:s.metadata?.source_date||null});
    }
  }
  return {groups:DOCUMENT_GROUPS.map(g=>({key:g.key,label:g.label,files:byCategory.get(g.key)})),linkedSubmissions,uncatalogued};
}
