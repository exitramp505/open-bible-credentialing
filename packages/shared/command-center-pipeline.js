
/** Import the current Credentialing Pipeline tab without copying PII into source control. */
export const PIPELINE_COLUMNS=Object.freeze([
 ["Get Acquainted","getting_acquainted","Getting Acquainted"],["Approval","approval","Approval"],
 ["Application Completed","application","Application"],["Application Fee","application_fee","Application fee"],
 ["Uploads","uploads","Uploads"],["Educational Requirements","education","Educational requirements"],
 ["References","references","References"],["Doctrinal Assessment","doctrine","Doctrinal assessment"],
 ["Uniquely You","uniquely_you","Uniquely You"],["Background Check","background_check","Background check"],
 ["File Complied","file_compiled","File compiled"],["D.D. Interview Requested","interview_requested","D.D. interview requested"],
 ["Interview Date","interview_date","Interview date"],["Board Vote","board_vote","Board vote"],["National Committee","national_committee","National committee"]
]);
const clean=v=>String(v??"").trim();
const normal=v=>clean(v).normalize("NFKC").replace(/\s+/g," ").toLowerCase();
export function parseTabular(text){
  if(typeof text!=="string"||text.length>300000)throw new Error("Paste no more than 250 applicants at once.");
  const rows=[];let row=[],cell="",quoted=false;
  const input=text.replace(/^\uFEFF/,"").replace(/\r\n/g,"\n").replace(/\r/g,"\n");
  for(let i=0;i<input.length;i++){const c=input[i];
    if(quoted){if(c==='"'){if(input[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=c;}
    else if(c==='"'&&cell==="")quoted=true;
    else if(c==="\t"){row.push(cell);cell="";}
    else if(c==="\n"){row.push(cell);if(row.some(v=>clean(v)))rows.push(row);row=[];cell="";}
    else cell+=c;
  }
  if(quoted)throw new Error("The pasted data contains an unfinished quoted cell.");
  row.push(cell);if(row.some(v=>clean(v)))rows.push(row);
  return rows;
}
function isDate(value){
  const m=value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if(m){const y=Number(m[3])+(m[3].length===2?2000:0);const d=new Date(Date.UTC(y,Number(m[1])-1,Number(m[2])));return d.getUTCFullYear()===y&&d.getUTCMonth()===Number(m[1])-1&&d.getUTCDate()===Number(m[2]);}
  if(/^\d{4}-\d{2}-\d{2}$/.test(value)){const d=new Date(value+"T00:00:00Z");return !Number.isNaN(+d)&&d.toISOString().slice(0,10)===value;}
  return false;
}
export function importRequirementStatus(key,value){
  const v=normal(value);
  if(!v)return "missing";
  if(["n/a","not applicable"].includes(v))return "not_applicable";
  if(["waived"].includes(v))return "waived";
  if(["received","submitted","requested","scheduled","in progress"].includes(v))return "received";
  if(["completed","complete","done"].includes(v))return "verified";
  if((key==="application_fee"||key==="interview_requested")&&["true","yes","paid"].includes(v))return "verified";
  if(["approval","board_vote","national_committee"].includes(key)&&v==="approved")return "verified";
  if(["getting_acquainted","approval","application"].includes(key)&&isDate(v))return "verified";
  if(key==="interview_date"&&isDate(v))return "received";
  // Keep scores, counts, free text and ambiguous statuses as notes; don't infer completion.
  return "missing";
}

/** Only the active East pipeline tab is an authorized roster. Fail the whole
 * snapshot on ambiguity rather than silently dropping or merging a person. */
export function parseActiveRoster(grid){
  if(!Array.isArray(grid)||!Array.isArray(grid[0]))throw new Error("Pipeline header is missing.");
  const headers=grid[0].map(normal);
  const required=["Name","Status","License Type","Email","Phone number",...PIPELINE_COLUMNS.map(c=>c[0])];
  for(const label of required)if(headers.filter(x=>x===normal(label)).length!==1)throw new Error("Pipeline column missing or duplicated: "+label+".");
  const get=(row,label)=>clean(row[headers.indexOf(normal(label))]);
  const names=new Set(),emails=new Set(),rows=[];
  for(const [index,row] of grid.slice(1).entries()){
    if(!Array.isArray(row))throw new Error("Invalid pipeline row.");
    if(normal(get(row,"Status"))!=="active")continue;
    const name=get(row,"Name"),email=get(row,"Email").toLowerCase();
    if(!name)throw new Error("Active pipeline row "+(index+2)+" has no name.");
    if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error("Active pipeline row "+(index+2)+" has an invalid email.");
    if(names.has(normal(name))||(email&&emails.has(normal(email))))throw new Error("Duplicate identity in active pipeline row "+(index+2)+". Review the spreadsheet before syncing.");
    names.add(normal(name));if(email)emails.add(normal(email));
    rows.push({full_name:name,email:email||null,phone:get(row,"Phone number")||null,credential_type:get(row,"License Type")||null,
      requirements:PIPELINE_COLUMNS.map(([header,key,label])=>{const raw=get(row,header);return {requirement_key:key,label,status:importRequirementStatus(key,raw),evidence_note:raw?("Original pipeline value: "+raw):""};})});
  }
  // Empty or truncated snapshots must not deactivate everyone.
  if(!rows.length||rows.length>250)throw new Error("Expected 1 to 250 active applicants. Review the pipeline before syncing.");
  return rows;
}
