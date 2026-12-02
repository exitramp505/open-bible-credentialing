
export const STAGES = Object.freeze({
  entry: "Getting acquainted", requirements: "Requirements", interview: "Interview",
  regional: "Regional approval", national: "National approval"
});
export const STATUSES = Object.freeze({active:"In process",on_hold:"On hold",completed:"Completed",archived:"Archived"});
export const WAITING = Object.freeze({staff:"Our office",applicant:"Applicant",third_party:"Third party",ready:"Ready to advance"});
export const REQUIREMENT_STATUSES = Object.freeze({missing:"Not received",received:"Received",verified:"Complete",waived:"Waived",not_applicable:"Not applicable"});
export const closedRequirement = status => ["verified","waived","not_applicable"].includes(status);
export function dashboardSummary(rows, today) {
  const active = rows.filter(row => row.status === "active");
  const due = row => Boolean(row.follow_up_on && row.follow_up_on <= today);
  const attention = active.filter(row => row.waiting_on === "staff" || row.waiting_on === "ready" || due(row))
    .sort((a,b)=>Number(due(b))-Number(due(a)) || (a.follow_up_on||"9999").localeCompare(b.follow_up_on||"9999") || a.full_name.localeCompare(b.full_name));
  return {active:active.length, attention, due:active.filter(due).length,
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
  {title:"Requirements",items:[["application","Application"],["application_fee","Fee"],["uploads","Uploads"],["education","Education"],["references","References"],["doctrine","Doctrine"],["uniquely_you","Uniquely You"],["background_check","Background"],["pathwright","Pathwright"]]},
  {title:"Interview",items:[["file_compiled","File"],["interview_requested","Requested"],["interview_date","Interview"]]},
  {title:"Decisions",items:[["board_vote","Board"],["national_committee","National"]]}
];
export const isInitialReview = applicant => applicant.next_action === "Review imported pipeline record";
export function progressGroups(requirements) {
  const byKey=new Map((requirements||[]).map(r=>[r.requirement_key,r]));
  return PROGRESS_GROUPS.map(group=>({title:group.title,items:group.items.map(([key,shortLabel])=>{
    const row=byKey.get(key);
    return {key,shortLabel,requirement:row||null,status:row?.status||"unknown"};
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
