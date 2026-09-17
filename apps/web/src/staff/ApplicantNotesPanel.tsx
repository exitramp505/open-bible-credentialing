import {FormEvent,useEffect,useMemo,useState} from "react";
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

  const grouped=useMemo(()=>{
    const map=new Map<string,StaffApplicantNote[]>();
    for(const note of notes){
      const key=note.stageKey || "";
      map.set(key,[...(map.get(key)||[]),note]);
    }
    return map;
  },[notes]);

  async function save(event:FormEvent) {
    event.preventDefault();
    if(!body.trim()) return;
    setBusy(true);setError("");
    try {
      const next=await addStaffApplicantNote(applicationId,body.trim(),stage || null);
      setNotes(next);setBody("");onCountChange?.(next.length);
    } catch(err) {
      setError(err instanceof Error?err.message:"Could not save note.");
    } finally {setBusy(false);}
  }

  if(loading) return <p className="muted">Loading notes…</p>;

  return <div className="applicant-notes-panel">
    {error && <div className="errors" style={{marginBottom:12}}>{error}</div>}

    <form className="applicant-note-form" onSubmit={(event)=>void save(event)}>
      <div className="row">
        <label>Attach to
          <select value={stage} onChange={(event)=>setStage(event.target.value)}>
            {STAGES.map(([value,label])=><option key={value || "file"} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      <label>Note
        <textarea value={body} onChange={(event)=>setBody(event.target.value)} placeholder="Add a staff note to this applicant file." />
      </label>
      <button className="btn btn-secondary" disabled={busy || !body.trim()}>{busy?"Saving…":"Save note"}</button>
    </form>

    {notes.length===0 ? <p className="muted" style={{marginTop:14}}>No staff notes yet.</p> :
      <div className="note-list applicant-note-list">
        {notes.map((note)=><div className="applicant-note" key={note.id}>
          <div className="note-meta">
            <span>{note.actor}</span>
            <span className="note-on">{stageLabel(note.stageKey)}</span>
            {note.fromWorkflow && <span className="note-on file">Workflow note</span>}
            <time dateTime={note.at}>{new Date(note.at).toLocaleString()}</time>
          </div>
          <p>{note.body}</p>
        </div>)}
      </div>
    }

    {grouped.size>1 && <p className="muted" style={{marginTop:8}}>Notes stay attached to the applicant and can also be tied to the step they concern.</p>}
  </div>;
}
