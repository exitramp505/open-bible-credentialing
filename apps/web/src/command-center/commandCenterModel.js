
export const STAGES = Object.freeze({
  entry: "Getting acquainted", requirements: "Requirements", interview: "Interview",
  regional: "Regional approval", national: "National approval"
});
export const STATUSES = Object.freeze({active:"In process",on_hold:"On hold",completed:"Completed",archived:"Archived"});
export const WAITING = Object.freeze({staff:"Staff action needed",applicant:"Waiting on applicant",third_party:"Waiting on third party",ready:"Ready to advance"});
export const REQUIREMENT_STATUSES = Object.freeze({missing:"Not received",received:"Received",verified:"Complete",waived:"Waived",not_applicable:"Not applicable"});
export const closedRequirement = status => ["verified","waived","not_applicable"].includes(status);
export function dashboardSummary(rows, today) {
  const active = rows.filter(row => row.status === "active");
  const due = row => Boolean(row.follow_up_on && row.follow_up_on <= today);
  const attention = active.filter(row => Boolean(cardNextAction(row)) && (row.waiting_on === "staff" || row.waiting_on === "ready" || due(row)))
    .sort((a,b)=>Number(due(b))-Number(due(a)) || (a.follow_up_on||"9999").localeCompare(b.follow_up_on||"9999") || a.full_name.localeCompare(b.full_name));
  return {active:active.length, attention, due:active.filter(row=>cardNextAction(row)&&due(row)).length,
    ready:active.filter(row=>row.waiting_on==="ready").length,
    waiting:Object.fromEntries(Object.keys(WAITING).map(k=>[k,active.filter(row=>row.waiting_on===k).length])),
    stages:Object.fromEntries(Object.keys(STAGES).map(k=>[k,active.filter(row=>row.stage===k).length]))};
}
export function filterApplicants(rows,{status="active",query="",waiting="",stage=""}={}) {
  const search=query.trim().toLowerCase();
  return rows.filter(row=>(!status||row.status===status)&&(!waiting||row.waiting_on===waiting)&&(!stage||row.stage===stage)&&
    (!search||[row.full_name,row.email,row.district,row.credential_type,row.next_action].some(v=>String(v||"").toLowerCase().includes(search))));
}
export function localDate(now = new Date()) {
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
}

/** Order the actual tracked requirements by workflow, not insertion time.
 * Supplemental requirements stay visible in the profile, not in the core bar. */
export const PROGRESS_GROUPS = [
  {title:"Intake",items:[["getting_acquainted","Acquainted"],["approval","Approval"]]},
  {title:"Requirements",items:[["application","Application"],["application_fee","Fee"],["uploads","Uploads"],["education","Education"],["references","References"],["pathwright","New Minister Orientation"],["doctrine","Doctrine"],["uniquely_you","Uniquely You"],["background_check","Background"]]},
  {title:"Interview",items:[["file_compiled","File"],["interview_requested","Requested"],["interview_date","Interview"]]},
  {title:"Decisions",items:[["board_vote","Board"],["national_committee","National"]]}
];
export const isInitialReview = applicant => applicant.next_action === "Review imported pipeline record";
/** Partial progress is a presentation derived from real matched source records.
 * Never overwrite staff completion/waiver decisions or count a request as a response.
 * Response counts are submissions, not automatically distinct or eligible referees. */
