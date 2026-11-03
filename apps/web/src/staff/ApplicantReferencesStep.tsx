import {formatStamp} from "../lib/format";
import {useEffect,useState} from "react";
import {getStaffApplicantReferences,type StaffReferenceRow} from "../lib/references";
import {referenceAttentionReasons,referenceAttentionState,referenceQuestions} from "@shared/reference-review.js";
import ReferenceAttentionReview from "./ReferenceAttentionReview";
import {ResponseField,ResponseSection,StaffResponseView} from "../components/StaffResponseView";

function pretty(value:string){return value.replaceAll("_"," ").replace(/\b\w/g,(m)=>m.toUpperCase());}

export default function ApplicantReferencesStep({
  applicationId,canReview,applicantEmail="",focusReviewRequest=0,onChanged
}:{
  applicationId:string;canReview:boolean;applicantEmail?:string;
  focusReviewRequest?:number;onChanged?:()=>Promise<void>|void;
}) {
  const [rows,setRows]=useState<StaffReferenceRow[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");

  async function refresh(){
    try{setRows(await getStaffApplicantReferences(applicationId));setError("");}
    catch(err){setError(err instanceof Error?err.message:"Could not load references.");}
  }

  useEffect(()=>{
    let active=true;
    void getStaffApplicantReferences(applicationId)
      .then(next=>{if(active)setRows(next);})
      .catch(err=>{if(active)setError(err instanceof Error?err.message:"Could not load references.");})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[applicationId]);

  // A shortcut from Needs attention must land at the specific unresolved
  // confidential reference, not simply open a list of collapsed cards.
  useEffect(()=>{
    if(!focusReviewRequest||loading)return;
    const first=rows.find(row=>row.status==="submitted"&&referenceAttentionState(row).needsAction)
      ||rows.find(row=>["expired","delivery_failed"].includes(row.status));
    if(!first)return;
    const target=document.getElementById("reference-"+first.requestId) as HTMLDetailsElement|null;
    if(target){
      target.open=true;
      requestAnimationFrame(()=>target.scrollIntoView({behavior:"smooth",block:"nearest"}));
    }
  },[focusReviewRequest,rows,loading]);

  async function refreshParent(){
    await refresh();
    await onChanged?.();
  }

  if(loading)return <p className="muted">Loading references…</p>;
  if(error)return <div className="errors">{error}</div>;
  if(!rows.length)return <p className="muted">No reference requests are open for this applicant yet.</p>;

  const submitted=rows.filter(row=>row.status==="submitted").length;
  const unresolved=rows.filter(row=>referenceAttentionState(row).needsAction).length;
  return <div className="inline-management-panel">
    <div className="req-row">
      <span>{submitted} of {rows.length} submitted{unresolved>0?` · ${unresolved} need${unresolved===1?"s":""} action`:""}</span>
      <button className="link" type="button" onClick={()=>void refreshParent()}>Refresh</button>
    </div>
    <div className="inline-reference-list">{rows.map(row=>{
      const reasons=referenceAttentionReasons(row.flags||{},row.answers||{});
      const attention=referenceAttentionState(row);
      const requiresResend=["expired","delivery_failed"].includes(row.status);
      return <details className="inline-substep" key={row.requestId} id={"reference-"+row.requestId}>
        <summary>
          <span><strong>{pretty(row.referenceType)}</strong> · {row.recipientName}</span>
          <span className={attention.needsAction?"pill warn":"pill"}>{attention.label}</span>
        </summary>
        <div className="inline-substep-body">
          <p className="muted">{row.recipientEmail}{row.submittedAt?" · Completed "+formatStamp(row.submittedAt):""}</p>
          {reasons.length>0&&<div className="staff-reference-attention">
            <strong>{attention.needsAction?"Why this reference needs attention":"Original concern — review completed"}</strong>
            <ul>{reasons.map(reason=><li key={reason.key}><strong>{reason.title}</strong>{reason.detail&&<p>{reason.detail}</p>}</li>)}</ul>
          </div>}
          {reasons.length>0&&row.status==="submitted"&&
            <ReferenceAttentionReview reference={row} canReview={canReview} onSaved={refreshParent}/>}
          {requiresResend&&<div className="staff-reference-recovery">
            <p className="muted">This request failed or expired. The applicant can resend or replace it from their References step.</p>
            {applicantEmail&&<a className="link" href={"mailto:"+applicantEmail+
              "?subject="+encodeURIComponent("Open Bible credentialing reference request")+
              "&body="+encodeURIComponent("Hello, one of your reference requests could not be completed. Please sign in to the Credentialing Pathway, open References, and resend or replace the request. Thank you.")}>
              Email applicant about this request</a>}
          </div>}
          {["queued","sent","delivered","opened"].includes(row.status)&&
            <p className="muted">Awaiting the recipient's response. The applicant can send a reminder from their References step.</p>}
          {!row.answers?<p className="muted">No confidential response has been submitted yet.</p>:
          <StaffResponseView title="Confidential reference" meta={row.submittedAt?formatStamp(row.submittedAt):null}>
            <ResponseSection title="Reference answers">
              {referenceQuestions(row.referenceType,row.answers).map(field=><ResponseField key={field.key} label={field.label} value={field.value}/>)}
            </ResponseSection>
          </StaffResponseView>}
        </div>
      </details>;
    })}</div>
  </div>;
}
