import {type ChangeEvent,useEffect,useState} from "react";
import {
  deleteLiveDocument,getLiveApplicantContext,listLiveUploads,uploadLiveDocument,
  type ApplicantUpload,type LiveApplicantContext
} from "../lib/liveApplicant";

const MAX_BYTES=25*1024*1024;

export default function UniquelyYouReport({profileUrl}:{profileUrl:string}) {
  const [context,setContext]=useState<LiveApplicantContext|null>(null);
  const [report,setReport]=useState<ApplicantUpload|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState<"upload"|"remove"|null>(null);
  const [error,setError]=useState("");

  useEffect(()=>{
    let active=true;
    void (async()=>{
      try {
        const current=await getLiveApplicantContext();
        if(!current)throw new Error("Your credentialing file could not be found.");
        const files=await listLiveUploads(current);
        if(active){setContext(current);setReport(files.find(item=>item.kind==="uniquely_you")||null);}
      }catch(err){
        if(active)setError(err instanceof Error?err.message:"Unable to load your profile report.");
      }finally{if(active)setLoading(false);}
    })();
    return()=>{active=false;};
  },[]);

  async function upload(event:ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0];
    event.target.value="";
    if(!file||!context||busy)return;
    if(!/\.pdf$/i.test(file.name)){
      setError("Choose the Full Report PDF you downloaded from Uniquely You.");
      return;
    }
    if(file.size>MAX_BYTES){
      setError("The report must be 25 MB or smaller.");
      return;
    }
    setBusy("upload");setError("");
    try {
      const files=await uploadLiveDocument(context,"uniquely_you",file);
      setReport(files.find(item=>item.kind==="uniquely_you")||null);
    }catch(err){setError(err instanceof Error?err.message:"Your report could not be uploaded. Please try again.");}
    finally{setBusy(null);}
  }

  async function remove(){
    if(!context||!report||busy)return;
    setBusy("remove");setError("");
    try {
      const files=await deleteLiveDocument(context,report.name);
      setReport(files.find(item=>item.kind==="uniquely_you")||null);
    }catch(err){setError(err instanceof Error?err.message:"Could not remove your report.");}
    finally{setBusy(null);}
  }

  if(loading)return <article className="card profiler-report"><p className="muted">Loading your report…</p></article>;

  return <article className="card profiler-report" aria-label="Uniquely You full report">
    {error&&<div className="errors" role="alert">{error}</div>}
    {report ? (
      <>
        <div className="profiler-received" role="status">
          <strong>✓ Full report uploaded</strong>
          <p>Your credentialing team will review it.</p>
        </div>
        <div className="profiler-upload-controls">
          <label className="btn btn-secondary upload-trigger">
            {busy==="upload"?"Uploading…":"Replace report"}
            <input className="file-input-hidden" type="file" accept=".pdf,application/pdf"
              aria-label="Replace Uniquely You report PDF" disabled={busy!==null||!context}
              onChange={(event)=>void upload(event)}/>
          </label>
          <button type="button" className="link" disabled={busy!==null} onClick={()=>void remove()}>
            {busy==="remove"?"Removing…":"Remove"}
          </button>
        </div>
      </>
    ) : (
      <>
        <h2>Complete and upload your profile</h2>
        <ol className="profiler-instructions">
          <li>Complete your Uniquely You spiritual gifts and DISC profile.</li>
          <li>In <strong>My Account</strong>, select your completed profile. Choose <strong>Actions → Download Report → Full Report</strong> to save the PDF.</li>
          <li>Upload that PDF below.</li>
        </ol>
        {profileUrl
          ? <p className="profiler-actions"><a className="btn btn-secondary" href={profileUrl} target="_blank" rel="noopener noreferrer">Open Uniquely You</a></p>
          : <p className="errors">The Uniquely You link is unavailable. Contact your credentialing team for help.</p>}
        <section className="profiler-upload-area" aria-labelledby="profiler-upload-title">
          <h3 id="profiler-upload-title">Upload your full report</h3>
          <p className="muted">PDF · 25 MB maximum</p>
          <div className="profiler-upload-controls">
            <label className="btn btn-primary upload-trigger">
              {busy==="upload"?"Uploading…":"Choose PDF to upload"}
              <input className="file-input-hidden" type="file" accept=".pdf,application/pdf"
                aria-label="Upload Uniquely You Full Report PDF" disabled={busy!==null||!context}
                onChange={(event)=>void upload(event)}/>
            </label>
          </div>
          {!context&&!error&&<p className="profiler-file-note">Sign in again if the upload control is unavailable.</p>}
        </section>
      </>
    )}
  </article>;
}
