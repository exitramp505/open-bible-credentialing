import {formatStamp} from "../lib/format";
import {FormEvent,useEffect,useState} from "react";
import {addStaffApplicantNote,getStaffApplicantNotes,type StaffApplicantNote} from "../lib/staffNotes";

const STAGES=[
  ["","File"],
  ["intake","Intake"],
  ["district","District"],
  ["red","RED"],
  ["application","Application"],
  ["uploads","Uploads"],
  ["references","References"],
  ["doctrine","Doctrinal Assessment"],
  ["info_forms","Information & Forms"],
  ["review","Staff review / packet"],
  ["background","Background"],
  ["interview","Interview"],
  ["board","Board"],
  ["national","National"]
] as const;

function stageLabel(key:string|null) {
  if (!key) return "File";
  return STAGES.find(([value])=>value===key)?.[1] || key.replaceAll("_"," ");
}

export default function ApplicantNotesPanel({applicationId,onCountChange}:{applicationId:string;onCountChange?:(count:number)=>void}) {
  const [notes,setNotes]=useState<StaffApplicantNote[]>([]);
  const [body,setBody]=useState("");
  const [stage,setStage]=useState("");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [showAll,setShowAll]=useState(false);
  const [error,setError]=useState("");

  async function refresh() {
    const next=await getStaffApplicantNotes(applicationId);
    setNotes(next);
    onCountChange?.(next.length);
  }

  useEffect(()=>{
    let current=true;
    void getStaffApplicantNotes(applicationId)
      .then((next)=>{if(current){setNotes(next);onCountChange?.(next.length);}})
      .catch((err)=>{if(current)setError(err instanceof Error?err.message:"Could not load staff notes.");})
      .finally(()=>{if(current)setLoading(false);});
    return()=>{current=false;};
  },[applicationId,onCountChange]);

  async function save(event:FormEvent) {
    event.preventDefault();
    if(!body.trim()) return;
    setBusy(true);setError("");
    try {
      const next=await addStaffApplicantNote(applicationId,body.trim(),stage || null);
      setNotes(next);setBody("");setStage("");onCountChange?.(next.length);
    } catch(err) {
      setError(err instanceof Error?err.message:"Could not save note.");
    } finally {setBusy(false);}
  }

  if(loading) return <p className="muted">Loading notes…</p>;

  return <div className="applicant-notes-panel">
    {error && <div className="errors panel-notice">{error}</div>}

    <form className="applicant-note-form" onSubmit={(event)=>void save(event)}>
      <label htmlFor="applicant-staff-note">New note
        <textarea id="applicant-staff-note" rows={3} value={body}
          onChange={(event)=>setBody(event.target.value)}
          placeholder="Record a decision, follow-up, or helpful context for another reviewer."/>
      </label>
      <div className="staff-note-compose-actions">
        <button className="btn btn-secondary" disabled={busy || !body.trim()}>{busy?"Saving…":"Save staff note"}</button>
        <details className="staff-note-stage">
          <summary>{stage?"Related to: "+stageLabel(stage):"Attach to a section (optional)"}</summary>
          <label htmlFor="applicant-note-stage">Pathway section
            <select id="applicant-note-stage" value={stage} onChange={(event)=>setStage(event.target.value)}>
              {STAGES.map(([value,label])=><option key={value || "file"} value={value}>{label}</option>)}
            </select>
          </label>
        </details>
      </div>
    </form>
    {notes.length===0?<p className="muted panel-empty">No staff notes recorded.</p>:
      <div className="note-list applicant-note-list">
        <h3>Notes <span className="muted">({notes.length})</span></h3>
        {(showAll?notes:notes.slice(0,3)).map(note=><article className="applicant-note" key={note.id}>
          <div className="note-meta">
            <span>{note.actor}</span>
            {note.stageKey&&<span className="note-on">{stageLabel(note.stageKey)}</span>}
            {note.fromWorkflow&&<span className="note-on file">Workflow note</span>}
            <time dateTime={note.at}>{formatStamp(note.at)}</time>
          </div>
          <p>{note.body}</p>
        </article>)}
        {notes.length>3&&<button type="button" className="link staff-notes-more"
          onClick={()=>setShowAll(value=>!value)}>
          {showAll?"Show recent notes only":"View all "+notes.length+" notes"}
        </button>}
      </div>}
  </div>;
}
