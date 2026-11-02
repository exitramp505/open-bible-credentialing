import {referenceAttentionState} from './reference-review.js';

/**
 * Administrative presentation rules. These are display-only; authorization and
 * credential progression remain enforced on the server.
 */

export const STAFF_PHASE_KEYS=["entry","requirements","interview","regional","national"];

/** Progress badges describe existing recorded workflow, not a new approval. */
export function adminPhaseVisualState(phaseKey,workflowState,entryRequirementsComplete=false) {
  const index=STAFF_PHASE_KEYS.indexOf(phaseKey);
  if(index<0)return "upcoming";
  if(["declined","withdrawn","archived"].includes(workflowState))return "upcoming";
  if(workflowState==="credentialed")return "complete";
  if(index===0&&entryRequirementsComplete)return "complete";
  const activeIndex=adminPhaseIndex(workflowState);
  return index<activeIndex?"complete":index===activeIndex?"current":"upcoming";
}

/** A collapsed requirement group is green only if every tracked requirement
 * has an explicit completed/waived outcome. Missing data stays incomplete. */
export function adminRequirementGroupVisualState(statusTones,phaseAlreadyComplete=false){
  if(!Array.isArray(statusTones)||!statusTones.length)return phaseAlreadyComplete?"complete":"upcoming";
  const satisfied=tone=>tone==="complete"||tone==="not-required";
  // Do not keep a green section badge after a reviewer reopens a requirement.
  if(phaseAlreadyComplete&&!statusTones.some(tone=>tone==="attention"||tone==="active"))
    return "complete";
  if(statusTones.every(satisfied))return "complete";
  if(statusTones.some(tone=>satisfied(tone)||tone==="attention"||tone==="active"))
    return "current";
  return "upcoming";
}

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
    value==="regional handoff complete"||value==="result recorded"||value==="submitted to national"||
    value==="received & reviewed")return "complete";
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

/** Only steps with a real review, contact or verification workspace can appear in
 * the action list. Unimplemented future milestones stay in the timeline. */
export const ACTIONABLE_STAFF_STEPS=new Set([
  "routing","district-review","red-intake","doctrine","sit","background",
  "packet","schedule","interview","interview-report"
]);

export const EXTERNAL_ACTION_STEPS=new Set([
  "application","uploads","education","pathways-intro","orientation",
  "regional-orientation","uniquely-you"
]);

const DR_FINISHED=new Set(["resolved_approved","cancelled"]);
const DR_CASE_ACTION={
  required:"Assign interviewer",
  awaiting_assignment:"Assign interviewer",
  interview_assigned:"Complete interview",
  interview_in_progress:"Finish interview",
  clarification_requested:"Complete requested clarification",
  awaiting_red_review:"RED recommendation needed",
  board_ready:"Record separate D&R Board vote",
  board_scheduled:"Record separate D&R Board vote",
  regional_action_complete:"Complete remaining D&R action",
  additional_action_required:"RED/Board follow-up required",
  resolved_not_approved:"Board did not approve — leadership follow-up"
};

/** Short, actionable status for D&R. Avoid showing the same prior-marriage
 * exception twice or suggesting that a Board vote is an interview step. */
export function drAttentionSummary(row,cases=null) {
  const known=Array.isArray(cases);
  const active=known?cases.filter(item=>!DR_FINISHED.has(item.status)):[];
  const count=known?active.length:Number(row.drOpenCount||0);
  if(!count)return null;
  if(!known)return {
    step:"dr",title:count+" D&R case"+(count===1?" needs":"s need")+" review",
    detail:"Open the assigned interview and RED/Board review to see the next action.",
    owner:"Assigned interviewer / RED"
  };
  const boardOnly=active.every(item=>["board_ready","board_scheduled"].includes(item.status));
  const blocked=active.some(item=>item.status==="resolved_not_approved");
  const description=active.map(item=>
    (item.subjectType==="spouse"?"Spouse":"Applicant")+": "+
    (DR_CASE_ACTION[item.status]||"Review case status")
  ).join(" · ");
  return {
    step:boardOnly||blocked&&active.length===1?"dr-board":"dr",
    title:blocked?"D&R decision requires leadership follow-up":
      count+" D&R case"+(count===1?" needs":"s need")+" action",
    detail:description,
    owner:boardOnly?"RED / Regional Board":blocked?"Regional Executive Director":"Assigned interviewer / RED"
  };
}

/**
 * Multiple actionable issues can coexist, but completed reviews, passive
 * waiting, duplicated exceptions, and generic placeholders must not be shown
 * as unresolved staff work.
 *
 * extras.drCases may be null when the viewer cannot access confidential D&R
 * detail, in which case the queue's aggregate count is used safely instead.
 */
