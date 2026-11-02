import {useEffect,useMemo,useState,type ReactNode} from "react";
import {
  getStaffApplicant,
  resendStaffInvite,
  sendLiveApplicantInvite,
  transitionStaffIntake,
  type LiveStaffApplicant,
  type LiveStaffApplicantRow
} from "../lib/staffApplicants";
import type {LiveStaffContext} from "../lib/references";
import BackgroundCheckPanel from "./BackgroundCheckPanel";
import SitWaiverPanel from "./SitWaiverPanel";
import InterviewPacketPanel from "./InterviewPacketPanel";
import InterviewCommitteePanel from "./InterviewCommitteePanel";
import InterviewWorkspacePanel from "./InterviewWorkspacePanel";
import ApplicantReferencesStep from "./ApplicantReferencesStep";
import ApplicantDoctrineStep from "./ApplicantDoctrineStep";
import ApplicantNotesPanel from "./ApplicantNotesPanel";

type Answers=Record<string,unknown>;
type StepKey="intake"|"application"|"references"|"doctrine"|"dr"|"sit"|"packet"|"background"|"interview"|"board"|"notes";

function pretty(value:string|null|undefined){
  return String(value||"Not started").replaceAll("_"," ").replace(/\b\w/g,(letter)=>letter.toUpperCase());
}

function text(value:unknown){
  if(value===true)return "Yes";
  if(value===false)return "No";
  return String(value||"").trim();
}

function Field({label,value}:{label:string;value:unknown}){
  const rendered=text(value);
  if(!rendered)return null;
  return <div className="file-block"><p className="label">{label}</p><p>{rendered}</p></div>;
}

function nextAction(row:LiveStaffApplicantRow):{label:string;step:StepKey;owner:string}{
  if(row.workflowState==="awaiting_routing")return {label:"Route Getting Acquainted",step:"intake",owner:"Regional staff"};
  if(row.workflowState==="awaiting_district_review")return {label:"District Director review",step:"intake",owner:"District Director"};
  if(row.workflowState==="awaiting_red_review"||row.workflowState==="red_exception_review")return {label:"RED review",step:"intake",owner:"Regional Executive Director"};

  if(["awaiting_grading","grading_in_progress"].includes(row.doctrineStatus||""))return {label:"Grade doctrinal assessment",step:"doctrine",owner:"Doctrine reviewer"};
  if(row.doctrineStatus==="referred_to_red")return {label:"Review doctrine result",step:"doctrine",owner:"RED"};
  if(row.sitWaiverStatus==="submitted")return {label:"Review SIT waiver",step:"sit",owner:"RED"};
  if(["report_received","follow_up_required","applicant_reported_complete","under_review"].includes(row.backgroundStatus||""))return {label:"Review background check",step:"background",owner:"Regional staff"};

  if(row.workflowState==="awaiting_staff_review"&&row.packetStatus!=="frozen")return {label:"Prepare interview packet",step:"packet",owner:"Regional staff"};
  if(["ready_for_interview","interview_scheduled"].includes(row.workflowState)||["draft","ready","in_progress"].includes(row.committeeStatus||"")||["scheduled","in_progress","discussion_complete"].includes(row.interviewStatus||"")){
    return {label:row.interviewStatus==="discussion_complete"?"Interview report is next":"Prepare credential interview",step:"interview",owner:"Interview team"};
  }
  if(row.workflowState==="awaiting_regional_board")return {label:"Regional Board action",step:"board",owner:"RED / Board"};
  if(row.workflowState==="awaiting_national")return {label:"National processing",step:"board",owner:"National"};
  if(row.workflowState==="approved")return {label:"Issue credential",step:"board",owner:"Credentialing staff"};
  if(row.workflowState==="invited")return {label:"Waiting for applicant account",step:"application",owner:"Applicant"};
  if(row.workflowState==="active_pathway"){
    if(row.referencesStatus&&row.referencesStatus!=="completed")return {label:"References in progress",step:"references",owner:"Applicant & references"};
    if(row.doctrineStatus&&row.doctrineStatus!=="completed")return {label:"Doctrine in progress",step:"doctrine",owner:"Applicant / staff"};
    return {label:"Applicant pathway in progress",step:"application",owner:"Applicant"};
  }
  if(row.workflowState==="credentialed")return {label:"Credentialing complete",step:"board",owner:"Complete"};
  if(["declined","withdrawn","archived"].includes(row.workflowState))return {label:pretty(row.workflowState),step:"notes",owner:"Closed file"};
  return {label:pretty(row.workflowState),step:"application",owner:"Credentialing staff"};
}

