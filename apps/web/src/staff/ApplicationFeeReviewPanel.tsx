import {formatStamp} from "../lib/format";
import {useEffect,useState} from "react";
import {
  getStaffApplicationFeeStatus,reviewStaffApplicationFee,
  type ApplicationFeeStatus
} from "../lib/applicationFee";

type Props={applicationId:string;onChanged?:()=>void|Promise<void>};
export default function ApplicationFeeReviewPanel({applicationId,onChanged}:Props){
  const [fee,setFee]=useState<ApplicationFeeStatus|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [checked,setChecked]=useState(false);
  const [note,setNote]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [showEditor,setShowEditor]=useState(false);
  useEffect(()=>{
    let active=true;setLoading(true);setShowEditor(false);
    void getStaffApplicationFeeStatus(applicationId)
      .then((value)=>{if(active)setFee(value);})
      .catch((e)=>{if(active)setError(e instanceof Error?e.message:"Could not load payment status.");})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[applicationId]);
  async function act(action:"verify"|"needs_follow_up"){
    if(action==="verify"&&!checked)return;
    if(action==="needs_follow_up"&&!note.trim()){setError("Write a short explanation the applicant can see.");return;}
    setBusy(true);setError("");setNotice("");
    try{
      const next=await reviewStaffApplicationFee(applicationId,action,note);
      setFee(next);setChecked(false);setNote("");setShowEditor(false);
      setNotice(action==="verify"?"Fee verified. The applicant's payment requirement is complete.":"Follow-up requested. The applicant can see your note.");
      await onChanged?.();
    }catch(e){setError(e instanceof Error?e.message:"Could not update payment status.");}
    finally{setBusy(false);}
  }
  const completed=fee?.status==="verified";
  return <div className="application-fee-review">
    {(!completed||showEditor)&&<p className="muted">This platform does not process or automatically reconcile payments. Check the actual payment record for the applicant in Open Bible's regional payment system before verifying.</p>}
    {loading&&<p>Loading payment report…</p>}
    {error&&<div className="errors" role="alert">{error}</div>}
    {notice&&!completed&&<div className="ok" role="status">{notice}</div>}
    {fee&&<>
      <p className="staff-fee-status">
        <strong>{completed?"Payment verified":"Payment status"}</strong>
        {completed
          ? fee.verifiedAt&&<time dateTime={fee.verifiedAt}>{formatStamp(fee.verifiedAt)}</time>
          : " · "+(fee.status==="not_reported"?"Not reported":fee.status==="reported"?"Applicant reports paid — please verify":"Needs follow-up")}
      </p>
      {!completed&&fee.reportedAt&&<p className="muted">Reported: {formatStamp(fee.reportedAt)}</p>}
      {!completed&&fee.verifiedAt&&<p className="muted">Previously verified: {formatStamp(fee.verifiedAt)}</p>}
      {fee.staffNote&&<p className="muted staff-fee-note">Review note: {fee.staffNote}</p>}
      {completed&&fee.reportedAt&&<details className="staff-fee-history">
        <summary>Payment history</summary>
        <p className="muted">Applicant reported payment: {formatStamp(fee.reportedAt)}</p>
      </details>}
      {completed&&!showEditor?
        <button type="button" className="btn btn-secondary staff-review-change"
          onClick={()=>setShowEditor(true)}>Change payment review</button>:
        <>
          <label className="application-fee-note">Staff note
            <textarea value={note} onChange={(e)=>setNote(e.target.value)} maxLength={1500}
              placeholder="Optional for verification; required if requesting follow-up"/>
          </label>
          {!completed&&<label className="choice-row application-fee-checkbox">
            <input type="checkbox" checked={checked} onChange={(event)=>setChecked(event.target.checked)}/>
            <span>I checked the payment record and confirmed this applicant's $100 fee was received.</span>
          </label>}
          <div className="actions">
            {!completed&&<button type="button" className="btn btn-primary" disabled={!checked||busy}
              onClick={()=>void act("verify")}>
              {busy?"Saving…":"Verify paid and complete requirement"}
            </button>}
            <button type="button" className="btn btn-secondary" disabled={busy||!note.trim()}
              onClick={()=>void act("needs_follow_up")}>Request payment follow-up</button>
            {completed&&<button type="button" className="btn btn-secondary" disabled={busy}
              onClick={()=>{setShowEditor(false);setNote("");}}>Cancel</button>}
          </div>
        </>}
    </>}
  </div>;
}