const RESPONSE_KINDS=new Set(["reference_pastor","reference_employer","reference_individual_1","reference_individual_2","reference_denomination"]);
export function referenceProgress(sources=[]){
 const matched=sources.filter(s=>s.match_status==="matched");
 const responses=new Set();
 let requested=false;
 for(const s of matched){
  const kind=s.metadata?.kind;
  if(kind==="reference_request"){requested=true;continue;}
  if(!RESPONSE_KINDS.has(kind))continue;
  const id=s.metadata?.original_jotform_submission_id||s.external_record_id||s.id;
  if(id)responses.add(String(id));
 }
 return {requested,received:responses.size};
}
export function requirementPresentation(row,sources=[]){
 if(!row)return {status:"unknown",detail:""};
 const status=row.status,key=row.requirement_key;
 if(closedRequirement(status))return {status,detail:""};
 if(key==="references"){
  const p=referenceProgress(sources);
  const detail=p.received?p.received+" reference response"+(p.received===1?"":"s")+" received":p.requested?"References requested":"";
  return {status:status==="missing"&&detail?"in_progress":status,detail};
 }
 if(key==="uploads"){
  const categories=new Set(sources.filter(s=>s.match_status==="matched"&&s.metadata?.kind==="uploads").flatMap(s=>Array.isArray(s.metadata.documents)?s.metadata.documents.filter(d=>d&&d.url&&["photos","resume","transcripts","immigration"].includes(d.category)).map(d=>d.category):[]));
  const detail=categories.size?categories.size+" document categor"+(categories.size===1?"y":"ies")+" located":"";
  const partial=categories.size>0&&(!categories.has("photos")||!categories.has("resume"));
  return {status:(status==="missing"&&categories.size>0)||(status==="received"&&partial&&row.source!=="Staff")?"in_progress":status,detail};
 }
 return {status,detail:""};
}
export const progressStatusLabel=item=>item.status==="in_progress"?"In progress":REQUIREMENT_STATUSES[item.status]||"Not configured";
export function progressDescription(item){return [progressStatusLabel(item),item.detail].filter(Boolean).join(" · ");}
export function progressGroups(requirements,sources=[]) {
  const byKey=new Map((requirements||[]).map(r=>[r.requirement_key,r]));
  return PROGRESS_GROUPS.map(group=>({title:group.title,items:group.items.map(([key,shortLabel])=>{
    const saved=byKey.get(key);
    const row=key==="pathwright"&&saved?{...saved,label:"New Minister Orientation"}:saved;
    return {key,shortLabel,requirement:row||null,...requirementPresentation(row,sources)};
  })}));
}
export function suggestedNextAction(requirements) {
  const core=progressGroups(requirements).flatMap(g=>g.items).filter(item=>item.requirement);
  const received=core.find(i=>i.status==="received");
  if(received)return "Review "+received.requirement.label.toLowerCase();
  const missing=core.find(i=>i.status==="missing");
  if(missing)return "Check "+missing.requirement.label.toLowerCase();
  return "Confirm readiness for next stage";
}
const normalizedIdentity = value => String(value??"").trim().replace(/\s+/g," ").toLowerCase();
export function reviewExplanation(source) {
  if(source.match_status==="new_intake")return "Decide whether to begin the credentialing process for this new East-region inquiry.";
  const applicant=source.cc_applicants;
  if(!applicant)return "The suggested applicant could not be loaded. Leave this submission pending until the record is available.";
  const sourceName=normalizedIdentity(source.metadata?.applicant_name),sourceEmail=normalizedIdentity(source.metadata?.applicant_email);
  const sameName=sourceName&&sourceName===normalizedIdentity(applicant.full_name);
  const sameEmail=sourceEmail&&sourceEmail===normalizedIdentity(applicant.email);
  if(!sourceEmail)return sameName?"The names match, but the form has no applicant email. Confirm that the submission refers to this person.":"The submitted name differs from the stored full name, and the form has no applicant email. Confirm the identity before linking.";
  if(!sameEmail)return "The submitted email differs from the saved email. Check the original submission and applicant before linking.";
  if(!sameName)return "The applicant email matches, but the submitted name differs from the saved full name. Confirm that they are the same person.";
  return "Confirm that this submission belongs to the suggested applicant.";
}

/** An initial suggestion is a draft only; no status is changed until staff save. */
export function initialActionDraft(applicant,requirements){
  return isInitialReview(applicant)?"":applicant.next_action||"";
}
export function nextActionPatch(draft){
  const action=String(draft.next_action||"").trim();
  if(!action||action==="Review imported pipeline record")return null;
  return {next_action:action,waiting_on:draft.waiting_on,assigned_to:draft.assigned_to,follow_up_on:draft.follow_up_on};
}
export function contactPatch(draft){
  const full_name=String(draft.full_name||"").trim();
  if(!full_name)return null;
  return {full_name,email:draft.email,phone:draft.phone,district:draft.district,credential_type:draft.credential_type,status:draft.status,stage:draft.stage,notes:draft.notes};
}
/** Refresh concurrency token after one section saves; preserve unsaved edits in the other. */
export function mergeSavedSection(draft,saved,section){
  const fields=section==="action"?["next_action","waiting_on","assigned_to","follow_up_on"]:["full_name","email","phone","district","credential_type","status","stage","notes"];
  return {...draft,...Object.fromEntries(fields.map(key=>[key,saved[key]])),updated_at:saved.updated_at};
}

