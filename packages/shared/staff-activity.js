/** Curated staff file milestones; never replace or mutate the underlying audit log.
 * Keystroke saves and duplicate retries are omitted from this short overview. */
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
const ignored=new Set([
  "doctrine_response_saved","doctrine_essay_review_saved","reference_autosave",
  "reference_reminder_sending","pathway_step_progress_saved"
]);
function meaningfulEvent(event,references){
  if(!event||!event.action||ignored.has(event.action))return null;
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
export function staffRecentMilestones(events,references=[],limit=6){
  const seen=new Set(),result=[];
  const sorted=[...(Array.isArray(events)?events:[])].sort((a,b)=>
    new Date(b.at).getTime()-new Date(a.at).getTime());
  for(const event of sorted){
    const displayed=meaningfulEvent(event,references);
    if(!displayed||!Number.isFinite(Date.parse(event.at))||seen.has(displayed.distinct))continue;
    seen.add(displayed.distinct);
    result.push({key:displayed.distinct+"|"+event.at,label:displayed.label,detail:displayed.detail||null,at:event.at});
    if(result.length>=limit)break;
  }
  return result;
}