function stepStatus(row:LiveStaffApplicantRow,key:StepKey){
  if(key==="intake"){
    if(["awaiting_routing","awaiting_district_review","awaiting_red_review","red_exception_review"].includes(row.workflowState))return pretty(row.workflowState);
    return "Complete";
  }
  if(key==="application")return pretty(row.workflowState);
  if(key==="references")return pretty(row.referencesStatus);
  if(key==="doctrine")return pretty(row.doctrineStatus);
  if(key==="dr")return row.drOpenCount>0?String(row.drOpenCount)+" open":"None";
  if(key==="sit")return pretty(row.sitWaiverStatus);
  if(key==="packet")return pretty(row.packetStatus);
  if(key==="background")return pretty(row.backgroundStatus);
  if(key==="interview")return pretty(row.interviewStatus||row.committeeStatus);
  if(key==="board"){
    if(row.workflowState==="awaiting_regional_board")return "Regional Board";
    if(row.workflowState==="awaiting_national")return "National";
    if(row.workflowState==="approved")return "Issue credential";
    if(row.workflowState==="credentialed")return "Complete";
    return "Not started";
  }
  return row.noteCount?String(row.noteCount)+" notes":"No notes";
}

function Step({
  stepKey,label,status,open,onToggle,children,attention
}:{
  stepKey:StepKey;label:string;status:string;open:boolean;onToggle:()=>void;children:ReactNode;attention?:boolean
}){
  return <section id={"applicant-step-"+stepKey} className={"management-step"+(attention?" attention":"")+(open?" open":"")}>
    <button type="button" className="management-step-toggle" aria-expanded={open} onClick={onToggle}>
      <span className="management-step-title">{label}</span>
      <span className={"step-status"+(attention?" attention":"")}>{status}</span>
      <span className="management-step-chevron">{open?"−":"+"}</span>
    </button>
    {open&&<div className="management-step-body">{children}</div>}
  </section>;
}