/** Only real, dated applicant accomplishments count. Never use updated_at,
 * last_seen_at, staff review timestamps, or an imported row's creation date. */
const applicantProgressForms={
  intake:"Getting acquainted submitted", application:"Application submitted",
  uploads:"Documents submitted", reference_request:"References requested",
  doctrine:"Doctrine assessment submitted", beneficiary:"Beneficiary form submitted",
  sit_waiver:"Tithe waiver submitted"
};
const historicalApplicantRequirements={
  getting_acquainted:"Getting acquainted completed",application:"Application completed",
  application_fee:"Application fee paid",uploads:"Documents completed",
  education:"Educational requirements completed",doctrine:"Doctrine assessment completed",
  uniquely_you:"Uniquely You completed",pathwright:"New Minister Orientation completed",
  background_check:"Background check completed"
};
export function validProgressDate(raw,today=localDate()){
  const str=String(raw??"").trim();
  let parts;
  const iso=str.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$)/);
  const us=str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if(iso)parts=[Number(iso[1]),Number(iso[2]),Number(iso[3])];
  else if(us)parts=[Number(us[3]),Number(us[1]),Number(us[2])];
  else return null;
  const [year,month,day]=parts;
  if(year<1900||month<1||month>12||day<1||day>31)return null;
  const d=new Date(Date.UTC(year,month-1,day));
  if(d.getUTCFullYear()!==year||d.getUTCMonth()!==month-1||d.getUTCDate()!==day)return null;
  const date=[year,String(month).padStart(2,"0"),String(day).padStart(2,"0")].join("-");
  return date<=today?date:null;
}
export function latestApplicantProgress(applicant,today=localDate()){
  const candidates=[];
  for(const r of applicant.cc_requirements||[]){
    const event=historicalApplicantRequirements[r.requirement_key];
    const prefix="Original pipeline value: ";
    if(!event||r.status!=="verified"||!String(r.evidence_note||"").startsWith(prefix))continue;
    const date=validProgressDate(r.evidence_note.slice(prefix.length),today);
    if(date)candidates.push({date,label:event});
  }
  for(const s of applicant.cc_source_records||[]){
    const event=applicantProgressForms[s.metadata?.kind];
    if(s.match_status!=="matched"||!event)continue;
    const date=validProgressDate(s.metadata?.source_date,today)||validProgressDate(s.source_created_at,today);
    if(date)candidates.push({date,label:event});
  }
  return candidates.sort((a,b)=>b.date.localeCompare(a.date))[0]||null;
}
export function cardNextAction(applicant){
  if(isInitialReview(applicant)||!String(applicant.next_action||"").trim())return null;
  return {text:applicant.next_action,owner:WAITING[applicant.waiting_on]||null,followUp:applicant.follow_up_on||null};
}

/** Same requirement order and statuses as the cards, with compact cell labels. */
const compactLabels={getting_acquainted:"Acquainted",application_fee:"Fee",uniquely_you:"Uniquely You",background_check:"Background",interview_requested:"Requested",interview_date:"Interview",national_committee:"National"};
export function pipelineGroups(requirements,sources=[]){
  return progressGroups(requirements,sources).map(group=>({...group,items:group.items.map(item=>({...item,heading:compactLabels[item.key]||item.shortLabel}))}));
}
export function pipelineCellSymbol(status){
  return ({verified:"✓",received:"•",in_progress:"◐",missing:"–",waived:"N/A",not_applicable:"N/A",unknown:"?"})[status]||"?";
}

