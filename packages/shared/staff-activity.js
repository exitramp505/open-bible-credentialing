/** Read-only staff activity presentation, never an edit to the underlying audit log.
 * Keep routine saves out of the summary; the complete record is available on demand. */
const REQUIREMENT_LABELS={
  application:"Ministerial application",uploads:"Applicant documents",education:"Education",
  "pathways-intro":"Pathway introduction",orientation:"New Ministers Orientation",
  "regional-orientation":"Open Bible East orientation","uniquely-you":"Uniquely You report"
};
const REFERENCE_LABELS={
  pastor:"Pastoral reference",pastor_substitute:"Pastoral reference",
  employer:"Employer reference",individual:"Personal reference",
  denominational_leader:"Denominational leader reference",denomination:"Denominational leader reference"
};
const ROUTINE_ACTIONS={
  doctrine_response_saved:"Doctrinal assessment response saved",
  doctrine_essay_review_saved:"Doctrinal essay review saved",
  reference_autosave:"Reference draft saved",
  reference_reminder_sending:"Reference reminder requested",
  pathway_step_progress_saved:"Lesson progress saved"
};
function meaningfulEvent(event,references){
  if(!event||!event.action)return null;
  const d=event.details&&typeof event.details==="object"?event.details:{};
  const requirement=REQUIREMENT_LABELS[d.requirement]||null;
  const ref=Array.isArray(references)?references.find(r=>r.requestId===d.request_id):null;
  const reference=REFERENCE_LABELS[ref?.referenceType||d.reference_type]||"Reference";
  switch(event.action){
    case "external_requirement_verified":{
      if(!requirement)return null;
      const state=d.status==="not_required"?"marked not required":d.status==="needs_follow_up"?"needs follow-up":
        d.status==="verified"?"verified":"review updated";
      return {label:requirement+" "+state,detail:null,distinct:event.action+"|"+d.requirement+"|"+d.status};
    }
    case "reference_attention_review_recorded":{
      const decision=d.disposition==="reviewed_no_follow_up"?"No further action":
        d.disposition==="follow_up_required"?"Follow-up required":"Review recorded";
      return {label:reference+" reviewed",detail:decision,
        distinct:event.action+"|"+(d.request_id||"unknown")+"|"+d.disposition};
    }
    case "reference_submitted":
      return {label:reference+" received",detail:d.reference_set_complete?"All requested references received":null,
        distinct:event.action+"|"+(d.request_id||"unknown")};
    case "resend_invite":
      return {label:"Credentialing invitation resent",distinct:event.action};
    case "reference_requests_queued":
      return {label:"Ministerial references requested",
        detail:Number.isInteger(d.count)&&d.count>0?d.count+" requested":null,
        distinct:event.action};
    case "doctrine_attempt_started":
      return {label:"Doctrinal assessment started",
        detail:Number.isInteger(d.attempt_number)&&d.attempt_number>0?"Attempt "+d.attempt_number:null,
        distinct:event.action};
    case "pathway_lesson_quiz_passed":
      return {label:"Orientation lesson check completed",
        detail:typeof d.step_key==="string"?d.step_key.replaceAll("_"," "):null,
        distinct:event.action+"|"+d.step_key};
    case "application_fee_verified":return {label:"Application fee verified",distinct:event.action};
    case "application_fee_reported":return {label:"Applicant reported fee payment",distinct:event.action};
    case "getting_acquainted_submitted":return {label:"Getting Acquainted submitted",distinct:event.action};
    case "confirm_routing_to_district":return {label:"Applicant routed to district",distinct:event.action};
    case "dd_approve_intake":return {label:"District Director approved intake",distinct:event.action};
    case "red_approve_intake":return {label:"RED approved intake",distinct:event.action};
    case "credentialing_invitation_emailed":return {label:"Credentialing invitation emailed",distinct:event.action};
    case "application_invite_claimed":return {label:"Applicant activated account",distinct:event.action};
    case "pre_interview_packet_built":
      return {label:"Interview packet created",detail:Number.isFinite(d.version)?"Version "+d.version:null,
        distinct:event.action+"|"+d.version};
    case "doctrine_assessment_submitted":return {label:"Doctrinal assessment submitted",distinct:event.action};
    case "doctrine_grading_finalized":
      return {label:"Doctrinal grading finalized",detail:Number.isFinite(d.final_percentage)?
        d.final_percentage+"%":null,distinct:event.action+"|"+d.attempt_id};
    case "divorce_remarriage_case_created":
      return {label:"Confidential D&R review opened",distinct:event.action+"|"+d.case_id};
    case "divorce_remarriage_case_updated":
      return {label:"D&R review advanced",detail:typeof d.to_status==="string"?
        d.to_status.replaceAll("_"," "):null,distinct:event.action+"|"+d.case_id+"|"+d.to_status};
    default:return null;
  }
}

/** Every meaningful recorded event, including repeated reviews and reminders.
 * This list is not arbitrarily capped or deduplicated: older decisions matter. */
export function staffRecentMilestones(events,references=[],limit=Infinity){
  return staffActivityHistory(events,references).slice(0,limit);
}

/** Include routine saves for an exhaustive audit view; show safe descriptions
 * only, never audit detail payloads or confidential submitted answers. */
export function staffActivityHistory(events,references=[],options={}){
  const includeRoutine=Boolean(options.includeRoutine);
  const sorted=[...(Array.isArray(events)?events:[])]
    .map((event,index)=>({event,index}))
    .sort((a,b)=>new Date(b.event.at).getTime()-new Date(a.event.at).getTime()||a.index-b.index);
  const result=[];
  for(const {event,index} of sorted){
    if(!event||!Number.isFinite(Date.parse(event.at)))continue;
    let displayed=meaningfulEvent(event,references);
    if(!displayed&&includeRoutine){
      const routine=ROUTINE_ACTIONS[event.action];
      displayed={
        label:routine||"Other activity recorded",
        detail:null,
        distinct:event.action||"other"
      };
    }
    if(!displayed)continue;
    result.push({
      key:displayed.distinct+"|"+event.at+"|"+index,
      label:displayed.label,
      detail:displayed.detail||null,
      at:event.at
    });
  }
  return result;
}
