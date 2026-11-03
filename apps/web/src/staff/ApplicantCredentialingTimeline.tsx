import {formatStamp} from "../lib/format";
import {createContext,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {adminPhaseIndex,adminPhaseVisualState,adminRequirementGroupVisualState,adminTaskStatusTone,requirementGroupForStep,STAFF_PHASE_KEYS} from "@shared/staff-admin-model.js";
import {canonicalStaffTask,staffTaskPhase,referencesReviewStatus} from "@shared/staff-task-focus.js";
import type {StaffReferenceRow} from "../lib/references";
import {getStaffExternalVerifications,type StaffExternalVerification} from "../lib/staffExternalVerifications";
import StaffExternalRequirement,{externalStatusLabel} from "./StaffExternalRequirement";
import {
  getStaffApplicant,
  resendStaffInvite,
  sendLiveApplicantInvite,
  checkLiveInviteDelivery,
  transitionStaffIntake,
  type LiveStaffApplicant,
  type LiveStaffApplicantRow
} from "../lib/staffApplicants";
import type {LiveStaffContext} from "../lib/references";
import {nextApplicantAction,prettyWorkflow} from "../lib/credentialingProgress";
import ApplicantReferencesStep from "./ApplicantReferencesStep";
import ApplicantDoctrineStep from "./ApplicantDoctrineStep";
import BackgroundCheckPanel from "./BackgroundCheckPanel";
import SitWaiverPanel from "./SitWaiverPanel";
import NationalBeneficiaryPanel from "./NationalBeneficiaryPanel";
import InterviewPacketPanel from "./InterviewPacketPanel";
import InterviewCommitteePanel from "./InterviewCommitteePanel";
import InterviewWorkspacePanel from "./InterviewWorkspacePanel";
import {getStaffNativeLearningProgress,type StaffNativeLearningSection} from "../lib/staffNativeLearning";
import {nativeLearningSummary} from "@shared/staff-native-learning.js";
import DRReviewPanel from "./DRReviewPanel";
import ApplicationFeeReviewPanel from "./ApplicationFeeReviewPanel";
import ApplicantStatementReflectionsPanel from "./ApplicantStatementReflectionsPanel";
import ApplicantUniquelyYouReview from "./ApplicantUniquelyYouReview";
import {getStaffApplicationFeeStatus,type ApplicationFeeStatus} from "../lib/applicationFee";
import {getStaffApplicantMaterials,type StaffApplicantMaterials} from "../lib/staffMaterials";
import {ApplicantFormReview,ApplicantUploadsReview,ApplicantEducationEvidence} from "./ApplicantMaterialsStep";
import {ResponseField,ResponseSection,StaffResponseView} from "../components/StaffResponseView";

const AttentionTaskContext=createContext<string|null>(null);
const FocusedStaffTaskContext=createContext<string|null>(null);
// These entries are contextual milestones, not stand-alone submission forms.
const INFORMATION_ONLY_TASKS=new Set([
  "file-review","committee-composition","committee-prep",
  "red-final","regional-board","post-interview-packet","national-submit",
  "national-review","national-vote","national-result","applicant-result","credential-issued"
]);

type TaskStatusTone="complete"|"attention"|"active"|"waiting"|"manual"|"not-required";
type TaskProps={
  id:string;
  number:number;
  title:string;
  owner:string;
  status:string;
  tone?:TaskStatusTone;
  open?:boolean;
  onToggle?:()=>void;
  children?:ReactNode;
};

function Task({id,number,title,owner,status,tone,onToggle,open,children}:TaskProps){
  const focused=useContext(FocusedStaffTaskContext);
  const attentionTask=useContext(AttentionTaskContext);
  if(focused&&focused!==id)return null;
  const milestone=INFORMATION_ONLY_TASKS.has(id);
  const isDone=adminTaskStatusTone(status)==="complete";
  const shownStatus=milestone&&!isDone?"Milestone":status;
  const resolved=attentionTask===id&&!milestone?"attention":tone||adminTaskStatusTone(shownStatus);
  const expandable=Boolean(children);
  const expanded=Boolean(open||focused===id);
  const heading=<>
    <span className="credential-task-number" aria-hidden="true">{resolved==="complete"?"✓":milestone?"i":"·"}</span>
    <span className="credential-task-copy"><strong>{title}</strong><small>{owner}</small></span>
    <span className={"credential-task-status "+resolved}>{shownStatus}</span>
    {expandable&&!focused&&<span className="credential-task-chevron">{expanded?"−":"+"}</span>}
  </>;
  return <section id={"task-"+id} className={"credential-task "+resolved+(expanded?" open":"")+(focused===id?" focused-task":"")}>
    {focused===id?
      <div role="heading" aria-level={3} className="credential-task-head">{heading}</div>:
      <button type="button" className="credential-task-head" onClick={expandable?onToggle:undefined}
        aria-expanded={expandable?expanded:undefined}>{heading}</button>}
    {expandable&&expanded&&<div className="credential-task-body">
      {milestone&&<p className="muted staff-milestone-note">For reference only. This milestone has no submission control in this section.</p>}
      {children}
    </div>}
  </section>;
}

/* A discreet subgroup inside the existing phase, not a second timeline. */
function RequirementGroup({id,title,subtitle,expanded,onToggle,progress,children}:{
  id:string;title:string;subtitle:string;expanded:boolean;onToggle:()=>void;
  progress:"complete"|"current"|"upcoming";children:ReactNode
}) {
  const focused=useContext(FocusedStaffTaskContext);
  if(focused&&requirementGroupForStep(focused)!==id)return null;
  if(focused)return <>{children}</>;
  return <section className={"staff-requirement-group staff-requirement-"+progress+(expanded?" expanded":"")}>
    <button type="button" className="staff-requirement-group-toggle" onClick={onToggle}
      aria-expanded={expanded} aria-controls={"requirement-group-"+id}>
      <span className="staff-requirement-title"><strong>{title}</strong><small>{subtitle}</small></span>
      <span className="staff-requirement-meta">
        {progress==="complete"&&<span className="staff-requirement-status complete"><span aria-hidden="true">✓</span> Complete</span>}
        {progress==="current"&&<span className="staff-requirement-status current">In progress</span>}
        <span className="staff-requirement-chevron" aria-hidden="true">{expanded?"⌄":"›"}</span>
      </span>
    </button>
    <div className="staff-requirement-group-content" id={"requirement-group-"+id} hidden={!expanded}>{children}</div>
  </section>;
}

/** Reference-only milestones remain available in the full record, but do
 * not compete with working packet, committee and interview controls. */
function MilestoneGroup({title,children}:{title:string;children:ReactNode}){
  const focused=useContext(FocusedStaffTaskContext);
  if(focused)return <>{children}</>;
  return <details className="staff-milestone-group">
    <summary>{title} <small>View milestones</small></summary>
    {children}
  </details>;
}

function Phase({id,title,subtitle,children,collapsed,onToggle,state}:{
  id:string;title:string;subtitle:string;children:ReactNode;collapsed:boolean;onToggle:()=>void;
  state:"complete"|"current"|"upcoming";
}){
  const focused=useContext(FocusedStaffTaskContext);
  if(focused&&staffTaskPhase(focused)!==id)return null;
  if(focused)return <section className="credential-phase focused-phase">
    <div className="credential-phase-tasks">{children}</div>
  </section>;
  const stateLabel=state==="complete"?"Complete":state==="current"?"In progress":"Not started";
  const phaseNumber=STAFF_PHASE_KEYS.indexOf(id)+1;
  return <section className={"credential-phase staff-phase-"+state+(collapsed?" phase-collapsed":"")}>
    <div className="credential-phase-head">
      <span className={"staff-phase-marker "+state} aria-hidden="true">{state==="complete"?"✓":state==="current"?phaseNumber:""}</span>
      <div>
        <button type="button" className="credential-phase-toggle" onClick={onToggle}
          aria-expanded={!collapsed} aria-controls={"credential-phase-"+id}
          aria-label={(collapsed?"Expand ":"Collapse ")+title+" — "+stateLabel}
          title={collapsed?"Expand phase":"Collapse phase"}>
          <span className="label">{title}</span>
          {state!=="upcoming"&&<span className={"staff-phase-state "+state}>{stateLabel}</span>}
          <svg className="credential-phase-toggle-icon" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
            <path d="m9 18 6-6-6-6"/>
          </svg>
        </button>
        <p className="muted">{subtitle}</p>
      </div>
    </div>
    <div id={"credential-phase-"+id} className="credential-phase-tasks" hidden={collapsed}>{children}</div>
  </section>;
}

function intakeStatus(row:LiveStaffApplicantRow,point:"submitted"|"routing"|"district"|"red"|"account"){
  const state=row.workflowState;
  const states=["draft_intake","awaiting_routing","awaiting_district_review","awaiting_red_review","red_exception_review","invited","active_pathway","awaiting_staff_review","background_check","ready_for_interview","interview_scheduled","awaiting_regional_board","awaiting_national","approved","credentialed"];
  const index=states.indexOf(state);
  const threshold={submitted:1,routing:2,district:3,red:5,account:6}[point];
  if(point==="submitted")return index>=1?"Complete":"Waiting";
  if(point==="routing")return state==="awaiting_routing"?"Action required":index>=2?"Complete":"Waiting";
  if(point==="district")return state==="awaiting_district_review"?"Action required":index>=3?"Complete":"Waiting";
  if(point==="red")return ["awaiting_red_review","red_exception_review"].includes(state)?"Action required":index>=5?"Complete":"Waiting";
  if(point==="account")return state==="invited"?"Waiting on applicant":index>=6?"Complete":"Waiting";
  return "Waiting";
}

function requirementStatus(row:LiveStaffApplicantRow,key:"application"|"references"|"doctrine"|"background"|"sit"|"dr"){
  if(key==="application"){
    if(["draft_intake","awaiting_routing","awaiting_district_review","awaiting_red_review","red_exception_review","invited"].includes(row.workflowState))return "Waiting";
    if(["awaiting_staff_review","background_check","ready_for_interview","interview_scheduled","awaiting_regional_board","awaiting_national","approved","credentialed"].includes(row.workflowState))return "Submitted";
    return "In progress";
  }
  if(key==="references")return prettyWorkflow(row.referencesStatus||"Not started");
  if(key==="doctrine"){
    if(["awaiting_grading","grading_in_progress","referred_to_red"].includes(row.doctrineStatus||""))return "Action required · "+prettyWorkflow(row.doctrineStatus);
    return prettyWorkflow(row.doctrineStatus||"Not started");
  }
  if(key==="background"){
    if(["report_received","follow_up_required"].includes(row.backgroundStatus||""))return "Action required · "+prettyWorkflow(row.backgroundStatus);
    if(["applicant_reported_complete","under_review"].includes(row.backgroundStatus||""))return "Waiting for provider report";
    return prettyWorkflow(row.backgroundStatus||"Not requested");
  }
  if(key==="sit"){
    if(!row.sitWaiverStatus)return "Not started / may not apply";
    if(row.sitWaiverStatus==="not_applicable")return "Not required";
    if(row.sitWaiverStatus==="submitted")return "Awaiting National Office review";
    return prettyWorkflow(row.sitWaiverStatus);
  }
  if(key==="dr")return row.drOpenCount>0?row.drOpenCount+" open":"Not required";
  return "Waiting";
}

function interviewStatus(row:LiveStaffApplicantRow,key:"file"|"packet"|"committee"|"schedule"|"interview"|"report"){
  if(key==="file"){
    if(["awaiting_staff_review","background_check"].includes(row.workflowState))return "Action required";
    if(["ready_for_interview","interview_scheduled","awaiting_regional_board","awaiting_national","approved","credentialed"].includes(row.workflowState))return "Complete";
    return "Waiting";
  }
  if(key==="packet")return prettyWorkflow(row.packetStatus||"Not started");
  if(key==="committee")return prettyWorkflow(row.committeeStatus||"Not started");
  if(key==="schedule"){
    if(row.workflowState==="interview_scheduled"||["scheduled","in_progress","discussion_complete","completed"].includes(row.interviewStatus||""))return "Complete";
    if(row.workflowState==="ready_for_interview"||row.committeeStatus==="ready")return "Ready to schedule";
    return "Waiting";
  }
  if(key==="interview")return prettyWorkflow(row.interviewStatus||"Not started");
  if(key==="report"){
    if(["discussion_complete","completed"].includes(row.interviewStatus||""))return row.interviewStatus==="completed"?"Complete":"Action required";
    if(["awaiting_regional_board","awaiting_national","approved","credentialed"].includes(row.workflowState))return "Complete";
    return "Waiting";
  }
  return "Waiting";
}

function boardStatus(row:LiveStaffApplicantRow,key:"red"|"credential"|"dr"|"packet"|"submit"|"national-review"|"national-vote"|"result"|"issue"){
  const s=row.workflowState;
  if(key==="red"){
    if(s==="awaiting_regional_board")return "Ready";
    if(["awaiting_national","approved","credentialed"].includes(s))return "Complete";
    return "Waiting";
  }
  if(key==="credential"){
    if(s==="awaiting_regional_board")return "Action required";
    if(["awaiting_national","approved","credentialed"].includes(s))return "Approved / recorded";
    return "Waiting";
  }
  if(key==="dr")return row.drOpenCount>0?(s==="awaiting_regional_board"?"Action may be required":"Required if unresolved"):"Not required";
  if(key==="packet")return ["awaiting_national","approved","credentialed"].includes(s)?"Regional handoff complete":"Waiting";
  if(key==="submit")return s==="awaiting_national"?"Submitted to National":["approved","credentialed"].includes(s)?"Complete":"Waiting";
  if(key==="national-review")return s==="awaiting_national"?"Action required":["approved","credentialed"].includes(s)?"Complete":"Waiting";
  if(key==="national-vote")return s==="awaiting_national"?"Pending":["approved","credentialed"].includes(s)?"Approved / recorded":"Waiting";
  if(key==="result")return ["approved","credentialed"].includes(s)?"Result recorded":"Waiting";
  if(key==="issue")return s==="credentialed"?"Complete":s==="approved"?"Action required":"Waiting";
  return "Waiting";
}

export default function ApplicantCredentialingTimeline({
  row,staff,initialStep,focusStep,focusRequest,focusedTask,references,referencesAvailable,onChanged
}:{
  row:LiveStaffApplicantRow;
  staff:LiveStaffContext;
  initialStep?:string|null;
  focusStep?:string|null;
  focusRequest?:number;
  focusedTask?:string|null;
  references?:StaffReferenceRow[];
  referencesAvailable?:boolean;
  onChanged?:()=>void|Promise<void>;
}){
  const [detail,setDetail]=useState<LiveStaffApplicant|null>(null);
  const [loadingDetail,setLoadingDetail]=useState(true);
  const [open,setOpen]=useState<Set<string>>(()=>new Set(initialStep?[initialStep]:[]));
  const activePhase=STAFF_PHASE_KEYS[adminPhaseIndex(row.workflowState)];
  const [collapsedPhases,setCollapsedPhases]=useState<Set<string>>(()=>
    new Set(STAFF_PHASE_KEYS.filter(key=>key!==activePhase))
  );
  const previousPhase=useRef(activePhase);
  useEffect(()=>{
    if(previousPhase.current===activePhase)return;
    const oldPhase=previousPhase.current;
    previousPhase.current=activePhase;
    setCollapsedPhases(current=>{
      const next=new Set(current);
      next.add(oldPhase);
      next.delete(activePhase);
      return next;
    });
  },[activePhase]);
  const [expandedGroups,setExpandedGroups]=useState<Set<string>>(()=>
    new Set([requirementGroupForStep(nextApplicantAction(row).step)||"application"])
  );
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [districtId,setDistrictId]=useState("");
  const [credentialTypeCode,setCredentialTypeCode]=useState("");
  const [actionNote,setActionNote]=useState("");
  const [inviteUrl,setInviteUrl]=useState("");
  const [inviteFeedback,setInviteFeedback]=useState<{type:"error"|"success";message:string}|null>(null);
  const [applicationFee,setApplicationFee]=useState<ApplicationFeeStatus|null>(null);
  const [materials,setMaterials]=useState<StaffApplicantMaterials|null>(null);
  const [materialsLoading,setMaterialsLoading]=useState(true);
  const [materialsError,setMaterialsError]=useState("");
  const [externalRecords,setExternalRecords]=useState<StaffExternalVerification[]>([]);
  const [externalError,setExternalError]=useState("");
  const [nativeLearning,setNativeLearning]=useState<StaffNativeLearningSection[]>([]);
  const [nativeLearningLoaded,setNativeLearningLoaded]=useState(false);
  const [nativeLearningError,setNativeLearningError]=useState("");

  const roles=useMemo(()=>new Set(staff.roles.map((item)=>item.role)),[staff.roles]);
  const canManage=roles.has("national_administrator")||roles.has("credentialing_manager");
  const canDistrict=canManage||roles.has("district_director");
  const canRed=canManage||roles.has("red")||roles.has("national_administrator");
  const canNationalPrivateForms=roles.has("national_administrator")||roles.has("national_credentialing_committee_admin");
  const canBackgroundReports=canManage||roles.has("regional_administrator")||roles.has("red");
  const canVerifyExternal=canManage||canDistrict||canRed||roles.has("regional_administrator");
  const canResolveDoctrineRed=roles.has("national_administrator")||roles.has("credentialing_manager")||roles.has("regional_administrator")||roles.has("red");
  const canReviewStatements=staff.roles.some(assigned=>assigned.role==="national_administrator"
    ||(["credentialing_manager","regional_administrator","red"].includes(assigned.role)&&assigned.regionId===row.regionId));
  const canVerifyApplicationFee=staff.roles.some((assigned)=>
    assigned.role==="national_administrator" ||
    (["credentialing_manager","regional_administrator","red"].includes(assigned.role) && assigned.regionId===row.regionId)
  );
  const isNationalCommitteeAdmin=roles.has("national_credentialing_committee_admin")&&!roles.has("national_administrator");
  const nextAction=nextApplicantAction(row);
  const attentionTaskId=nextAction.attention==="staff"?taskIdForStep(nextAction.step):null;

  async function loadDetail(){
    setLoadingDetail(true);
    try{
      const next=await getStaffApplicant(row.applicationId);
      setDetail(next);
      if(next){
        setDistrictId(next.districtId||"");
        setCredentialTypeCode(next.credentialTypeCode||next.credentialTypeOptions[0]?.code||"");
      }
    }catch(err){setError(err instanceof Error?err.message:"Could not load applicant details.");}
    finally{setLoadingDetail(false);}
  }

  useEffect(()=>{void loadDetail();},[row.applicationId]);
  async function loadFeeStatus(){
    if(!canVerifyApplicationFee)return;
    try{setApplicationFee(await getStaffApplicationFeeStatus(row.applicationId));}
    catch{setApplicationFee(null);}
  }
  useEffect(()=>{void loadFeeStatus();},[row.applicationId,canVerifyApplicationFee]);
  async function loadMaterials(){
    setMaterialsLoading(true);setMaterialsError("");
    try {setMaterials(await getStaffApplicantMaterials(row.applicationId));}
    catch(err){setMaterialsError(err instanceof Error?err.message:"Could not load submitted application materials.");}
    finally{setMaterialsLoading(false);}
  }
  useEffect(()=>{void loadMaterials();},[row.applicationId]);
  async function loadExternal(){
    try {setExternalRecords(await getStaffExternalVerifications(row.applicationId));setExternalError("");}
    catch(err){setExternalError(err instanceof Error?err.message:"Could not load external verifications.");}
  }
  useEffect(()=>{void loadExternal();},[row.applicationId]);
  async function loadNativeLearning(){
    setNativeLearningLoaded(false);
    try{
      setNativeLearning(await getStaffNativeLearningProgress(row.applicationId));
      setNativeLearningError("");
    }catch(err){
      setNativeLearningError(err instanceof Error?err.message:"Native learning progress is not available.");
    }finally{setNativeLearningLoaded(true);}
  }
  useEffect(()=>{void loadNativeLearning();},[row.applicationId]);
  function externalEntry(key:string){return externalRecords.find(entry=>entry.key===key)||null;}
  function learningSummary(key:string){
    return nativeLearningSummary(nativeLearning,key,nativeLearningLoaded&&!nativeLearningError);
  }
  function learningStatus(key:string){
    const summary=learningSummary(key);
    const legacy=externalEntry(key)?.status==="verified";
    if(legacy&&!summary?.complete)return "Verified previously";
    if(nativeLearningError)return "Progress unavailable";
    return summary?.label||"Checking progress";
  }
  function learningTone(key:string):TaskStatusTone {
    const summary=learningSummary(key);
    if(summary?.complete||externalEntry(key)?.status==="verified")return "complete";
    if(summary?.completed>0)return "active";
    return "waiting";
  }
  function nativeLearningBody(key:string){
    const summary=learningSummary(key);
    if(nativeLearningError)return <div role="status" className="staff-native-learning">
      <p>Lesson progress could not be loaded.</p>
      <button type="button" className="btn btn-secondary" onClick={()=>void loadNativeLearning()}>Retry progress</button>
    </div>;
    if(!nativeLearningLoaded)return <p className="muted">Checking saved lesson progress…</p>;
    if(!summary?.available)return <div className="staff-native-learning">
      <p className="muted">This pathway version does not have native completion records for this section.</p>
      {externalTask(key,"Older pathway content may require a historical completion review.")}
    </div>;
    return <div className="staff-native-learning">
      <strong>{summary.complete?"All "+summary.total+" lessons completed":summary.label}</strong>
      <p className="muted">Recorded from the applicant's pathway. No additional staff verification is needed.</p>
    </div>;
  }
  function toggleGroup(key:string){
    setExpandedGroups(current=>{const next=new Set(current);if(next.has(key))next.delete(key);else next.add(key);return next;});
  }
  function externalTask(key:string,source:string){
    return <StaffExternalRequirement applicationId={row.applicationId} requirementKey={key}
      entry={externalEntry(key)} canVerify={canVerifyExternal} onSaved={async()=>{await loadExternal();await onChanged?.();}} source={source}/>;
  }
  function togglePhase(id:string){
    setCollapsedPhases((current)=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next;});
  }
  const firstPhaseComplete=(["submitted","routing","district","red","account"] as const).every((point)=>intakeStatus(row,point)==="Complete");

  const phaseVisualState=(key:string)=>
    adminPhaseVisualState(key,row.workflowState,firstPhaseComplete) as "complete"|"current"|"upcoming";
  const requirementsCompleted=phaseVisualState("requirements")==="complete";

  // A subgroup can only claim completion from the same saved statuses used by
  // its child rows. A pending fetch must never appear green.
  const applicationTaskStatus=materials?.applicationStatus==="submitted"
    ?(externalEntry("application")?.status==="verified"?"Verified":externalEntry("application")?.status==="needs_follow_up"?"Needs correction":"Submitted · Awaiting review")
    :materials?.applicationStatus==="draft"?"In progress":materialsLoading?"Loading":"Awaiting submission";
  const feeTaskStatus=applicationFee?.status==="verified"?"Verified":
    applicationFee?.status==="reported"?"Payment reported · verify":
    applicationFee?.status==="needs_follow_up"?"Follow-up needed":"Awaiting payment";
  const filesReceived=Boolean(materials)&&["photo","resume","transcripts"].every(
    kind=>(materials?.documents||[]).some(document=>document.kind===kind)
  );
  const uploadsTaskStatus=materialsLoading?"Loading":!materials?"Not received":
    filesReceived?(externalEntry("uploads")?.status==="verified"?"Verified":
      externalEntry("uploads")?.status==="needs_follow_up"?"Needs correction":"Received · Awaiting review"):
      materials.documents.length+" file(s) received";
  const educationTaskStatus=externalStatusLabel(externalEntry("education"));
  const referencesTaskStatus=referencesReviewStatus(references||[],Boolean(referencesAvailable),requirementStatus(row,"references"));
  const doctrineTaskStatus=requirementStatus(row,"doctrine");
  const backgroundTaskStatus=requirementStatus(row,"background");
  const drTaskStatus=requirementStatus(row,"dr");
  const groupProgress=(tones:string[])=>
    adminRequirementGroupVisualState(tones,requirementsCompleted) as "complete"|"current"|"upcoming";
  const applicationGroupProgress=groupProgress([
    applicationTaskStatus,feeTaskStatus,uploadsTaskStatus,educationTaskStatus
  ].map(adminTaskStatusTone));
  const assessmentGroupProgress=groupProgress([
    referencesAvailable?adminTaskStatusTone(referencesTaskStatus):"waiting",
    adminTaskStatusTone(doctrineTaskStatus),
    adminTaskStatusTone(backgroundTaskStatus),
    row.drOpenCount>0?"attention":"not-required"
  ]);
  // Written-reflection completion is not supplied by this staff summary.
  // Do not mark the learning group complete based on unrelated verifications.
  const learningGroupProgress=groupProgress([
    ...["pathways-intro","our-statements","orientation","regional-orientation"].map(key=>learningTone(key)),
    adminTaskStatusTone(externalStatusLabel(externalEntry("uniquely-you")))
  ]);

  function taskIdForStep(step:string){
    const map:Record<string,string>={
      intake:"ga",account:"account",application:"application",references:"references",doctrine:"doctrine",dr:"dr",sit:"sit",
      packet:"packet",background:"background",interview:"interview",board:"regional-board",notes:"notes"
    };
    return map[step]||step;
  }

  function openAndFocusStep(step:string){
    const requestedId=canonicalStaffTask(taskIdForStep(step));
    // There is only one interview workspace; scheduling and report shortcuts
    // should open that workspace rather than duplicate its forms.
    const id=["schedule","interview-report"].includes(requestedId)?"interview":requestedId;
    const group=["sit","life-beneficiary"].includes(id)?null:requirementGroupForStep(id);
    if(group)setExpandedGroups(current=>new Set(current).add(group));
    const phase1=["ga","routing","district-review","red-intake","account"];
    const phase2=["application","uploads","education","references","doctrine","background","fee","our-statements","dr","orientation","pathways-intro","regional-orientation","uniquely-you"];
    const phase3=["file-review","packet","committee","committee-composition","schedule","committee-prep","interview","interview-report"];
    const phase4=["red-final","regional-board","dr-board","post-interview-packet","national-submit"];
    const phase=staffTaskPhase(id)||"national";
    setCollapsedPhases((current)=>{const next=new Set(current);next.delete(phase);return next;});
    setOpen((current)=>new Set(current).add(id));
    requestAnimationFrame(()=>requestAnimationFrame(()=>document.getElementById("task-"+id)?.scrollIntoView({behavior:"smooth",block:"center"})));
  }

  useEffect(()=>{
    if(initialStep)openAndFocusStep(initialStep);
  },[initialStep]);

  useEffect(()=>{
    if(focusStep&&focusRequest)openAndFocusStep(focusStep);
  },[focusStep,focusRequest]);

  function toggle(id:string){
    setOpen((current)=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next;});
  }

  async function refreshDetail(){
    await Promise.all([loadDetail(),loadNativeLearning()]);
    await onChanged?.();
  }

  async function act(action:string){
    if(!detail)return;
    if(["cm_decline_intake","dd_decline_intake","red_decline_intake"].includes(action)&&!actionNote.trim()){setError("Add a short note explaining the decline.");return;}
    if(["confirm_routing_to_district","confirm_routing_with_exception"].includes(action)&&!districtId){setError("Choose a district first.");return;}
    if(action==="red_approve_intake"&&!credentialTypeCode){setError("Choose the credential type before approving.");return;}
    setBusy(true);setError("");setNotice("");setInviteUrl("");setInviteFeedback(null);
    try{
      const result=await transitionStaffIntake({applicationId:detail.applicationId,action,districtId,credentialTypeCode,note:actionNote.trim()||null});
      setActionNote("");
      if(result.inviteToken&&result.inviteEmail){
        const mail=await sendLiveApplicantInvite({applicationId:detail.applicationId,token:result.inviteToken});
        setInviteUrl(mail.inviteUrl);
        if(mail.sent)setInviteFeedback({type:"success",message:"Applicant approved. Invitation email sent."});
        else setInviteFeedback({type:"error",message:"Applicant approved, but the invitation email was not sent. "+(mail.reason||"Copy the secure link below or contact your administrator.")});
      }else setNotice("Applicant record updated.");
      await refreshDetail();
      if(action==="red_approve_intake")openAndFocusStep("account");
    }catch(err){setError(err instanceof Error?err.message:"Could not update this applicant.");}
    finally{setBusy(false);}
  }

  async function resendInvite(){
    if(!detail)return;
    setBusy(true);setError("");setInviteFeedback(null);
    try{
      const ready=await checkLiveInviteDelivery();
      if(!ready.ready){
        setInviteFeedback({type:"error",message:ready.reason||"Email delivery is not configured."});
        return;
      }
      const result=await resendStaffInvite(detail.applicationId);
      // The server requires the application ID and the new token; do not pass a
      // browser-controlled recipient or email body.
      const mail=await sendLiveApplicantInvite({applicationId:detail.applicationId,token:result.inviteToken});
      setInviteUrl(mail.inviteUrl);
      if(mail.sent)setInviteFeedback({type:"success",message:"A new invitation email was sent."});
      else setInviteFeedback({type:"error",message:"The invitation link was created, but the email was not sent. "+(mail.reason||"Copy the secure link below or contact your administrator.")});
      await refreshDetail();
    }catch(err){
      setInviteFeedback({type:"error",message:err instanceof Error?err.message:"Could not resend the invitation."});
    }finally{setBusy(false);}
  }

  const answers=(detail?.gettingAcquaintedAnswers||{}) as Record<string,unknown>;
  const address=(answers.address||{}) as Record<string,unknown>;
  const pastor=(answers.pastor||{}) as Record<string,unknown>;
  const marital=(answers.marital||{}) as Record<string,unknown>;

  const gettingAcquaintedBody=loadingDetail?<p className="muted">Loading Getting Acquainted…</p>:detail?
    <StaffResponseView title="Getting Acquainted" meta={detail.submittedAt?formatStamp(detail.submittedAt):null}>
      <ResponseSection title="Applicant contact">
        <ResponseField label="Legal name" value={answers.legalName}/><ResponseField label="Preferred name" value={answers.preferredName}/>
        <ResponseField label="Email" value={answers.email}/><ResponseField label="Phone" value={answers.phone}/>
        <ResponseField label="Date of birth" value={answers.dateOfBirth}/><ResponseField label="Country of birth" value={answers.countryOfBirth}/>
        <ResponseField label="Address" value={[address.line1,address.line2,address.city,address.state,address.postalCode].filter(Boolean).join(", ")}/>
      </ResponseSection>
      <ResponseSection title="Church and Open Bible">
        <ResponseField label="Church" value={answers.churchName}/><ResponseField label="Pastor" value={pastor.name}/>
        <ResponseField label="Pastor phone" value={pastor.phone}/><ResponseField label="Pastor email" value={pastor.email}/>
        <ResponseField label="Pastor supportive" value={pastor.supportive}/>
        <ResponseField label="Why interested in Open Bible" value={answers.whyInterested}/>
        <ResponseField label="How they learned about Open Bible" value={answers.howLearnedAboutOpenBible}/>
        <ResponseField label="Length of fellowship" value={answers.fellowshipLength}/>
      </ResponseSection>
      <ResponseSection title="Call and preparation">
        <ResponseField label="God's call" value={answers.godsCall}/><ResponseField label="Why seeking a credential" value={answers.whySeekingCredential}/>
        <ResponseField label="Ministry preparation" value={answers.ministryPreparation}/>
        <ResponseField label="Education and ministry training" value={answers.ministryEducation}/>
        <ResponseField label="Family attitude toward ministry" value={answers.familyAttitude}/>
      </ResponseSection>
      <ResponseSection title="Family">
        <ResponseField label="Marital status" value={marital.status}/><ResponseField label="Spouse" value={answers.spouseName}/>
      </ResponseSection>
    </StaffResponseView>:<p className="muted">Applicant detail is unavailable.</p>;

  const routingBody=detail?.workflowState==="awaiting_routing"&&canManage?<>
    <label>District<select value={districtId} onChange={(event)=>setDistrictId(event.target.value)}><option value="">Choose district</option>{detail.districtOptions.map((item)=><option key={item.id} value={item.id}>{item.code} — {item.name}</option>)}</select></label>
    <label>Staff note<textarea value={actionNote} onChange={(event)=>setActionNote(event.target.value)} placeholder="Optional unless declining"/></label>
    <div className="actions"><button className="btn btn-primary" disabled={busy||!districtId} onClick={()=>void act("confirm_routing_to_district")}>Send to District Director</button>{detail.hasOpenException&&<button className="btn btn-secondary" disabled={busy||!districtId} onClick={()=>void act("confirm_routing_with_exception")}>Send to RED exception review</button>}<button className="btn btn-secondary" disabled={busy} onClick={()=>void act("cm_decline_intake")}>Decline</button></div>
  </>:<p className="muted">Routing is {intakeStatus(row,"routing").toLowerCase()}.</p>;

  const districtReviewBody=detail?.workflowState==="awaiting_district_review"&&canDistrict?<>
    <p className="muted">Review the submitted Getting Acquainted responses before advancing the candidate.</p>
    <label>Review note<textarea value={actionNote} onChange={(event)=>setActionNote(event.target.value)}/></label>
    <div className="actions"><button className="btn btn-primary" disabled={busy} onClick={()=>void act("dd_approve_intake")}>Approve → RED review</button><button className="btn btn-secondary" disabled={busy} onClick={()=>void act("dd_decline_intake")}>Decline</button></div>
  </>:<p className="muted">District Director review is {intakeStatus(row,"district").toLowerCase()}.</p>;

  const redReviewBody=detail&&["awaiting_red_review","red_exception_review"].includes(detail.workflowState)&&canRed?<>
    <label>Credential type<select value={credentialTypeCode} onChange={(event)=>setCredentialTypeCode(event.target.value)}><option value="">Choose credential type</option>{detail.credentialTypeOptions.map((item)=><option key={item.id} value={item.code}>{item.name}</option>)}</select></label>
    <label>Review note<textarea value={actionNote} onChange={(event)=>setActionNote(event.target.value)}/></label>
    <div className="actions"><button className="btn btn-primary" disabled={busy||!credentialTypeCode} onClick={()=>void act("red_approve_intake")}>Approve and invite applicant</button><button className="btn btn-secondary" disabled={busy} onClick={()=>void act("red_decline_intake")}>Decline</button></div>
  </>:<p className="muted">RED intake approval is {intakeStatus(row,"red").toLowerCase()}.</p>;

  const accountBody=<div className="credential-invite-panel">
    {detail?.workflowState==="invited"?<>
      <p className="muted">The applicant has been approved and needs to activate their account through an emailed invitation.</p>
      {canRed&&<button className="btn btn-secondary" disabled={busy} onClick={()=>void resendInvite()}>Send a new invitation email</button>}
    </>:<p className="muted">Account activation is {intakeStatus(row,"account").toLowerCase()}.</p>}
    {inviteFeedback&&<div className={inviteFeedback.type==="error"?"errors":"ok"} role={inviteFeedback.type==="error"?"alert":"status"}>{inviteFeedback.message}</div>}
    {inviteUrl&&<div className="credential-invite-link">
      <label htmlFor="credential-invite-url">Secure invitation link</label>
      <input id="credential-invite-url" readOnly value={inviteUrl}/>
      <button className="btn btn-secondary" type="button" onClick={()=>void navigator.clipboard.writeText(inviteUrl)}>Copy invitation link</button>
    </div>}
  </div>;

  return <AttentionTaskContext.Provider value={attentionTaskId}><FocusedStaffTaskContext.Provider value={focusedTask||null}><div className={"credential-timeline"+(focusedTask?" focused-timeline":"")}>
    {error&&<div className="errors">{error}</div>}
    {notice&&<div className="ok">{notice}</div>}
    {externalError&&<p className="muted staff-external-error" role="status">External verification status could not be loaded. Other applicant records remain available.</p>}
    <Phase id="entry" state={phaseVisualState("entry")} collapsed={collapsedPhases.has("entry")} onToggle={()=>togglePhase("entry")} title="Phase 1 · Entry & approval" subtitle="Initial inquiry, regional routing, and authorization to enter the credentialing pathway.">
      <Task id="ga" number={1} title="Getting Acquainted submitted" owner="Applicant" status={intakeStatus(row,"submitted")} open={open.has("ga")} onToggle={()=>toggle("ga")}>{gettingAcquaintedBody}</Task>
      <Task id="routing" number={2} title="Regional routing & district assignment" owner="Regional credentialing staff" status={intakeStatus(row,"routing")} open={open.has("routing")} onToggle={()=>toggle("routing")}>{routingBody}</Task>
      <Task id="district-review" number={3} title="District Director review" owner="District Director" status={intakeStatus(row,"district")} open={open.has("district-review")} onToggle={()=>toggle("district-review")}>
        {districtReviewBody}
        <details className="staff-review-evidence">
          <summary>View Getting Acquainted responses</summary>
          {gettingAcquaintedBody}
        </details>
      </Task>
      <Task id="red-intake" number={4} title="RED approval & credential level" owner="Regional Executive Director" status={intakeStatus(row,"red")} open={open.has("red-intake")} onToggle={()=>toggle("red-intake")}>
        {redReviewBody}
        <details className="staff-review-evidence">
          <summary>View Getting Acquainted responses</summary>
          {gettingAcquaintedBody}
        </details>
      </Task>
      <Task id="account" number={5} title="Credentialing account invitation & activation" owner="Applicant / regional staff" status={inviteFeedback?.type==="error"?"Email needs attention":intakeStatus(row,"account")} tone={inviteFeedback?.type==="error"?"attention":undefined} open={open.has("account")} onToggle={()=>toggle("account")}>{accountBody}</Task>
    </Phase>

    <Phase id="requirements" state={phaseVisualState("requirements")} collapsed={collapsedPhases.has("requirements")} onToggle={()=>togglePhase("requirements")} title="Phase 2 · Applicant requirements" subtitle="Applicant submissions, review decisions, and externally verified requirements.">
      <RequirementGroup id="application" progress={applicationGroupProgress} title="Application & documents" subtitle="Forms, payment, files, and education" expanded={expandedGroups.has("application")} onToggle={()=>toggleGroup("application")}>
        <Task id="application" number={8} title="Application for Ministerial Credentials" owner="Applicant"
  status={applicationTaskStatus}
  open={open.has("application")} onToggle={()=>toggle("application")}>
  {materials?.applicationStatus==="submitted"&&externalTask("application","Review the submitted ministerial application. Record verification or any corrections required.")}
  {materials?.applicationStatus==="submitted"?
    <details className="staff-review-evidence">
      <summary>View complete submitted application</summary>
      <div className="req-row"><button className="link" type="button" onClick={()=>void loadMaterials()}>Refresh application</button></div>
      <ApplicantFormReview materials={materials} loading={materialsLoading} error={materialsError}/>
    </details>:
    <>
      <div className="req-row"><button className="link" type="button" onClick={()=>void loadMaterials()}>Refresh application</button></div>
      <ApplicantFormReview materials={materials} loading={materialsLoading} error={materialsError}/>
    </>}
