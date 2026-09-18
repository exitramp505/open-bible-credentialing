import {useEffect,useMemo,useState} from "react";
import {Link,Navigate,useParams,useSearchParams} from "react-router-dom";
import {getLiveAuthSession} from "../lib/liveApplicant";
import {getLiveStaffContext,type LiveStaffContext} from "../lib/references";
import {getStaffApplicantQueue,type LiveStaffApplicantRow} from "../lib/staffApplicants";
import {actionAttentionLabel,credentialingProgress,nextApplicantAction,prettyWorkflow} from "../lib/credentialingProgress";
import ApplicantCredentialingTimeline from "./ApplicantCredentialingTimeline";
import CredentialingPhaseTrack from "./CredentialingPhaseTrack";

export default function StaffApplicantPage(){
  const {id=""}=useParams();
  const [params]=useSearchParams();
  const initialStep=params.get("step");
  const [staff,setStaff]=useState<LiveStaffContext|null|undefined>(undefined);
  const [row,setRow]=useState<LiveStaffApplicantRow|null|undefined>(undefined);
  const [signedIn,setSignedIn]=useState(true);
  const [error,setError]=useState("");

  async function refresh(){
    const rows=await getStaffApplicantQueue();
    setRow(rows.find((item)=>item.applicationId===id)||null);
  }

  useEffect(()=>{let current=true;void (async()=>{
    try{
      const auth=await getLiveAuthSession();
      if(!current)return;
      if(!auth){setSignedIn(false);return;}
      const nextStaff=await getLiveStaffContext();
      if(!current)return;
      setStaff(nextStaff);
      if(nextStaff){
        const rows=await getStaffApplicantQueue();
        if(current)setRow(rows.find((item)=>item.applicationId===id)||null);
      }else setRow(null);
    }catch(err){
      if(current){setError(err instanceof Error?err.message:"Could not load this credentialing file.");setRow(null);}
    }
  })();return()=>{current=false;};},[id]);

  const progress=useMemo(()=>row?credentialingProgress(row):null,[row]);
  const next=useMemo(()=>row?nextApplicantAction(row):null,[row]);
  const attentionLabel=next?actionAttentionLabel(next.attention):null;

  if(!signedIn)return <Navigate to="/login" replace/>;
  if(staff===undefined||row===undefined)return <div className="wrap page-shell page-workspace"><p className="muted">Loading credentialing file…</p></div>;
  if(!staff)return <div className="wrap page-shell page-workspace"><div className="errors">This account does not have credentialing staff access.</div></div>;
  if(!row)return <div className="wrap page-shell page-workspace"><div className="errors">{error||"Applicant not found, or this file is not visible to your staff role."}</div><Link className="btn btn-secondary" to="/staff">Back to applicants</Link></div>;

  return <div className="wrap wide page-shell page-workspace staff-applicant-file">
    <div className="staff-applicant-file-head">
      <div>
        <Link className="back-link" to="/staff">← Applicants</Link>
        <p className="eyebrow">{row.displayId} · {row.regionName||"Region pending"}{row.districtCode?" · "+row.districtCode:""}</p>
        <h1>{row.applicantName}</h1>
        <p className="muted">{row.email}{row.credentialTypeName?" · "+row.credentialTypeName:""}</p>
      </div>
      <div className="applicant-status-stack">
        {attentionLabel&&next&&<span className={"attention-pill "+next.attention}>{attentionLabel}</span>}
        <div className="progress-num"><span>Status</span>{prettyWorkflow(row.workflowState)}</div>
      </div>
    </div>

    {error&&<div className="errors">{error}</div>}

    {progress&&<section className="applicant-file-progress" aria-label={"Credentialing progress: phase "+progress.phaseNumber+" of 5"}>
      <CredentialingPhaseTrack progress={progress}/>
      <div className="applicant-file-progress-copy">
        <div><strong>{progress.completed?"Credentialing complete":"Current: "+progress.phaseLabel}</strong><span>{progress.completed?"All five stages complete":"Stage "+progress.phaseNumber+" of 5"}</span></div>
        <span className="muted">All requirements remain visible below, including applicant-owned and conditional tasks.</span>
      </div>
    </section>}

    {next&&<Link className="applicant-file-next" to={"/staff/"+row.applicationId+"?step="+encodeURIComponent(next.step)}>
      <span><small>Do next</small><strong>{next.label}</strong><em>{next.owner}</em></span>
      <span aria-hidden="true">↓</span>
    </Link>}

    <ApplicantCredentialingTimeline
      row={row}
      staff={staff}
      initialStep={initialStep}
      onChanged={refresh}
    />
  </div>;
}
