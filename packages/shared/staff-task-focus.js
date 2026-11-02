import {referenceAttentionState} from "./reference-review.js";

/** Presentation-only routing. These helpers never grant access to records. */
const GLOBAL_ROLES=new Set(["national_administrator","national_credentialing_committee_admin"]);
const STAFF_REVIEW_ROLES=["credentialing_manager","regional_administrator","red"];
const REGIONAL_ADMIN_ROLES=["national_administrator",...STAFF_REVIEW_ROLES];
const INTERVIEW_ROLES=["interview_coordinator","credentialing_manager","regional_administrator","red","national_administrator"];

function hasRole(staff,row,roles){
  return (staff?.roles||[]).some(assignment=>{
    if(!roles.includes(assignment.role))return false;
    if(GLOBAL_ROLES.has(assignment.role))
      return !assignment.regionId && !assignment.districtId;
    if(!row?.regionId || assignment.regionId!==row.regionId)return false;
    return assignment.role!=="district_director" || !assignment.districtId ||
      assignment.districtId===row.districtId;
  });
}

/** Assign the presentation of an action to a worklist rather than inferring
 * entitlement from the action title. Server authorization remains authoritative. */
export function canActOnStaffAttention(item,staff,row,{drCases=null}={}){
  const key=item.key;
  if(key==="dr"){
    const active=Array.isArray(drCases)?drCases.filter(c=>!["resolved_approved","cancelled"].includes(c.status)):[];
    if(!active.length && row.drOpenCount>0)
      return hasRole(staff,row,REGIONAL_ADMIN_ROLES);
    return active.some(c=>{
      if(["board_ready","board_scheduled","awaiting_red_review","resolved_not_approved"].includes(c.status))
        return hasRole(staff,row,["national_administrator","credentialing_manager","red"]);
      return c.assignedId===staff?.userId || c.canInterview===true ||
        hasRole(staff,row,REGIONAL_ADMIN_ROLES);
    });
  }
  if(key==="sit")return hasRole(staff,row,["national_administrator","national_credentialing_committee_admin"]);
  if(key==="doctrine-red")return hasRole(staff,row,REGIONAL_ADMIN_ROLES);
  if(key==="doctrine")
    return hasRole(staff,row,["national_administrator","credentialing_manager","regional_administrator","red","doctrinal_reviewer"]);
  if(key.startsWith("reference"))
    return hasRole(staff,row,["national_administrator","credentialing_manager","regional_administrator","red","district_director"]);
  if(key==="background")return hasRole(staff,row,REGIONAL_ADMIN_ROLES);
  if(key==="exception-routing")return hasRole(staff,row,["national_administrator","credentialing_manager"]);
  if(key==="exception-intake")return hasRole(staff,row,["national_administrator","credentialing_manager","red"]);
  if(key.startsWith("external-"))return hasRole(staff,row,["national_administrator","credentialing_manager","regional_administrator","red","district_director"]);
  if(key==="next"){
    switch(item.step){
      case "routing":return hasRole(staff,row,["national_administrator","credentialing_manager"]);
      case "district-review":return hasRole(staff,row,["national_administrator","credentialing_manager","district_director"]);
      case "red-intake":return hasRole(staff,row,["national_administrator","credentialing_manager","red"]);
      case "doctrine":return hasRole(staff,row,["national_administrator","credentialing_manager","regional_administrator","red","doctrinal_reviewer"]);
      case "sit":return hasRole(staff,row,["national_administrator","national_credentialing_committee_admin"]);
      case "background":return hasRole(staff,row,REGIONAL_ADMIN_ROLES);
      case "packet":return hasRole(staff,row,REGIONAL_ADMIN_ROLES);
      case "schedule":
      case "interview":
      case "interview-report":return hasRole(staff,row,INTERVIEW_ROLES);
    }
  }
  return false;
}
export function staffAttentionWorklists(attention,staff,row,extras={}){
  const mine=[],others=[];
  for(const item of attention){
    (canActOnStaffAttention(item,staff,row,extras)?mine:others).push(item);
  }
  return {mine,others};
}

/** Only show reliable waiting conditions that can be explained from the
 * existing server data. A waiting item is not an unresolved staff action. */
export function applicantWaitingItems(row,references=[],referencesAvailable=false){
  const items=[];
  if(row.workflowState==="invited")
    items.push({key:"activation",title:"Account activation",detail:"Applicant has been invited and has not activated the account."});
  if(referencesAvailable){
    const outstanding=references.filter(r=>["queued","sent","delivered","opened"].includes(r.status)).length;
    if(outstanding)
      items.push({key:"awaiting-references",title:"Reference responses",detail:outstanding+" request"+(outstanding===1?" is":"s are")+" awaiting a recipient response."});
  }
  return items;
}

export function referencesReviewStatus(references,available,fallback){
  if(!available)return fallback;
  if(!references.length)return fallback;
  const received=references.filter(r=>r.status==="submitted").length;
  const unresolved=references.filter(r=>r.status==="submitted"&&referenceAttentionState(r).needsAction).length;
  if(unresolved)return received+" received · "+unresolved+" need"+(unresolved===1?"s":"")+" review";
  if(received===references.length)return "Received & reviewed";
  return received+" of "+references.length+" received";
}

/** UI-only canonicalization. One real interview workspace handles scheduling,
 * prep, interview and report; all other task ids keep their existing panels. */
export function canonicalStaffTask(step){
  const map={intake:"ga",account:"account",schedule:"interview",
    "interview-report":"interview","committee-prep":"interview",board:"regional-board",
    notes:"notes"};
  return map[step]||step;
}
export function staffTaskPhase(step){
  const id=canonicalStaffTask(step);
  if(["ga","routing","district-review","red-intake","account"].includes(id))return "entry";
  if(["application","fee","uploads","education","references","doctrine","background","dr",
    "pathways-intro","our-statements","orientation","regional-orientation","uniquely-you"].includes(id))return "requirements";
  if(["file-review","packet","committee","committee-composition","interview"].includes(id))return "interview";
  if(["red-final","regional-board","dr-board","post-interview-packet","national-submit"].includes(id))return "regional";
  if(["sit","life-beneficiary","national-review","national-vote","national-result",
    "applicant-result","credential-issued"].includes(id))return "national";
  return null;
}