export default function ApplicantManagementCard({
  row,staff,initialStep,onChanged
}:{
  row:LiveStaffApplicantRow;
  staff:LiveStaffContext;
  initialStep?:string|null;
  onChanged?:()=>void|Promise<void>;
}){
  const [expanded,setExpanded]=useState(Boolean(initialStep));
  const [openSteps,setOpenSteps]=useState<Set<StepKey>>(()=>new Set(initialStep?[initialStep as StepKey]:[]));
  const [detail,setDetail]=useState<LiveStaffApplicant|null>(null);
  const [loadingDetail,setLoadingDetail]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [districtId,setDistrictId]=useState("");
  const [credentialTypeCode,setCredentialTypeCode]=useState("");
  const [actionNote,setActionNote]=useState("");
  const [inviteUrl,setInviteUrl]=useState("");
  const [noteCount,setNoteCount]=useState(row.noteCount||0);

  const roles=useMemo(()=>new Set(staff.roles.map((item)=>item.role)),[staff.roles]);
  const canManage=roles.has("national_administrator")||roles.has("credentialing_manager");
  const canDistrict=canManage||roles.has("district_director");
  const canRed=canManage||roles.has("red")||roles.has("national_administrator");
  const canSitDecide=roles.has("red");
  const canBackgroundReports=canManage||roles.has("regional_administrator")||roles.has("red");
  const canResolveDoctrineRed=roles.has("national_administrator")||roles.has("credentialing_manager")||roles.has("regional_administrator")||roles.has("red");
  const isNationalCommitteeAdmin=roles.has("national_credentialing_committee_admin")&&!roles.has("national_administrator");
  const next=nextAction(row);

  async function ensureDetail(){
    if(detail||loadingDetail)return detail;
    setLoadingDetail(true);
    try{
      const nextDetail=await getStaffApplicant(row.applicationId);
      setDetail(nextDetail);
      if(nextDetail){
        setDistrictId(nextDetail.districtId||nextDetail.districtOptions[0]?.id||"");
        setCredentialTypeCode(nextDetail.credentialTypeCode||nextDetail.credentialTypeOptions[0]?.code||"");
      }
      return nextDetail;
    }catch(err){
      setError(err instanceof Error?err.message:"Could not load this applicant.");
      return null;
    }finally{setLoadingDetail(false);}
  }

  useEffect(()=>{
    if(!initialStep)return;
    const key=initialStep as StepKey;
    setExpanded(true);
    setOpenSteps((current)=>new Set(current).add(key));
    void ensureDetail();
    requestAnimationFrame(()=>document.getElementById("applicant-"+row.applicationId)?.scrollIntoView({behavior:"smooth",block:"start"}));
  },[initialStep,row.applicationId]);

  async function openStep(key:StepKey){
    setExpanded(true);
    setOpenSteps((current)=>{
      const nextSet=new Set(current);
      if(nextSet.has(key))nextSet.delete(key);else nextSet.add(key);
      return nextSet;
    });
    if(key==="intake"||key==="application")await ensureDetail();
  }

  async function goNext(){
    setExpanded(true);
    setOpenSteps((current)=>new Set(current).add(next.step));
    if(next.step==="intake"||next.step==="application")await ensureDetail();
    requestAnimationFrame(()=>document.getElementById("applicant-"+row.applicationId+"-"+next.step)?.scrollIntoView({behavior:"smooth",block:"center"}));
  }

  async function refreshDetail(){
    const nextDetail=await getStaffApplicant(row.applicationId);
    setDetail(nextDetail);
    if(nextDetail){
      setDistrictId(nextDetail.districtId||nextDetail.districtOptions[0]?.id||"");
      setCredentialTypeCode(nextDetail.credentialTypeCode||nextDetail.credentialTypeOptions[0]?.code||"");
    }
    await onChanged?.();
  }

  async function act(action:string){
    const current=detail||await ensureDetail();
    if(!current)return;
    if(["cm_decline_intake","dd_decline_intake","red_decline_intake"].includes(action)&&!actionNote.trim()){
      setError("Add a short note explaining the decline.");return;
    }
    if(["confirm_routing_to_district","confirm_routing_with_exception"].includes(action)&&!districtId){
      setError("Choose a district first.");return;
    }
    if(action==="red_approve_intake"&&!credentialTypeCode){
      setError("Choose the credential type before approving.");return;
    }

    setBusy(true);setError("");setNotice("");setInviteUrl("");
    try{
      const result=await transitionStaffIntake({
        applicationId:current.applicationId,
        action,
        districtId,
        credentialTypeCode,
        note:actionNote.trim()||null
      });
      setActionNote("");
      if(result.inviteToken&&result.inviteEmail){
        const mail=await sendLiveApplicantInvite({
          email:result.inviteEmail,
          applicantName:current.applicantName,
          token:result.inviteToken,
          regionName:current.regionName
        });
        setInviteUrl(mail.inviteUrl);
        setNotice(mail.sent?"Applicant approved and invitation emailed to "+result.inviteEmail+".":"Applicant approved. The invitation is ready, but email was not sent: "+mail.reason);
      }else{
        setNotice("Applicant record updated.");
      }
      await refreshDetail();
    }catch(err){
      setError(err instanceof Error?err.message:"Could not update this applicant.");
    }finally{setBusy(false);}
  }

  async function resendInvite(){
    const current=detail||await ensureDetail();
    if(!current)return;
    setBusy(true);setError("");setNotice("");
    try{
      const result=await resendStaffInvite(current.applicationId);
      const mail=await sendLiveApplicantInvite({
        email:result.inviteEmail,
        applicantName:current.applicantName,
        token:result.inviteToken,
        regionName:current.regionName
      });
      setInviteUrl(mail.inviteUrl);
      setNotice(mail.sent?"A new invitation was emailed to "+result.inviteEmail+".":"A new invitation is ready, but email was not sent: "+mail.reason);
      await refreshDetail();
    }catch(err){setError(err instanceof Error?err.message:"Could not resend the invitation.");}
    finally{setBusy(false);}
  }

  const answers=(detail?.gettingAcquaintedAnswers||{}) as Answers;
  const address=(answers.address||{}) as Record<string,unknown>;
  const pastor=(answers.pastor||{}) as Record<string,unknown>;
  const marital=(answers.marital||{}) as Record<string,unknown>;

  return <article id={"applicant-"+row.applicationId} className={"applicant-card inline-manage"+(row.needsDistrict?" needs-region":"")}>
    <header className="applicant-head">
      <div>
        <h2 className="applicant-card-name">{row.applicantName}</h2>
        <div className="meta">{row.regionName||"Region not set"}{row.districtCode?" · "+row.districtCode:""}{" · "}{row.credentialTypeName||"Credential type pending"}</div>
        <div className="muted">{row.email}</div>
        {row.hasOpenException&&<p className="region-flag">Additional regional review required</p>}
      </div>
      <div className="progress-num"><span>Status</span>{pretty(row.workflowState)}</div>
    </header>

    <button type="button" className="applicant-do-next" onClick={()=>void goNext()}>
      <span><small>Do next</small><strong>{next.label}</strong><em>{next.owner}</em></span>
      <span className="applicant-do-next-arrow">→</span>
    </button>

    <div className="applicant-card-tools">
      <button type="button" className="link" onClick={()=>{setExpanded((value)=>!value);if(!expanded)void ensureDetail();}}>{expanded?"Hide steps":"View steps"}</button>
      {noteCount>0&&<span className="muted">{noteCount} note{noteCount===1?"":"s"}</span>}
      <span className="muted">Updated {new Date(row.updatedAt).toLocaleString()}</span>
    </div>

    {expanded&&<div className="applicant-management-steps">
      {error&&<div className="errors" style={{marginBottom:12}}>{error}</div>}
      {notice&&<div className="ok" style={{marginBottom:12}}>{notice}</div>}
      {inviteUrl&&<div className="committee-access-box" style={{marginBottom:12}}>
        <strong>Applicant invitation</strong>
        <input readOnly value={inviteUrl}/>
        <div className="actions"><button type="button" className="btn btn-secondary" onClick={()=>void navigator.clipboard.writeText(inviteUrl)}>Copy invitation link</button></div>
      </div>}

      {!isNationalCommitteeAdmin&&<>
      <div id={"applicant-"+row.applicationId+"-intake"}>
        <Step stepKey="intake" label="Getting Acquainted & intake" status={stepStatus(row,"intake")} attention={next.step==="intake"} open={openSteps.has("intake")} onToggle={()=>void openStep("intake")}>
          {loadingDetail&&!detail?<p className="muted">Loading intake…</p>:detail?<>
            {detail.workflowState==="awaiting_routing"&&canManage&&<>
              <h3>Route Getting Acquainted</h3>
              <label>District<select value={districtId} onChange={(event)=>setDistrictId(event.target.value)}><option value="">Choose district</option>{detail.districtOptions.map((item)=><option key={item.id} value={item.id}>{item.code} — {item.name}</option>)}</select></label>
              <label>Staff note<textarea value={actionNote} onChange={(event)=>setActionNote(event.target.value)} placeholder="Optional unless declining"/></label>
              <div className="actions"><button className="btn btn-primary" disabled={busy||!districtId} onClick={()=>void act("confirm_routing_to_district")}>Send to District Director</button>{detail.hasOpenException&&<button className="btn btn-secondary" disabled={busy||!districtId} onClick={()=>void act("confirm_routing_with_exception")}>Send to RED exception review</button>}<button className="btn btn-secondary" disabled={busy} onClick={()=>void act("cm_decline_intake")}>Decline</button></div>
            </>}
            {detail.workflowState==="awaiting_district_review"&&canDistrict&&<>
              <h3>District Director review</h3>
              <p className="muted">Review Getting Acquainted below, then approve for RED review or decline with a note.</p>
              <label>Review note<textarea value={actionNote} onChange={(event)=>setActionNote(event.target.value)}/></label>
              <div className="actions"><button className="btn btn-primary" disabled={busy} onClick={()=>void act("dd_approve_intake")}>Approve → RED review</button><button className="btn btn-secondary" disabled={busy} onClick={()=>void act("dd_decline_intake")}>Decline</button></div>
            </>}
            {(detail.workflowState==="awaiting_red_review"||detail.workflowState==="red_exception_review")&&canRed&&<>
              <h3>Regional Executive Director review</h3>
              <label>Credential type<select value={credentialTypeCode} onChange={(event)=>setCredentialTypeCode(event.target.value)}><option value="">Choose credential type</option>{detail.credentialTypeOptions.map((item)=><option key={item.id} value={item.code}>{item.name}</option>)}</select></label>
              <label>Review note<textarea value={actionNote} onChange={(event)=>setActionNote(event.target.value)}/></label>
              <div className="actions"><button className="btn btn-primary" disabled={busy||!credentialTypeCode} onClick={()=>void act("red_approve_intake")}>Approve and invite applicant</button><button className="btn btn-secondary" disabled={busy} onClick={()=>void act("red_decline_intake")}>Decline</button></div>
            </>}
            {detail.workflowState==="invited"&&<><h3>Waiting for applicant account</h3><p className="muted">The applicant must create the credentialing account from the secure invitation.</p>{canRed&&<button className="btn btn-secondary" disabled={busy} onClick={()=>void resendInvite()}>Create and send a new invitation</button>}</>}
            <details className="ga-in-stage" style={{marginTop:14}}>
              <summary>Getting Acquainted responses</summary>
              <div className="file-panel">
                <section><h3>Applicant contact</h3><Field label="Legal name" value={answers.legalName}/><Field label="Preferred name" value={answers.preferredName}/><Field label="Email" value={answers.email}/><Field label="Phone" value={answers.phone}/><Field label="Date of birth" value={answers.dateOfBirth}/><Field label="Country of birth" value={answers.countryOfBirth}/><Field label="Address" value={[address.line1,address.line2,address.city,address.state,address.postalCode].filter(Boolean).join(", ")}/></section>
                <section><h3>Church and Open Bible</h3><Field label="Church" value={answers.churchName}/><Field label="Pastor" value={pastor.name}/><Field label="Pastor phone" value={pastor.phone}/><Field label="Pastor email" value={pastor.email}/><Field label="Pastor supportive" value={pastor.supportive}/><Field label="Why interested" value={answers.whyInterested}/><Field label="How they learned about Open Bible" value={answers.howLearnedAboutOpenBible}/><Field label="Length of fellowship" value={answers.fellowshipLength}/></section>
                <section><h3>Call and preparation</h3><Field label="God's call" value={answers.godsCall}/><Field label="Why seeking a credential" value={answers.whySeekingCredential}/><Field label="Ministry preparation" value={answers.ministryPreparation}/><Field label="Education and ministry training" value={answers.ministryEducation}/><Field label="Family attitude toward ministry" value={answers.familyAttitude}/></section>
                <section><h3>Family</h3><Field label="Marital status" value={marital.status}/><Field label="Spouse" value={answers.spouseName}/></section>
              </div>
            </details>
          </>:<p className="muted">Open this step to load intake details.</p>}
        </Step>
      </div>

      <div id={"applicant-"+row.applicationId+"-application"}>
        <Step stepKey="application" label="Application & pathway" status={stepStatus(row,"application")} attention={next.step==="application"} open={openSteps.has("application")} onToggle={()=>void openStep("application")}>
          {row.workflowState==="active_pathway"?<p>The applicant is completing the credentialing pathway. Expand the individual steps below to work the pieces that require staff attention.</p>:row.workflowState==="invited"?<p>The applicant has been approved and is waiting to create an account from the invitation.</p>:<p className="muted">Current workflow: {pretty(row.workflowState)}.</p>}
        </Step>
      </div>

      <div id={"applicant-"+row.applicationId+"-references"}>
        <Step stepKey="references" label="References" status={stepStatus(row,"references")} attention={next.step==="references"} open={openSteps.has("references")} onToggle={()=>void openStep("references")}>
          <ApplicantReferencesStep applicationId={row.applicationId} canReview={canManage||canRed||roles.has("regional_administrator")||roles.has("district_director")}/>
        </Step>
      </div>

      <div id={"applicant-"+row.applicationId+"-doctrine"}>
        <Step stepKey="doctrine" label="Doctrinal Assessment" status={stepStatus(row,"doctrine")} attention={next.step==="doctrine"} open={openSteps.has("doctrine")} onToggle={()=>void openStep("doctrine")}>
          <ApplicantDoctrineStep applicationId={row.applicationId} canResolveRed={canResolveDoctrineRed}/>
        </Step>
      </div>

      {row.drOpenCount>0&&<div id={"applicant-"+row.applicationId+"-dr"}>
        <Step stepKey="dr" label="Divorce & Remarriage" status={stepStatus(row,"dr")} open={openSteps.has("dr")} onToggle={()=>void openStep("dr")}>
          <div className="errors">{row.drOpenCount} D&amp;R case{row.drOpenCount===1?"":"s"} remain open on this credential file.</div>
          <p className="muted">The D&amp;R dependency is part of this applicant record and remains separate from the credential vote.</p>
        </Step>
      </div>}

      <div id={"applicant-"+row.applicationId+"-sit"}>
        <Step stepKey="sit" label="Secular Income Tithe Waiver" status={stepStatus(row,"sit")} attention={next.step==="sit"} open={openSteps.has("sit")} onToggle={()=>void openStep("sit")}>
          <SitWaiverPanel applicationId={row.applicationId} canDecide={canSitDecide}/>
        </Step>
      </div>

      <div id={"applicant-"+row.applicationId+"-packet"}>
        <Step stepKey="packet" label="Interview packet" status={stepStatus(row,"packet")} attention={next.step==="packet"} open={openSteps.has("packet")} onToggle={()=>void openStep("packet")}>
          <InterviewPacketPanel applicationId={row.applicationId}/>
        </Step>
      </div>

      <div id={"applicant-"+row.applicationId+"-background"}>
        <Step stepKey="background" label="Background check" status={stepStatus(row,"background")} attention={next.step==="background"} open={openSteps.has("background")} onToggle={()=>void openStep("background")}>
          {canBackgroundReports?<BackgroundCheckPanel applicationId={row.applicationId}/>:<p className="muted">Status: {pretty(row.backgroundStatus)}. Protected reports are only available to authorized regional credentialing staff.</p>}
        </Step>
      </div>

      <div id={"applicant-"+row.applicationId+"-interview"}>
        <Step stepKey="interview" label="Credential interview" status={stepStatus(row,"interview")} attention={next.step==="interview"} open={openSteps.has("interview")} onToggle={()=>void openStep("interview")}>
          <InterviewCommitteePanel applicationId={row.applicationId}/>
          <InterviewWorkspacePanel applicationId={row.applicationId}/>
        </Step>
      </div>

      </>}

      <div id={"applicant-"+row.applicationId+"-board"}>
        <Step stepKey="board" label={isNationalCommitteeAdmin?"National credentialing":"Board & National"} status={stepStatus(row,"board")} attention={next.step==="board"} open={openSteps.has("board")} onToggle={()=>void openStep("board")}>
          {isNationalCommitteeAdmin
            ? <><p className="muted">This file reached National after Regional Board action. The final credentialing packet and National Committee result controls will live in this section as the National handoff workflow is completed.</p><div className="req-row"><span>National status</span><strong>{pretty(row.workflowState)}</strong></div></>
            : <><p className="muted">Credential action, any required D&amp;R action, and National processing remain separate official actions in the file.</p><div className="req-row"><span>Current workflow</span><strong>{pretty(row.workflowState)}</strong></div></>}
        </Step>
      </div>

      <div id={"applicant-"+row.applicationId+"-notes"}>
        <Step stepKey="notes" label="Staff notes" status={noteCount?String(noteCount)+" notes":"No notes"} attention={next.step==="notes"} open={openSteps.has("notes")} onToggle={()=>void openStep("notes")}>
          <ApplicantNotesPanel applicationId={row.applicationId} onCountChange={setNoteCount}/>
        </Step>
      </div>
    </div>}
  </article>;
}
