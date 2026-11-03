import {formatStamp} from "../lib/format";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {
  recordStaffReferenceAttentionReview,
  type StaffReferenceReview,
  type StaffReferenceRow
} from "../lib/references";

type Disposition=StaffReferenceReview["disposition"];
const requiredNoteMessage="Add a short review note explaining your decision before saving.";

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
  const noteInput=useRef<HTMLTextAreaElement|null>(null);

  // Preview deploys can display live confidential records. They must not write
  // decisions into production; the live credentialing site is the write surface.
  const isPreview=window.location.hostname.startsWith("deploy-preview-")||window.location.hostname.includes("--open-bible-credentialing.netlify.app");
  const canRecord=canReview&&!isPreview;

  useEffect(()=>{
    setEditing(!reference.review);
    setDisposition(reference.review?.disposition||null);
    setNote(reference.review?.note||"");
    setError("");
  },[reference.requestId,reference.review?.recordedAt]);

  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;

    // Always respond to Save. Do not silently disable it for missing inputs.
    if(!disposition){
      setError("Choose a review decision before saving.");
      return;
    }
    if(!note.trim()){
      setError(requiredNoteMessage);
      noteInput.current?.focus();
      return;
    }

    setBusy(true);setError("");setNotice("");
    try{
      await recordStaffReferenceAttentionReview(reference.requestId,disposition,note.trim());
      setEditing(false);
      setNotice("Review decision saved.");
      try{
        await onSaved();
      }catch{
        // A refresh failure must not be presented as a failed database save.
        setNotice("Review saved. Refresh the references to see the updated status.");
      }
    }catch(err){
      setError(err instanceof Error?err.message:"Could not save the reference review. Please try again.");
    }finally{setBusy(false);}
  }

  return <section className="reference-attention-decision" aria-label="Staff reference review">
    <div className="reference-attention-decision-heading"><strong>Staff review</strong>
      {reference.review && canRecord && !editing &&
        <button type="button" className="link" onClick={()=>{setEditing(true);setNotice("");}}>Change decision</button>}
    </div>

    {reference.review&&<div className="reference-attention-recorded">
      <strong>{reference.review.disposition==="follow_up_required"?"Follow-up needed":"Reviewed — no further action"}</strong>
      <span>{reference.review.recordedBy} · {formatStamp(reference.review.recordedAt)}</span>
      <p>{reference.review.note}</p>
    </div>}

    {!canReview && !reference.review &&
      <p className="muted">An authorized credentialing reviewer needs to record a decision.</p>}

    {isPreview&&canReview&&<p className="muted">Review decisions are saved only on the <a href="https://open-bible-credentialing.netlify.app/">live Credentialing Pathway</a>, not on a preview.</p>}

    {canRecord&&editing&&
      <form noValidate onSubmit={(event)=>void save(event)}>
        <p className="muted">Decide what should happen with this concern. The submitted reference remains unchanged.</p>
        <div className="reference-review-options" role="group" aria-label="Review decision">
          <label className={disposition==="follow_up_required"?"selected":""}>
            <input type="radio" name={"ref-decision-"+reference.requestId}
              checked={disposition==="follow_up_required"}
              disabled={busy}
              onChange={()=>{setDisposition("follow_up_required");setError("");}}/>
            <span>Needs follow-up</span>
          </label>
          <label className={disposition==="reviewed_no_follow_up"?"selected":""}>
            <input type="radio" name={"ref-decision-"+reference.requestId}
              checked={disposition==="reviewed_no_follow_up"}
              disabled={busy}
              onChange={()=>{setDisposition("reviewed_no_follow_up");setError("");}}/>
            <span>Reviewed — no further action</span>
          </label>
        </div>
        <label>Review note <span className="reference-review-required">(required)</span>
          <textarea ref={noteInput} value={note}
            onChange={(event)=>{
              setNote(event.target.value);
              if(event.target.value.trim()&&error===requiredNoteMessage)setError("");
            }}
            placeholder={disposition==="reviewed_no_follow_up"
              ?"Briefly explain why no further action is needed."
              :"Describe the follow-up needed or your review decision."}
            maxLength={1500} disabled={busy} required
            aria-invalid={error===requiredNoteMessage}
            aria-describedby={error===requiredNoteMessage?"reference-note-error-"+reference.requestId:undefined}/>
        </label>
        {error&&<div id={error===requiredNoteMessage?"reference-note-error-"+reference.requestId:undefined}
          className="errors panel-notice" role="alert">{error}</div>}
        <div className="reference-attention-review-actions">
          <button className="btn btn-secondary" type="submit" disabled={busy}>
            {busy?"Saving…":"Save review"}
          </button>
          {reference.review&&<button type="button" className="link" disabled={busy}
            onClick={()=>{
              setEditing(false);
              setDisposition(reference.review?.disposition||null);
              setNote(reference.review?.note||"");
              setError("");
            }}>Cancel</button>}
        </div>
      </form>}
    {notice&&<p className="reference-review-saved" role="status">{notice}</p>}
  </section>;
}
