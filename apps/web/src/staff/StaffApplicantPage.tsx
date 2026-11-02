import {useEffect,useMemo,useState} from "react";
import {Link,Navigate,useParams,useSearchParams} from "react-router-dom";
import {getLiveAuthSession} from "../lib/liveApplicant";
import {getLiveStaffContext,type LiveStaffContext,type StaffReferenceRow,getStaffApplicantReferences} from "../lib/references";
import {getStaffApplicantQueue,getStaffApplicant,type LiveStaffApplicantRow,type LiveStaffApplicant} from "../lib/staffApplicants";
import {actionAttentionLabel,credentialingProgress,nextApplicantAction,prettyWorkflow} from "../lib/credentialingProgress";
import {staffApplicantAttention} from "@shared/staff-admin-model.js";
import {getDRContext,type DRCase} from "../lib/drWorkflow";
import ApplicantCredentialingTimeline from "./ApplicantCredentialingTimeline";
import CredentialingPhaseTrack from "./CredentialingPhaseTrack";
import ApplicantPortrait from "./ApplicantPortrait";
import {getStaffExternalVerifications,type StaffExternalVerification} from "../lib/staffExternalVerifications";
import "./staff-applicant-overview.css";

export default function StaffApplicantPage(){
  const {id=""}=useParams();
  const [params]=useSearchParams();
  const initialStep=params.get("step");
  const [staff,setStaff]=useState<LiveStaffContext|null|undefined>(undefined);
  const [row,setRow]=useState<LiveStaffApplicantRow|null|undefined>(undefined);
  const [details,setDetails]=useState<LiveStaffApplicant|null>(null);
  const [references,setReferences]=useState<StaffReferenceRow[]>([]);
  const [external,setExternal]=useState<StaffExternalVerification[]>([]);
  const [referencesError,setReferencesError]=useState("");
  const [drCases,setDrCases]=useState<DRCase[]|null>(null);
  const [refreshing,setRefreshing]=useState(false);
  const [signedIn,setSignedIn]=useState(true);
  const [error,setError]=useState("");
  const [focusStep,setFocusStep]=useState<string|null>(null);
  const [focusRequest,setFocusRequest]=useState(0);
  const [showAllAttention,setShowAllAttention]=useState(false);

  function focusTask(step:string) {
    setFocusStep(step);
    setFocusRequest(value=>value+1);
  }
  async function refresh(){
    setRefreshing(true);
    try{
      const [queue,refs,verifications,applicant,dr]=await Promise.allSettled([
        getStaffApplicantQueue(),
        getStaffApplicantReferences(id),
        getStaffExternalVerifications(id),
        getStaffApplicant(id),
        getDRContext(id)
      ]);
      if(queue.status==="fulfilled"){
        setRow(queue.value.find(item=>item.applicationId===id)||null);
        setError("");
      }else{
        setError("Could not refresh the applicant status. Try Refresh again.");
      }
      if(refs.status==="fulfilled"){
        setReferences(refs.value);setReferencesError("");
      }else{
        setReferences([]);
        setReferencesError("Reference review status could not be refreshed.");
      }
      if(verifications.status==="fulfilled")setExternal(verifications.value);
      if(applicant.status==="fulfilled")setDetails(applicant.value);
      // A district director may see applicant progress but not confidential
      // marriage interviews. The aggregate D&R count remains available.
      setDrCases(dr.status==="fulfilled"?dr.value.cases:null);
    }finally{setRefreshing(false);}
  }

  useEffect(()=>{
    let current=true;
    void (async()=>{
      try {
        const auth=await getLiveAuthSession();
        if(!current)return;
        if(!auth){setSignedIn(false);return;}
        const nextStaff=await getLiveStaffContext();
        if(!current)return;
        setStaff(nextStaff);
        if(!nextStaff){setRow(null);return;}
        const rows=await getStaffApplicantQueue();
        if(!current)return;
        setRow(rows.find(item=>item.applicationId===id)||null);
        void getStaffApplicant(id).then(detail=>{if(current)setDetails(detail);}).catch(()=>undefined);
        void getStaffApplicantReferences(id).then(refs=>{
          if(current){setReferences(refs);setReferencesError("");}
        }).catch(err=>{if(current)setReferencesError(err instanceof Error?err.message:"Reference details unavailable.");});
        void getStaffExternalVerifications(id).then(records=>{if(current)setExternal(records);}).catch(()=>undefined);
        void getDRContext(id).then(context=>{if(current)setDrCases(context.cases);})
          .catch(()=>{if(current)setDrCases(null);});
      } catch(err) {
        if(current){setError(err instanceof Error?err.message:"Could not load this credentialing file.");setRow(null);}
      }
    })();
    return()=>{current=false;};
  },[id]);

  const progress=useMemo(()=>row?credentialingProgress(row):null,[row]);
  const next=useMemo(()=>row?nextApplicantAction(row):null,[row]);
  const attention=useMemo(()=>row?staffApplicantAttention(row,references,next,external,{drCases}):[],[row,references,next,external,drCases]);
  const visibleAttention=showAllAttention?attention:attention.slice(0,4);
  const attentionLabel=next?actionAttentionLabel(next.attention):null;

  if(!signedIn)return <Navigate to="/login" replace/>;
  if(staff===undefined||row===undefined)return <div className="wrap page-shell page-workspace"><p className="muted">Loading credentialing file…</p></div>;
  if(!staff)return <div className="wrap page-shell page-workspace"><div className="errors">This account does not have credentialing staff access.</div></div>;
  if(!row)return <div className="wrap page-shell page-workspace"><div className="errors">{error||"Applicant not found, or this file is not visible to your staff role."}</div><Link className="btn btn-secondary" to="/staff">Back to applicants</Link></div>;

  const legal=String(details?.gettingAcquaintedAnswers?.legalName||"");
  return <div className="wrap wide page-shell page-workspace staff-applicant-file">
    <div className="staff-applicant-file-head staff-applicant-overview-head">
      <ApplicantPortrait applicationId={id} applicantName={row.applicantName}/>
      <div className="staff-applicant-overview-identity">
        <Link className="back-link" to="/staff">← Applicants</Link>
        <h1>{row.applicantName}</h1>
        {legal && legal.toLowerCase()!==row.applicantName.toLowerCase()&&<p className="staff-overview-legal muted">Legal name: {legal}</p>}
        <p className="staff-overview-meta">{[row.credentialTypeName,row.regionName,row.districtName].filter(Boolean).join(" · ")}{row.pathwayVersionLabel&&<span className="staff-overview-version"> · Pathway {row.pathwayVersionLabel}</span>}</p>
        <div className="staff-overview-contact">
          {row.email&&<a href={"mailto:"+row.email}>{row.email}</a>}
          {details?.phone&&<a href={"tel:"+details.phone.replace(/[^\d+]/g,"")}>{details.phone}</a>}
        </div>
        <div className="staff-overview-quick-actions">
          <button type="button" onClick={()=>focusTask("notes")}>Staff notes ({row.noteCount||0})</button>
          <button type="button" onClick={()=>focusTask("application")}>Application</button>
          <button type="button" onClick={()=>focusTask("uploads")}>Documents</button>
          <button type="button" onClick={()=>focusTask("packet")}>Interview packet</button>
        </div>
      </div>
      <div className="applicant-status-stack">
        {attentionLabel&&next&&<span className={"attention-pill "+next.attention}>{attentionLabel}</span>}
        <div className="progress-num"><span>Status</span>{prettyWorkflow(row.workflowState)}</div>
      </div>
    </div>

    {error&&<div className="errors">{error}</div>}

    {progress&&<section className="applicant-file-progress staff-overview-progress" aria-label={"Credentialing progress: phase "+progress.phaseNumber+" of 5"}>
      <CredentialingPhaseTrack progress={progress}/>
      <div className="applicant-file-progress-copy">
        <div><strong>{progress.completed?"Credentialing complete":"Current: "+progress.phaseLabel}</strong><span>{progress.completed?"All five stages complete":"Stage "+progress.phaseNumber+" of 5"}</span></div>
      </div>
    </section>}

    {attention.length>0?
      <section className="staff-applicant-attention" aria-label="Items requiring attention">
        <div className="staff-applicant-attention-title">
          <div className="staff-applicant-attention-heading">
            <h2>Needs attention <span>{attention.length}</span></h2>
            <button type="button" className="link" disabled={refreshing} onClick={()=>void refresh()}>
              {refreshing?"Refreshing…":"Refresh"}
            </button>
          </div>
          <p className="muted">Decisions still needing action, with the owner and a direct link to the task.</p>
        </div>
        <div className="staff-attention-list">
          {visibleAttention.map(item=><button type="button" className="staff-attention-row" key={item.key}
            onClick={()=>focusTask(item.step)}>
            <span className="staff-attention-dot" aria-hidden="true"></span>
            <span className="staff-attention-main"><strong>{item.title}</strong><small>{item.detail}</small></span>
            <span className="staff-attention-owner">{item.owner}</span>
            <span className="staff-attention-arrow" aria-hidden="true">›</span>
          </button>)}
        </div>
        {attention.length>4&&<button className="staff-attention-more" type="button" onClick={()=>setShowAllAttention(x=>!x)}>
          {showAllAttention?"Show fewer":"Show "+(attention.length-4)+" more"}
        </button>}
      </section>:
      <section className="staff-applicant-attention empty">
        <strong>No staff actions currently need attention.</strong>
        <p className="muted">Applicant and external requirements may still be in progress; see the pathway below.</p>
      </section>}
    {referencesError&&<p className="muted staff-overview-caveat" role="status">{referencesError} Refresh to retry; other statuses remain visible.</p>}
    {Boolean(details?.history?.length)&&<details className="staff-recent-activity">
      <summary>Recent activity <small>{details?.history?.length||0} events</small></summary>
      <ol>{[...(details?.history||[])].sort((a,b)=>new Date(b.at).getTime()-new Date(a.at).getTime())
        .slice(0,6).map((event,index)=><li key={event.at+"-"+index}>
          <span>{prettyWorkflow(event.action).replace(/^Red /,"RED ")}</span>
          <time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time>
        </li>)}</ol>
    </details>}

    <ApplicantCredentialingTimeline
      row={row}
      staff={staff}
      initialStep={initialStep}
      focusStep={focusStep}
      focusRequest={focusRequest}
      onChanged={refresh}
    />
  </div>;
}
