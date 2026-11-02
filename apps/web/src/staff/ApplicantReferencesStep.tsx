import {useEffect,useState} from "react";
import {getStaffApplicantReferences,type StaffReferenceRow} from "../lib/references";
import {referenceAttentionReasons,referenceAttentionState,referenceQuestions} from "@shared/reference-review.js";
import ReferenceAttentionReview from "./ReferenceAttentionReview";
import {ResponseField,ResponseSection,StaffResponseView} from "../components/StaffResponseView";

function pretty(value:string){return value.replaceAll("_"," ").replace(/\b\w/g,(m)=>m.toUpperCase());}
export default function ApplicantReferencesStep({applicationId,canReview}:{applicationId:string;canReview:boolean}) {
  const [rows,setRows]=useState<StaffReferenceRow[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  async function refresh(){
    try{setRows(await getStaffApplicantReferences(applicationId));setError("");}
    catch(err){setError(err instanceof Error?err.message:"Could not load references.");}
  }
  useEffect(()=>{let active=true;void getStaffApplicantReferences(applicationId)
    .then(next=>{if(active)setRows(next);})
    .catch(err=>{if(active)setError(err instanceof Error?err.message:"Could not load references.");})
    .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[applicationId]);
  if(loading)return <p className="muted">Loading references…</p>;
  if(error)return <div className="errors">{error}</div>;
  if(!rows.length)return <p className="muted">No reference requests are open for this applicant yet.</p>;
  const submitted=rows.filter(row=>row.status==="submitted").length;
  const requiringReview=rows.filter(row=>referenceAttentionState(row).needsAction).length;
  return <div className="inline-management-panel">
    <div className="req-row"><span>{submitted} of {rows.length} submitted{requiringReview>0?` · ${requiringReview} need${requiringReview===1?"s":""} review`:""}</span><button className="link" type="button" onClick={()=>void refresh()}>Refresh</button></div>
    <div className="inline-reference-list">{rows.map(row=>{
      const reasons=referenceAttentionReasons(row.flags||{},row.answers||{});
      const attention=referenceAttentionState(row);
      return <details className="inline-substep" key={row.requestId}>
        <summary>
          <span><strong>{pretty(row.referenceType)}</strong> · {row.recipientName}</span>
          <span className={attention.needsAction?"pill warn":"pill"}>{attention.label}</span>
        </summary>
        <div className="inline-substep-body">
          <p className="muted">{row.recipientEmail}{row.submittedAt?" · Completed "+new Date(row.submittedAt).toLocaleString():""}</p>
          {reasons.length>0&&<div className="staff-reference-attention"><strong>Why this reference needs attention</strong>
            <ul>{reasons.map(reason=><li key={reason.key}><strong>{reason.title}</strong>{reason.detail&&<p>{reason.detail}</p>}</li>)}</ul>
          </div>}
          {reasons.length>0&&row.status==="submitted"&&<ReferenceAttentionReview reference={row} canReview={canReview} onSaved={refresh}/>}
          {!row.answers?<p className="muted">No confidential response has been submitted yet.</p>:
          <StaffResponseView title="Confidential reference" meta={row.submittedAt?new Date(row.submittedAt).toLocaleString():null}>
            <ResponseSection title="Reference answers">
              {referenceQuestions(row.referenceType,row.answers).map(field=><ResponseField key={field.key} label={field.label} value={field.value}/>)}
            </ResponseSection>
          </StaffResponseView>}
        </div>
      </details>;
    })}</div>
  </div>;
}
