import {useEffect,useState} from "react";
import {getStaffReferenceQueue,type StaffReferenceRow} from "../lib/references";
import {referenceAttentionReasons,referenceQuestions} from "@shared/reference-review.js";
import {ResponseField,ResponseSection,StaffResponseView} from "../components/StaffResponseView";

function pretty(value:string){return value.replaceAll("_"," ").replace(/\b\w/g,(m)=>m.toUpperCase());}
export default function ApplicantReferencesStep({applicationId}:{applicationId:string}) {
  const [rows,setRows]=useState<StaffReferenceRow[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  async function refresh(){
    try{const all=await getStaffReferenceQueue();setRows(all.filter(row=>row.applicationId===applicationId));setError("");}
    catch(err){setError(err instanceof Error?err.message:"Could not load references.");}
  }
  useEffect(()=>{let active=true;void getStaffReferenceQueue()
    .then(all=>{if(active)setRows(all.filter(row=>row.applicationId===applicationId));})
    .catch(err=>{if(active)setError(err instanceof Error?err.message:"Could not load references.");})
    .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[applicationId]);
  if(loading)return <p className="muted">Loading references…</p>;
  if(error)return <div className="errors">{error}</div>;
  if(!rows.length)return <p className="muted">No reference requests are open for this applicant yet.</p>;
  const submitted=rows.filter(row=>row.status==="submitted").length;
  return <div className="inline-management-panel">
    <div className="req-row"><span>{submitted} of {rows.length} completed</span><button className="link" type="button" onClick={()=>void refresh()}>Refresh</button></div>
    <div className="inline-reference-list">{rows.map(row=>{
      const reasons=referenceAttentionReasons(row.flags||{},row.answers||{});
      return <details className="inline-substep" key={row.requestId}>
        <summary>
          <span><strong>{pretty(row.referenceType)}</strong> · {row.recipientName}</span>
          <span className={reasons.length?"pill warn":"pill"}>{row.status==="submitted"?"Complete":pretty(row.status)}{reasons.length?" · Attention":""}</span>
        </summary>
        <div className="inline-substep-body">
          <p className="muted">{row.recipientEmail}{row.submittedAt?" · Completed "+new Date(row.submittedAt).toLocaleString():""}</p>
          {reasons.length>0&&<div className="staff-reference-attention"><strong>Why this reference needs attention</strong>
            <ul>{reasons.map(reason=><li key={reason.key}><strong>{reason.title}</strong>{reason.detail&&<p>{reason.detail}</p>}</li>)}</ul>
          </div>}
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
