import {useEffect,useState,type FormEvent} from "react";
import {
  recordStaffReferenceAttentionReview,
  type StaffReferenceReview,
  type StaffReferenceRow
} from "../lib/references";

type Disposition=StaffReferenceReview["disposition"];

export default function ReferenceAttentionReview({
  reference,canReview,onSaved
}:{
  reference:StaffReferenceRow;
  canReview:boolean;
  onSaved:()=>void|Promise<void>;
}){
  const [editing,setEditing]=useState(!reference.review);
  const [disposition,setDisposition]=useState<Disposition|null>(reference.review?.disposition||null);
  const [note,setNote]=useState(reference.review?.note||"");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  // Preview deploys can display live confidential records. They must not write
  // decisions into production; the live credentialing site is the write surface.
  const isPreview=window.location.hostname.startsWith("deploy-preview-")||/--open-bible-credentialing\\.netlify\\.app$/.test(window.location.hostname);
  const canRecord=canReview&&!isPreview;

  useEffect(()=>{
    setEditing(!reference.review);
    setDisposition(reference.review?.disposition||null);
    setNote(reference.review?.note||"");
    setError("");
  },[reference.requestId,reference.review?.recordedAt]);

  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!disposition||!note.trim())return;
    setBusy(true);setError("");setNotice("");
    try{
      await recordStaffReferenceAttentionReview(reference.requestId,disposition,note.trim());
      await onSaved();
      setEditing(false);
      setNotice("Review decision saved.");
    }catch(err){
      setError(err instanceof Error?err.message:"Could not save the reference review.");
    }finally{setBusy(false);}
  }

  return <section className="reference-attention-decision" aria-label="Staff reference review">
    <div className="reference-attention-decision-heading"><strong>Staff review</strong>
      {reference.review && canRecord && !editing &&
        <button type="button" className="link" onClick={()=>{setEditing(true);setNotice("");}}>Change decision</button>}
    </div>

    {reference.review&&<div className="reference-attention-recorded">
      <strong>{reference.review.disposition==="follow_up_required"?"Follow-up needed":"Reviewed — no further action"}</strong>
      <span>{reference.review.recordedBy} · {new Date(reference.review.recordedAt).toLocaleString()}</span>
      <p>{reference.review.note}</p>
    </div>}

    {!canReview && !reference.review &&
      <p className="muted">An authorized credentialing reviewer needs to record a decision.</p>}

    {isPreview&&canReview&&<p className="muted">Review decisions are saved only on the <a href="https://open-bible-credentialing.netlify.app/">live Credentialing Pathway</a>, not on a preview.</p>}

    {canRecord&&editing&&
      <form onSubmit={(event)=>void save(event)}>
        <p className="muted">Decide what should happen with this concern. The submitted reference remains unchanged.</p>
        <div className="reference-review-options" role="group" aria-label="Review decision">
          <label className={disposition==="follow_up_required"?"selected":""}>
            <input type="radio" name={`ref-decision-${reference.requestId}`}
              checked={disposition==="follow_up_required"}
              disabled={busy}
              onChange={()=>setDisposition("follow_up_required")}/>
            <span>Needs follow-up</span>
          </label>
          <label className={disposition==="reviewed_no_follow_up"?"selected":""}>
            <input type="radio" name={`ref-decision-${reference.requestId}`}
              checked={disposition==="reviewed_no_follow_up"}
              disabled={busy}
              onChange={()=>setDisposition("reviewed_no_follow_up")}/>
            <span>Reviewed — no further action</span>
          </label>
        </div>
        <label>Review note
          <textarea value={note} onChange={(event)=>setNote(event.target.value)}
            placeholder="Document the next step, or why no further action is needed."
            maxLength={1500} disabled={busy} required/>
        </label>
        {error&&<div className="errors panel-notice" role="alert">{error}</div>}
        <div className="reference-attention-review-actions">
          <button className="btn btn-secondary" type="submit" disabled={busy||!disposition||!note.trim()}>
            {busy?"Saving…":"Save review"}
          </button>
          {reference.review&&<button type="button" className="link" disabled={busy}
            onClick={()=>{setEditing(false);setDisposition(reference.review?.disposition||null);setNote(reference.review?.note||"");setError("");}}>Cancel</button>}
        </div>
      </form>}
    {notice&&<p className="reference-review-saved" role="status">{notice}</p>}
  </section>;
}
