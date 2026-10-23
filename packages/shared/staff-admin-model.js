/**
 * Administrative presentation rules. These are display-only; authorization and
 * credential progression remain enforced on the server.
 */

export const STAFF_PHASE_KEYS=["entry","requirements","interview","regional","national"];

export function adminPhaseIndex(state) {
  if(["draft_intake","awaiting_routing","awaiting_district_review","awaiting_red_review","red_exception_review","invited"].includes(state))return 0;
  if(["active_pathway","awaiting_staff_review","background_check"].includes(state))return 1;
  if(["ready_for_interview","interview_scheduled"].includes(state))return 2;
  if(state==="awaiting_regional_board")return 3;
  return 4;
}

/** Avoid substring tests: "Incomplete" must never look "Complete". */
export function adminTaskStatusTone(status) {
  const value=String(status||"").trim().toLowerCase();
  if(value==="not required"||value==="not applicable"||value==="none"||value==="no active case")return "not-required";
  if(value==="complete"||value==="completed"||value==="verified"||value==="credentialed"||
    value==="frozen"||value==="approved"||value==="approved / recorded"||
    value==="regional handoff complete"||value==="result recorded"||value==="submitted to national")return "complete";
  if(value==="incomplete"||value==="not started"||value==="waiting"||value==="awaiting submission"||
    value==="awaiting payment"||value==="not requested"||value==="pending"||value==="loading")return "waiting";
  if(value.startsWith("action required")||value.startsWith("action may be required")||
    value.startsWith("follow-up")||value.startsWith("needs ")||value.startsWith("flagged")||
    value.startsWith("ready to schedule")||value.startsWith("payment reported")||
    value.startsWith("review required")||value.startsWith("awaiting staff review"))return "attention";
  if(value.startsWith("external")||value.startsWith("tracked outside")||value.startsWith("manual")||
    value.startsWith("verify externally"))return "manual";
  if(value==="submitted"||value.startsWith("submitted ")||value.startsWith("submitted ·")||
    value.startsWith("received")||value.startsWith("in progress")||value.startsWith("under review")||
    value.startsWith("review")||value.startsWith("scheduled")||value.startsWith("requested")||
    value.startsWith("awaiting grading")||value.startsWith("grading in progress"))return "active";
  return "waiting";
}

export const REQUIREMENT_GROUPS=[
  {key:"application",label:"Application & documents",hint:"Submitted forms, payment, uploaded files, and education",
    steps:["application","fee","uploads","education"]},
  {key:"assessment",label:"Assessments & reviews",hint:"References, doctrine, background, and conditional reviews",
    steps:["references","doctrine","background","sit","dr"]},
  {key:"learning",label:"Learning & orientation",hint:"Pathway introduction, statements, orientation, and profile",
    steps:["pathways-intro","our-statements","orientation","regional-orientation","uniquely-you"]}
];

export function requirementGroupForStep(step) {
  return REQUIREMENT_GROUPS.find(x=>x.steps.includes(step))?.key||null;
}

/** Multiple actionable issues can coexist. Never conflate submitted with verified. */
export function staffApplicantAttention(row,references=[],primary=null,externalVerifications=[]) {
  const items=[];
  const add=(key,step,title,detail,owner="Regional staff")=>{
    if(!items.some(x=>x.key===key))items.push({key,step,title,detail,owner});
  };
  if(["awaiting_grading","grading_in_progress"].includes(row.doctrineStatus))
    add("doctrine","doctrine","Doctrine essays await grading","Open the submitted essays and complete scoring","Doctrinal reviewer");
  if(row.doctrineStatus==="referred_to_red")
    add("doctrine-red","doctrine","Doctrine requires RED review","A doctrinal decision is outstanding","Regional Executive Director");
  const flagged=references.filter(r=>r.status==="submitted"&&r.flags&&Object.values(r.flags).some(Boolean));
  if(flagged.length)add("reference-flags","references",flagged.length+" reference"+(flagged.length===1?" needs":"s need")+" attention",
    "Review the concerns in the confidential responses","Authorized credentialing staff");
  const pending=references.filter(r=>["queued","sent","delivered","opened","expired","delivery_failed"].includes(r.status));
  if(pending.length)add("reference-pending","references",pending.length+" reference"+(pending.length===1?" is":"s are")+" outstanding",
    "Waiting for requested references","Applicant / references");
  if(row.sitWaiverStatus==="submitted")
    add("sit","sit","SIT waiver needs a decision","Submitted waiver awaiting staff review","Regional Executive Director");
  if(["report_received","follow_up_required","applicant_reported_complete","under_review"].includes(row.backgroundStatus))
    add("background","background","Background check needs review","Restricted details remain in the authorized review panel","Regional staff");
  if(Number(row.drOpenCount)>0)
    add("dr","dr","Conditional D&R review is open","Handle separately from the credential vote","Authorized regional staff");
  if(row.hasOpenException)add("exception","red-intake","Regional exception is open","Regional review may be required","Regional Executive Director");
  for(const record of externalVerifications){
    if(record.status!=="needs_follow_up")continue;
    const labels={"pathways-intro":"Pathway introduction","education":"Educational requirements","orientation":"New Ministers Orientation",
      "regional-orientation":"Regional orientation","uniquely-you":"Uniquely You profile",
      "application":"Ministerial application","uploads":"Applicant uploads"};
    add("external-"+record.key,record.key,(labels[record.key]||"External requirement")+" needs follow-up",
      "Staff recorded a follow-up concern","Regional credentialing staff");
  }
  if(primary&&primary.attention!=="complete"&&primary.attention!=="closed"&&!items.some(x=>x.step===primary.step))
    add("next",primary.step,primary.label,"Current next step",primary.owner);
  return items;
}
