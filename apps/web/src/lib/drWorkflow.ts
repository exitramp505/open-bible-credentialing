import {requireSupabase} from "./supabase";

export type DRMarriage={
  formerSpouseName:string; marriedAt:string; endedAt:string; endedBy:string;
  counselingSought:string; circumstances:string; basisCode:string; basisExplanation:string;
};
export type DRPayload={
  interviewDate:string; interviewees:string; interviewers:string;
  currentSpouseName:string; currentMarriageDate:string; livingWithSpouse:string;
  priorSpouseDied:string; deceasedSpouseName:string; deceasedSpouseDate:string;
  summary:string; unresolvedQuestions:string; documentsNeeded:string;
  recommendationToRed:string; clarificationRequest?:string;
};
export const emptyDRMarriage=():DRMarriage=>({
  formerSpouseName:"",marriedAt:"",endedAt:"",endedBy:"",counselingSought:"",
  circumstances:"",basisCode:"",basisExplanation:""
});
export const emptyDRPayload=():DRPayload=>({
  interviewDate:"",interviewees:"",interviewers:"",currentSpouseName:"",
  currentMarriageDate:"",livingWithSpouse:"",priorSpouseDied:"",
  deceasedSpouseName:"",deceasedSpouseDate:"",summary:"",
  unresolvedQuestions:"",documentsNeeded:"",recommendationToRed:""
});

export type DRCase={
  id:string; applicationId:string; subjectType:"applicant"|"spouse";
  subjectName:string; status:string; triggerSource:string;
  ownerRedId:string|null;ownerRedName:string;
  assignedId:string|null;assignedName:string;
  interviewPayload:Partial<DRPayload>&{marriages?:DRMarriage[]};
  marriages:DRMarriage[]; updatedAt:string;interviewCompletedAt:string|null;
  canInterview:boolean;canRedReview:boolean;
  reviews:Array<{recommendation:string;notes:string;determination?:string;at:string}>;
  boardActions:Array<{result:string;meetingDate:string;yesVotes:number;noVotes:number;eligibleVoters:number;notes:string;at:string}>;
};
export type DRContext={
  applicationId:string;actorId:string;canManage:boolean;canRed:boolean;canBoard:boolean;
  assignees:Array<{id:string;name:string;email:string}>;cases:DRCase[];
};

async function rpc<T>(name:string,params:Record<string,unknown>):Promise<T>{
  const {data,error}=await requireSupabase().rpc(name,params);
  if(error)throw error;
  return data as T;
}
export function isCredentialingPreview(){
  return window.location.hostname.startsWith("deploy-preview-") ||
    window.location.hostname.includes("--open-bible-credentialing.netlify.app");
}
export function ensureLiveDRWrite(){
  if(isCredentialingPreview())throw new Error("Confidential reviews can only be saved on the live Credentialing Pathway.");
}
export function getDRContext(applicationId:string|null,caseId:string|null=null){
  return rpc<DRContext>("staff_dr_context",{p_application_id:applicationId,p_case_id:caseId});
}
export function assignDR(caseId:string,userId:string){
  ensureLiveDRWrite();return rpc("staff_dr_assign",{p_case_id:caseId,p_assignee_id:userId});
}
export function saveDRDraft(caseId:string,payload:DRPayload,marriages:DRMarriage[]){
  ensureLiveDRWrite();return rpc("staff_dr_save_interview",{
    p_case_id:caseId,p_payload:payload,p_marriages:marriages
  });
}
export function completeDR(caseId:string){
  ensureLiveDRWrite();return rpc("staff_dr_complete_interview",{p_case_id:caseId});
}
export function recordDRRedDecision(caseId:string,action:"board_ready"|"clarification",recommendation:string,notes:string){
  ensureLiveDRWrite();return rpc("staff_dr_red_decision",{
    p_case_id:caseId,p_action:action,p_recommendation:recommendation,p_notes:notes
  });
}
export type DRBoardForm={meetingDate:string;eligible:number;present:number;yes:number;no:number;abstain:number;result:string;notes:string};
export function recordDRBoardAction(caseId:string,b:DRBoardForm){
  ensureLiveDRWrite();return rpc("staff_dr_board_action",{
    p_case_id:caseId,p_meeting_date:b.meetingDate,
    p_eligible:b.eligible,p_present:b.present,p_yes:b.yes,
    p_no:b.no,p_abstain:b.abstain,p_result:b.result,p_notes:b.notes
  });
}
export async function remindDRRed(caseId:string):Promise<{sent:boolean;message:string}>{
  ensureLiveDRWrite();
  const {data,error}=await requireSupabase().auth.getSession();
  if(error||!data.session?.access_token)throw new Error("Sign in again before sending the reminder.");
  const response=await fetch("/api/dr-notify",{
    method:"POST",
    headers:{"Content-Type":"application/json",Authorization:`Bearer ${data.session.access_token}`},
    body:JSON.stringify({caseId})
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(String(result.error||"The reminder could not be sent."));
  return {sent:Boolean(result.sent),message:String(result.message||"Reminder queued for the RED.")};
}
