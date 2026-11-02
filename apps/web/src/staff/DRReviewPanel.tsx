import {useCallback,useEffect,useState} from "react";
import {getDRContext,isCredentialingPreview,type DRContext} from "../lib/drWorkflow";
import DRCaseWorkspace from "./DRCaseWorkspace";

export default function DRReviewPanel({applicationId,caseId=null,mode="interview",onChanged}:{
  applicationId:string|null;caseId?:string|null;
  mode?:"interview"|"board";onChanged?:()=>void|Promise<void>;
}){
  const [context,setContext]=useState<DRContext|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const refresh=useCallback(async()=>{
    try{
      const next=await getDRContext(applicationId,caseId);
      setContext(next);setError("");
    }catch(err){setError(err instanceof Error?err.message:"Unable to load confidential D&R cases.");}
    finally{setLoading(false);}
  },[applicationId,caseId]);
  useEffect(()=>{setLoading(true);void refresh();},[refresh]);
  async function changed(){await refresh();await onChanged?.();}
  if(loading)return <p className="muted">Loading D&R review…</p>;
  if(error)return <div className="errors">{error}</div>;
  if(!context?.cases.length)return <p className="muted">No Divorce & Remarriage review is required for this applicant.</p>;
  return <div className="dr-workspace">
    <div className="req-row">
      <span>{mode==="board"?"Separate Regional Board D&R decisions":"Confidential D&R review"} · {context.cases.length} case{context.cases.length===1?"":"s"}</span>
      <button className="link" type="button" onClick={()=>void refresh()}>Refresh</button>
    </div>
    {mode==="interview"&&<p className="muted dr-workflow-help">Each person's prior marriage history is reviewed separately. The assigned interviewer completes the questionnaire, the RED makes a recommendation, then the Regional Board records its D&R action.</p>}
    {isCredentialingPreview()&&<p className="muted">Use the live site to save confidential reviews.</p>}
    {context.cases.map(item=><DRCaseWorkspace key={item.id} item={item}
      context={context} mode={mode} onChanged={changed}/>)}
  </div>;
}