</Task>
        <Task id="fee" number={9} title="Application fee" owner="Applicant / credentialing staff"
        status={feeTaskStatus}
        tone={applicationFee?.status==="verified"?"complete":applicationFee?.status==="reported"||applicationFee?.status==="needs_follow_up"?"attention":"waiting"}
        open={open.has("fee")} onToggle={()=>toggle("fee")}>
        {canVerifyApplicationFee
          ?<ApplicationFeeReviewPanel applicationId={row.applicationId} onChanged={async()=>{await loadFeeStatus();await refreshDetail();}}/>
          :<p className="muted">The applicant may report payment in the pathway. A regional credentialing administrator must verify the actual payment in Open Bible's payment system.</p>}
      </Task>
        <Task id="uploads" number={10} title="Required document uploads" owner="Applicant"
  status={uploadsTaskStatus}
  open={open.has("uploads")} onToggle={()=>toggle("uploads")}>
  {externalEntry("uploads")?.status==="verified"?
    <>
      {externalTask("uploads","Review the submitted photo, résumé, and transcripts before marking the documents verified.")}
      <details className="staff-review-evidence">
        <summary>View uploaded documents</summary>
        <div className="req-row"><button className="link" type="button" onClick={()=>void loadMaterials()}>Refresh uploads</button></div>
        <ApplicantUploadsReview materials={materials} loading={materialsLoading} error={materialsError}/>
      </details>
    </>:
    <>
      <div className="req-row"><button className="link" type="button" onClick={()=>void loadMaterials()}>Refresh uploads</button></div>
      <ApplicantUploadsReview materials={materials} loading={materialsLoading} error={materialsError}/>
      {Boolean(materials?.documents?.length)&&externalTask("uploads","Review the submitted photo, résumé, and transcripts before marking the documents verified.")}
    </>}
</Task>
        <Task id="education" number={11} title="Educational requirements verified" owner="Applicant / credentialing staff" status={educationTaskStatus} tone={externalEntry("education")?.status==="verified"?"complete":externalEntry("education")?.status==="needs_follow_up"?"attention":"manual"} open={open.has("education")} onToggle={()=>toggle("education")}>
          {externalTask("education","Check the applicant's transcripts and training records, then record the outcome below.")}
          <details className="staff-review-evidence">
            <summary>View transcripts and education history</summary>
            <ApplicantUploadsReview materials={materials} loading={materialsLoading} error={materialsError} kinds={["transcripts"]}/>
            <ApplicantEducationEvidence materials={materials}/>
          </details>
        </Task>
      </RequirementGroup>
      <RequirementGroup id="assessment" progress={assessmentGroupProgress} title="Assessments & reviews" subtitle="References, doctrine, background, and conditional decisions" expanded={expandedGroups.has("assessment")} onToggle={()=>toggleGroup("assessment")}>
        <Task id="references" number={12} title="Ministerial references" owner="Applicant / references" status={referencesTaskStatus} open={open.has("references")} onToggle={()=>toggle("references")}>{isNationalCommitteeAdmin?<p className="muted">Completed during the regional credentialing process.</p>:<ApplicantReferencesStep applicationId={row.applicationId} applicantEmail={row.email} canReview={canManage||canDistrict||canRed||roles.has("regional_administrator")} focusReviewRequest={focusedTask==="references"?focusRequest||1:focusStep==="references"?focusRequest||0:initialStep==="references"?1:0} onChanged={refreshDetail}/>}</Task>
        <Task id="doctrine" number={14} title="Doctrinal Assessment" owner="Applicant / doctrinal reviewer" status={doctrineTaskStatus} open={open.has("doctrine")} onToggle={()=>toggle("doctrine")}>{isNationalCommitteeAdmin?<p className="muted">Completed during the regional credentialing process.</p>:<ApplicantDoctrineStep applicationId={row.applicationId} canResolveRed={canResolveDoctrineRed} onChanged={refreshDetail}/>}</Task>
        <Task id="background" number={17} title="Background check" owner="Applicant / regional credentialing staff" status={backgroundTaskStatus} open={open.has("background")} onToggle={()=>toggle("background")}>{isNationalCommitteeAdmin?<p className="muted">Completed during regional credentialing. Protected reports remain restricted.</p>:canBackgroundReports?<BackgroundCheckPanel applicationId={row.applicationId} onChanged={refreshDetail}/>:<p className="muted">Protected reports are restricted to authorized regional credentialing staff.</p>}</Task>
        <Task id="dr" number={19} title="Divorce & Remarriage review" owner="Assigned interviewer / RED" status={drTaskStatus} tone={row.drOpenCount>0?"attention":"not-required"} open={open.has("dr")} onToggle={()=>toggle("dr")}>{isNationalCommitteeAdmin?<p className="muted">This confidential review is handled by the regional credentialing team.</p>:<DRReviewPanel applicationId={row.applicationId} onChanged={refreshDetail}/>}</Task>
      </RequirementGroup>
      <RequirementGroup id="learning" progress={learningGroupProgress} title="Learning & orientation" subtitle="Written reflections, orientation, pathway content, and profile" expanded={expandedGroups.has("learning")} onToggle={()=>toggleGroup("learning")}>
        <Task id="pathways-intro" number={6} title="Pathways to Credentials introduction" owner="Applicant" status={externalStatusLabel(externalEntry("pathways-intro"))} tone={externalEntry("pathways-intro")?.status==="verified"?"complete":externalEntry("pathways-intro")?.status==="needs_follow_up"?"attention":"manual"} open={open.has("pathways-intro")} onToggle={()=>toggle("pathways-intro")}>{externalTask("pathways-intro","Confirm the applicant completed the introductory Pathways to Credentials content.")}</Task>
        <Task id="our-statements" number={7} title="Our Statements" owner="Applicant" status="Written reflections" tone="active" open={open.has("our-statements")} onToggle={()=>toggle("our-statements")}>
        {canReviewStatements
          ?<ApplicantStatementReflectionsPanel applicationId={row.applicationId}/>
          :<p className="muted">The credentialing office reviews the applicant's written responses to the readings.</p>}
      </Task>
        <Task id="orientation" number={13} title="New Ministers Orientation" owner="Applicant" status={externalStatusLabel(externalEntry("orientation"))} tone={externalEntry("orientation")?.status==="verified"?"complete":externalEntry("orientation")?.status==="needs_follow_up"?"attention":"manual"} open={open.has("orientation")} onToggle={()=>toggle("orientation")}>{externalTask("orientation","Verify New Ministers Orientation completion against Pathwright before recording the outcome.")}</Task>
        <Task id="regional-orientation" number={15} title="Regional / Open Bible East pathway information" owner="Applicant" status={externalStatusLabel(externalEntry("regional-orientation"))} tone={externalEntry("regional-orientation")?.status==="verified"?"complete":externalEntry("regional-orientation")?.status==="needs_follow_up"?"attention":"manual"} open={open.has("regional-orientation")} onToggle={()=>toggle("regional-orientation")}>{externalTask("regional-orientation","Confirm the regional pathway content was completed before recording verification.")}</Task>
        <Task id="uniquely-you" number={16} title="Uniquely You profile" owner="Applicant"
          status={externalEntry("uniquely-you")?.status==="verified"?"Verified"
            :externalEntry("uniquely-you")?.status==="needs_follow_up"?"Needs follow-up"
            :materials?.documents.some(doc=>doc.kind==="uniquely_you")?"Received · Awaiting review":"Awaiting report"}
          tone={externalEntry("uniquely-you")?.status==="verified"?"complete":externalEntry("uniquely-you")?.status==="needs_follow_up"?"attention":"manual"}
          open={open.has("uniquely-you")} onToggle={()=>toggle("uniquely-you")}>
          {materials?.documents.some(doc=>doc.kind==="uniquely_you")
            ? <p className="muted">Full report uploaded. <button type="button" className="link" onClick={()=>focusTask("uploads")}>View report in Documents</button></p>
            : externalEntry("uniquely-you")?.status!=="verified" && <p className="muted">Waiting for the applicant's full report.</p>}
          <ApplicantUniquelyYouReview applicationId={row.applicationId}/>
          {externalTask("uniquely-you","Review the uploaded full report and submitted reflection before verifying.")}
        </Task>
      </RequirementGroup>
        </Phase>

    <Phase id="interview" state={phaseVisualState("interview")} collapsed={collapsedPhases.has("interview")} onToggle={()=>togglePhase("interview")} title="Phase 3 · Interview readiness" subtitle="The regional team confirms the file is complete, compiles the packet, and prepares the credential interview.">
      <Task id="packet" number={21} title="Compile & freeze pre-interview packet" owner="Regional credentialing staff" status={interviewStatus(row,"packet")} open={open.has("packet")} onToggle={()=>toggle("packet")}>{isNationalCommitteeAdmin?<p className="muted">The regional interview packet was prepared before the file reached National.</p>:<InterviewPacketPanel applicationId={row.applicationId} onChanged={refreshDetail}/>}</Task>
      <Task id="committee" number={22} title="Assign interview leader & build committee" owner="Regional credentialing staff / interview leader" status={interviewStatus(row,"committee")} open={open.has("committee")} onToggle={()=>toggle("committee")}>{isNationalCommitteeAdmin?<p className="muted">The regional interview committee completed this stage.</p>:<InterviewCommitteePanel applicationId={row.applicationId} onChanged={refreshDetail}/>}</Task>
      <Task id="interview" number={26} title="Credential interview" owner="Applicant / interview committee" status={interviewStatus(row,"interview")} open={open.has("interview")} onToggle={()=>toggle("interview")}>{isNationalCommitteeAdmin?<p className="muted">Completed as the final regional interview step.</p>:<InterviewWorkspacePanel applicationId={row.applicationId} onChanged={refreshDetail}/>}</Task>
      <MilestoneGroup title="Interview readiness and follow-up">
      <Task id="file-review" number={20} title="Credential file readiness review" owner="Regional credentialing staff" status={interviewStatus(row,"file")} open={open.has("file-review")} onToggle={()=>toggle("file-review")}><p className="muted">Confirm application, fee, uploads, education, references, doctrine, orientation, profiler, background check, and any conditional reviews are ready before the interview packet is released.</p></Task>
      <Task id="committee-composition" number={23} title="Confirm committee composition" owner="Interview leader" status={row.committeeStatus==="ready"||["in_progress","completed"].includes(row.committeeStatus||"")?"Complete":row.committeeStatus==="draft"?"Action required":"Waiting"} open={open.has("committee-composition")} onToggle={()=>toggle("committee-composition")}><p className="muted">Current standard: at least two Regional Board members, at least one Open Bible credentialed minister from the applicant's church/local area, at least three distinct members, and exactly one leader.</p></Task>
      <Task id="schedule" number={24} title="Schedule credential interview" owner="Interview leader / applicant" status={interviewStatus(row,"schedule")} open={open.has("schedule")} onToggle={()=>toggle("schedule")}><div className="staff-task-workspace-handoff"><p className="muted">Scheduling, applicant preparation, and interview records are handled in one workspace.</p><button className="btn btn-secondary" type="button" onClick={()=>openAndFocusStep("interview")}>Open interview workspace</button></div></Task>
      <Task id="committee-prep" number={25} title="Committee resource kit, pre-meeting & question assignments" owner="Interview committee" status={["in_progress","discussion_complete","completed"].includes(row.interviewStatus||"")?"Complete":row.interviewStatus==="scheduled"?"Action required":"Waiting"} open={open.has("committee-prep")} onToggle={()=>toggle("committee-prep")}><p className="muted">Committee reviews the confidential packet and Resource Kit, meets 20–30 minutes beforehand, aligns on concerns, and assigns questions before meeting with the applicant.</p></Task>
      <Task id="interview-report" number={27} title="Official Credential Applicant Interview Report" owner="Designated committee member" status={interviewStatus(row,"report")} open={open.has("interview-report")} onToggle={()=>toggle("interview-report")}><div className="staff-task-workspace-handoff"><p className="muted">One designated member records the official interview findings. Use the shared interview workspace to prepare the handoff.</p><button className="btn btn-secondary" type="button" onClick={()=>openAndFocusStep("interview")}>Open interview workspace</button></div></Task>
      </MilestoneGroup>
    </Phase>

    <Phase id="regional" state={phaseVisualState("regional")} collapsed={collapsedPhases.has("regional")} onToggle={()=>togglePhase("regional")} title="Phase 4 · Regional decision" subtitle="The interview recommendation becomes an official Regional Board action and the completed file is prepared for National.">
      <Task id="dr-board" number={30} title="Regional Board D&R action" owner="Regional Board, if applicable" status={boardStatus(row,"dr")} open={open.has("dr-board")} onToggle={()=>toggle("dr-board")}>{isNationalCommitteeAdmin?<p className="muted">Regional D&R Board action is completed in the regional credentialing workflow.</p>:<DRReviewPanel applicationId={row.applicationId} mode="board" onChanged={refreshDetail}/>}</Task>
      <MilestoneGroup title="Regional process milestones">
        <Task id="red-final" number={28} title="RED review of interview recommendation" owner="Regional Executive Director" status={boardStatus(row,"red")} open={open.has("red-final")} onToggle={()=>toggle("red-final")}><p className="muted">RED reviews the completed interview record and authorizes the file for Regional Board action, clarification, or hold.</p></Task>
        <Task id="regional-board" number={29} title="Regional Board credential vote" owner="Regional Board" status={boardStatus(row,"credential")} open={open.has("regional-board")} onToggle={()=>toggle("regional-board")}><p className="muted">The credential vote is an official Board action and remains separate from any D&R action.</p></Task>
        <Task id="post-interview-packet" number={31} title="Compile final regional / post-interview packet" owner="Regional credentialing staff" status={boardStatus(row,"packet")} open={open.has("post-interview-packet")} onToggle={()=>toggle("post-interview-packet")}><p className="muted">The final regional packet adds interview findings, RED authorization, Board actions, D&R action when applicable, and the remaining required documents to the credential file.</p></Task>
        <Task id="national-submit" number={32} title="Submit final credentialing packet to National" owner="Regional credentialing staff" status={boardStatus(row,"submit")} open={open.has("national-submit")} onToggle={()=>toggle("national-submit")}><p className="muted">After Regional Board approval, the frozen final packet and applicant file are handed to the National Credentialing Committee administration workflow.</p></Task>
      </MilestoneGroup>
    </Phase>

    <Phase id="national" state={phaseVisualState("national")} collapsed={collapsedPhases.has("national")} onToggle={()=>togglePhase("national")} title="Phase 5 · National & completion" subtitle="National review, committee action, applicant result, and credential completion.">
      {canNationalPrivateForms&&<>
        <Task id="sit" number={18} title="SIT Waiver — National Office" owner="National Office only"
          status="Confidential" tone="manual" open={open.has("sit")} onToggle={()=>toggle("sit")}>
          <SitWaiverPanel applicationId={row.applicationId} canDecide={true} onChanged={refreshDetail}/>
        </Task>
        <Task id="life-beneficiary" number={38} title="Life Benefit Plan — National Office" owner="National Office only"
          status="Confidential" tone="manual" open={open.has("life-beneficiary")} onToggle={()=>toggle("life-beneficiary")}>
          <NationalBeneficiaryPanel applicationId={row.applicationId}/>
        </Task>
      </>}
      <MilestoneGroup title="National decision and issuance milestones">
        <Task id="national-review" number={33} title="National office receives & reviews packet" owner="National Credentialing Committee Admin" status={boardStatus(row,"national-review")} open={open.has("national-review")} onToggle={()=>toggle("national-review")}><p className="muted">The National Credentialing Committee Admin receives the account/file only after Regional Board action and verifies the National packet is ready for committee consideration.</p></Task>
        <Task id="national-vote" number={34} title="National Credentialing Committee vote" owner="National Credentialing Committee" status={boardStatus(row,"national-vote")} open={open.has("national-vote")} onToggle={()=>toggle("national-vote")}><p className="muted">The National Committee's official decision will be recorded here when the National action workflow is built.</p></Task>
        <Task id="national-result" number={35} title="Record National Committee result" owner="National Credentialing Committee Admin" status={boardStatus(row,"result")} open={open.has("national-result")} onToggle={()=>toggle("national-result")}><p className="muted">The National admin records the official result so the credentialing file and applicant-facing pathway share the same outcome.</p></Task>
        <Task id="applicant-result" number={36} title="Applicant result displayed / communicated" owner="System / credentialing staff" status={boardStatus(row,"result")} open={open.has("applicant-result")} onToggle={()=>toggle("applicant-result")}><p className="muted">Once the National result is recorded, the applicant should see the outcome in their own pathway instead of waiting on a separate manual status update.</p></Task>
        <Task id="credential-issued" number={37} title="Credential issued & file completed" owner="National / credentialing administration" status={boardStatus(row,"issue")} open={open.has("credential-issued")} onToggle={()=>toggle("credential-issued")}><p className="muted">Credential issuance closes the active credentialing workflow and moves the file to completed status.</p></Task>
      </MilestoneGroup>
    </Phase>


  </div></FocusedStaffTaskContext.Provider></AttentionTaskContext.Provider>;
}