export function staffApplicantAttention(row,references=[],primary=null,externalVerifications=[],extras={}) {
  const items=[];
  const add=(key,step,title,detail,owner="Regional staff")=>{
    if(!items.some(item=>item.key===key))
      items.push({key,step,title,detail,owner});
  };
  if(["declined","withdrawn","archived","credentialed"].includes(row.workflowState))return items;

  if(["awaiting_grading","grading_in_progress"].includes(row.doctrineStatus))
    add("doctrine","doctrine","Doctrine essays need grading",
      "Score each essay, then select Finalize doctrine grading.","Doctrinal reviewer");
  if(row.doctrineStatus==="referred_to_red")
    add("doctrine-red","doctrine","Doctrine decision requires RED review",
      "Review the assessment and record the RED decision.","Regional Executive Director");

  // Respect saved confidential decisions. A flag is historical evidence, not
  // necessarily an open action after the reviewer records no further action.
  const openReferences=references.filter(ref=>
    ref.status==="submitted" && referenceAttentionState(ref).needsAction);
  if(openReferences.length){
    const notReviewed=openReferences.filter(ref=>!ref.review?.disposition).length;
    const title=openReferences.length+" reference"+(openReferences.length===1?" needs":"s need")+
      (notReviewed?" review":" follow-up");
    add("reference-flags","references",title,
      notReviewed?
        "Open the confidential concern and record a review decision.":
        "Complete the recorded follow-up or update the review decision.",
      "Authorized credentialing staff");
  }

  // Sent/opened requests are waiting on the reference, not an unresolved staff
  // task. Only failed/expired delivery warrants a new contact action.
  const failed=references.filter(ref=>["expired","delivery_failed"].includes(ref.status));
  if(failed.length)
    add("reference-delivery","references",
      failed.length+" reference request"+(failed.length===1?" needs":"s need")+" resending",
      "Contact the applicant to resend or replace the failed request from their References step.",
      "Applicant / credentialing staff");

  if(row.sitWaiverStatus==="submitted")
    add("sit","sit","SIT Waiver awaits National Office review",
      "Open the confidential National Office form and record a decision.","National Office");

  // Do not tell staff to complete a check before the provider report exists.
  if(["report_received","follow_up_required"].includes(row.backgroundStatus))
    add("background","background","Background check needs a decision",
      "Review the restricted report, then record completion or required follow-up.",
      "Authorized regional staff");

  const dr=drAttentionSummary(row,extras.drCases);
  if(dr)add("dr",dr.step,dr.title,dr.detail,dr.owner);

  // The previous-marriage intake exception is handled by the D&R case and must
  // not appear again as a mysterious additional regional exception.
  // Intake routing/review itself can still be an actionable exception step.
  if(row.hasOpenException&&row.workflowState==="awaiting_routing")
    add("exception-routing","routing","Route the intake exception",
      "Choose a district and select Send to RED exception review.",
      "Regional credentialing staff");
  if(row.hasOpenException&&row.workflowState==="red_exception_review")
    add("exception-intake","red-intake","RED intake exception needs a decision",
      "Review Getting Acquainted and approve or decline the intake.",
      "Regional Executive Director");

  const externalNames={
    "pathways-intro":"Pathway introduction","education":"Educational requirements",
    "orientation":"New Ministers Orientation","regional-orientation":"Regional orientation",
    "uniquely-you":"Uniquely You profile","application":"Ministerial application",
    "uploads":"Applicant uploads"
  };
  for(const record of externalVerifications){
    if(record.status!=="needs_follow_up"||!EXTERNAL_ACTION_STEPS.has(record.key))continue;
    add("external-"+record.key,record.key,
      (externalNames[record.key]||"External verification")+" needs follow-up",
      "Review the recorded issue and save a new verification decision.",
      "Regional credentialing staff");
  }

  // A next-action shortcut belongs in this list only if staff can actually
  // perform it in the target panel. Generic "Continue pathway", pending
  // applicant work, and future/unimplemented vote steps are not alerts.
  if(primary?.attention==="staff"&&ACTIONABLE_STAFF_STEPS.has(primary.step)&&
    !items.some(item=>item.step===primary.step)){
    const instructions={
      routing:"Choose the district and route the applicant.",
      "district-review":"Review Getting Acquainted, then record the District Director decision.",
      "red-intake":"Review intake details, then approve and invite or decline.",
      doctrine:"Open the doctrinal assessment and record the pending decision.",
      sit:"Open the waiver and record the RED decision.",
      background:"Review the background check and record the next action.",
      packet:"Review the applicant file and build the interview packet.",
      schedule:"Open the interview workspace and arrange the interview.",
      interview:"Open the interview workspace and complete the next step.",
      "interview-report":"Open the interview workspace and complete the official report."
    };
    add("next",primary.step,primary.label,
      instructions[primary.step]||"Open the assigned task.",primary.owner);
  }
  return items;
}