/** Sorting uses original process dates, not the date a record was imported. */
export const APPLICANT_SORTS=Object.freeze({
 surname_asc:"Last name: A–Z",surname_desc:"Last name: Z–A",
 first_asc:"First name: A–Z",first_desc:"First name: Z–A",
 started_desc:"Started: newest first",started_asc:"Started: oldest first",
 progress_desc:"Last progress: most recent",progress_asc:"Last progress: least recent"
});
export const DEFAULT_APPLICANT_SORT="surname_asc";
export const validApplicantSort=value=>Object.hasOwn(APPLICANT_SORTS,value)?value:DEFAULT_APPLICANT_SORT;
const nameCollator=new Intl.Collator("en-US",{sensitivity:"base",numeric:true});
function applicantNameParts(raw){
 const name=String(raw??"").trim().replace(/\s+/g," ");
 const suffix=/^(?:jr\.?|sr\.?|ii|iii|iv|v|vi)$/i;
 const withoutSuffix=parts=>{const p=parts.filter(Boolean);while(p.length>1&&suffix.test(p[p.length-1]))p.pop();return p;};
 if(name.includes(",")){
  const pieces=name.split(",").map(p=>p.trim());
  if(pieces[1]&&!suffix.test(pieces[1]))return {last:pieces[0],first:withoutSuffix(pieces[1].split(" ")).join(" ")};
 }
 const words=withoutSuffix(name.replace(/,/g," ").split(/\s+/));
 if(words.length<=1)return {last:words[0]||"",first:words[0]||""};
 let start=words.length-1;
 while(start>1&&/^(?:da|de|del|della|der|di|du|la|le|van|von|den|ter|ten)$/i.test(words[start-1]))start--;
 return {last:words.slice(start).join(" "),first:words.slice(0,start).join(" ")};
}
export function applicantStartedDate(applicant,today=localDate()){
 const dates=[];
 for(const r of applicant.cc_requirements||[]){
  const prefix="Original pipeline value: ";
  if(r.requirement_key!=="getting_acquainted"||r.status!=="verified"||!String(r.evidence_note||"").startsWith(prefix))continue;
  const date=validProgressDate(r.evidence_note.slice(prefix.length),today);
  if(date)dates.push(date);
 }
 for(const s of applicant.cc_source_records||[]){
  if(s.match_status!=="matched"||s.metadata?.kind!=="intake")continue;
  const date=validProgressDate(s.metadata?.source_date,today)||validProgressDate(s.source_created_at,today);
  if(date)dates.push(date);
 }
 return dates.sort()[0]||null;
}
export function sortApplicants(rows,sort=DEFAULT_APPLICANT_SORT,today=localDate()){
 const order=validApplicantSort(sort);
 const direction=order.endsWith("_desc")?-1:1;
 const decorated=rows.map(row=>({row,name:applicantNameParts(row.full_name),date:order.startsWith("started")?applicantStartedDate(row,today):order.startsWith("progress")?latestApplicantProgress(row,today)?.date||null:null}));
 const names=(a,b)=>nameCollator.compare(a.name.last,b.name.last)||nameCollator.compare(a.name.first,b.name.first)||nameCollator.compare(String(a.row.id||""),String(b.row.id||""));
 return decorated.sort((a,b)=>{
  if(order.startsWith("started")||order.startsWith("progress")){
   if(!a.date||!b.date)return a.date?-1:b.date?1:names(a,b);
   return direction*a.date.localeCompare(b.date)||names(a,b);
  }
  if(order.startsWith("first"))return direction*(nameCollator.compare(a.name.first,b.name.first)||nameCollator.compare(a.name.last,b.name.last))||names(a,b);
  return direction*names(a,b);
 }).map(item=>item.row);
}

/** Only actual unresolved identity checks for active applicant records should
 * create an applicant-specific review control. Routine receipts are not tasks. */
export function pendingSubmissionReviews(applicant,sources=applicant?.cc_source_records||[]){
 if(!applicant||applicant.status!=="active")return [];
 return (sources||[]).filter(s=>s?.match_status==="needs_review"&&typeof s.id==="string"&&s.id.length>0);
}
