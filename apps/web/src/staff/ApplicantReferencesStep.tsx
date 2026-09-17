import {useEffect,useState} from "react";
import {getStaffReferenceQueue,type StaffReferenceRow} from "../lib/references";

function pretty(value:string){return value.replaceAll("_"," ").replace(/\\b\\w/g,(m)=>m.toUpperCase());}
function show(value:unknown){if(value===null||value===undefined||value==="")return "—";if(typeof value==="boolean")return value?"Yes":"No";if(typeof value==="object")return JSON.stringify(value);return String(value);}

export default function ApplicantReferencesStep({applicationId}:{applicationId:string}) {
  const [rows,setRows]=useState<StaffReferenceRow[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");

  async function refresh(){
    const all=await getStaffReferenceQueue();
    setRows(all.filter((row)=>row.applicationId===applicationId));
  }

  useEffect(()=>{let current=true;void getStaffReferenceQueue()
    .then((all)=>{if(current)setRows(all.filter((row)=>row.applicationId===applicationId));})
    .catch((err)=>{if(current)setError(err instanceof Error?err.message:"Could not load references.");})
    .finally(()=>{if(current)setLoading(false);});return()=>{current=false;};},[applicationId]);

  if(loading)return <p className="muted">Loading references…</p>;
  if(error)return <div className="errors">{error}</div>;
  if(!rows.length)return <p className="muted">No reference requests are open for this applicant yet.</p>;

  const submitted=rows.filter((row)=>row.status==="submitted").length;
  return <div className="inline-management-panel">
    <div className="req-row"><span>{submitted} of {rows.length} completed</span><button className="link" type="button" onClick={()=>void refresh()}>Refresh</button></div>
    <div className="inline-reference-list">
      {rows.map((row)=>{
        const flagged=Boolean(row.flags&&Object.values(row.flags).some(Boolean));
        const timing=(row.sentAt?" · Sent "+new Date(row.sentAt).toLocaleString():"")+(row.submittedAt?" · Completed "+new Date(row.submittedAt).toLocaleString():"");
        return <details key={row.requestId} className="inline-substep">
          <summary>
            <span><strong>{pretty(row.referenceType)}</strong> · {row.recipientName}</span>
            <span className={flagged?"pill warn":"pill"}>{row.status==="submitted"?"Complete":pretty(row.status)}</span>
          </summary>
          <div className="inline-substep-body">
            <p className="muted">{row.recipientEmail}{timing}</p>
            {flagged&&<div className="errors">This reference has an attention flag.</div>}
            {!row.answers?<p className="muted">No confidential response has been submitted yet.</p>:
              Object.entries(row.answers).map(([key,value])=><div className="file-block" key={key}><p className="label">{pretty(key)}</p><p>{show(value)}</p></div>)}
          </div>
        </details>;
      })}
    </div>
  </div>;
}
