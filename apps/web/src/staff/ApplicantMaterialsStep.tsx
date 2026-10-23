import {useState} from "react";
import {MINISTERIAL_APPLICATION_SECTIONS,visibleApplicationField} from "@shared/ministerial-application.js";
import {ResponseField,ResponseSection,StaffResponseView} from "../components/StaffResponseView";
import {getStaffUploadDownloadUrl,type StaffApplicantMaterials,type StaffUpload} from "../lib/staffMaterials";

type Props = { materials: StaffApplicantMaterials|null; loading:boolean; error:string };
function stamp(value:string|null) { return value ? new Date(value).toLocaleString() : null; }

export function ApplicantFormReview({materials,loading,error}:Props) {
  if(loading)return <p className="muted">Loading submitted application…</p>;
  if(error)return <p className="errors" role="alert">{error}</p>;
  if(!materials)return <p className="muted">This applicant's submitted form isn't available to your staff role.</p>;
  if(materials.applicationStatus!=="submitted")return <p className="muted">The applicant has not submitted their Ministerial Credentials Application yet.</p>;
  const answers=materials.applicationAnswers||{};
  return <StaffResponseView title="Application for Ministerial Credentials" meta={stamp(materials.applicationSubmittedAt)}>
    {MINISTERIAL_APPLICATION_SECTIONS.map((section)=>{
      const fields=section.fields.filter((field)=>visibleApplicationField(field,answers));
      const education=section.key==="education";
      return <ResponseSection key={section.key} title={section.label}>
        {fields.map((field)=><ResponseField key={field.key} label={field.label} value={answers[field.key]}/>)}
        {education&&<><ResponseField label="Schools and colleges" value={answers.schools}/><ResponseField label="Certificates and ministry training" value={answers.certificates}/></>}
      </ResponseSection>;
    })}
  </StaffResponseView>;
}
const KINDS=[
  {key:"photo",label:"Personal photo"},
  {key:"resume",label:"Ministerial résumé"},
  {key:"transcripts",label:"Educational transcripts / certificates"},
  {key:"immigration",label:"Immigration / legal-status documentation (when required)"}
];
function name(doc:StaffUpload) {
  return doc.fileName.includes("__") ? doc.fileName.split("__").slice(1).join("__") : doc.fileName;
}
function size(bytes:string|null) {
  const n=Number(bytes||0);
  if(!Number.isFinite(n)||n<=0)return "";
  return n<1024*1024?Math.ceil(n/1024)+" KB":(n/(1024*1024)).toFixed(1)+" MB";
}
export function ApplicantUploadsReview({materials,loading,error}:Props) {
  const [opening,setOpening]=useState("");
  const [downloadError,setDownloadError]=useState("");
  if(loading)return <p className="muted">Loading uploaded documents…</p>;
  if(error)return <p className="errors" role="alert">{error}</p>;
  if(!materials)return <p className="muted">Document details are unavailable for this staff role.</p>;

  async function openFile(file:StaffUpload) {
    // Open a blank tab on the direct click, before the signed-link lookup, to
    // avoid Safari blocking the completed download as an asynchronous popup.
    const popup=window.open("about:blank","_blank");
    setOpening(file.storagePath);setDownloadError("");
    try {
      const signedUrl=await getStaffUploadDownloadUrl(file.storagePath);
      if(popup){popup.opener=null;popup.location.href=signedUrl;}
      else window.location.assign(signedUrl);
    }catch(e) {
      popup?.close();
      setDownloadError(e instanceof Error?e.message:"Unable to open this private file.");
    }finally{setOpening("");}
  }
  const docs=materials.documents||[];
  const required=KINDS.slice(0,3);
  const done=required.filter((kind)=>docs.some((doc)=>doc.kind===kind.key)).length;
  return <div>
    <p className="muted">{done} of {required.length} standard document categories uploaded. Files are private and links expire after two minutes.</p>
    {downloadError&&<div className="errors" role="alert">{downloadError}</div>}
    <StaffResponseView title="Submitted documents" meta={docs.length+" file"+(docs.length===1?"":"s")}>
      {KINDS.filter((kind)=>kind.key!=="immigration"||docs.some((doc)=>doc.kind===kind.key)).map((kind)=>{
        const files=docs.filter((doc)=>doc.kind===kind.key);
        return <section className="staff-uploads-kind" key={kind.key}>
          <h3>{kind.label}</h3>
          {!files.length?<p className="muted">Not uploaded</p>:files.map((file)=><div className="staff-upload-row" key={file.storagePath}>
            <span>{name(file)}{file.sizeBytes?" · "+size(file.sizeBytes):""}{file.uploadedAt?" · "+stamp(file.uploadedAt):""}</span>
            <button type="button" className="btn btn-secondary" disabled={Boolean(opening)} onClick={()=>void openFile(file)}>
              {opening===file.storagePath?"Opening…":"Download"}
            </button>
          </div>)}
        </section>;
      })}
      {docs.filter((doc)=>!KINDS.some((kind)=>kind.key===doc.kind)).map((file)=><section className="staff-uploads-kind" key={file.storagePath}>
        <h3>Other documents</h3><div className="staff-upload-row"><span>{name(file)}</span><button type="button" className="btn btn-secondary" onClick={()=>void openFile(file)}>Download</button></div>
      </section>)}
    </StaffResponseView>
  </div>;
}
