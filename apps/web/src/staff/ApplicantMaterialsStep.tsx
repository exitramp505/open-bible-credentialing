import {formatStamp} from "../lib/format";
import {useRef,useState} from "react";
import {MINISTERIAL_APPLICATION_SECTIONS,visibleApplicationField} from "@shared/ministerial-application.js";
import {ResponseField,ResponseSection,StaffResponseView} from "../components/StaffResponseView";
import {getStaffUploadDownloadUrl,getStaffUploadPreviewUrl,type StaffApplicantMaterials,type StaffUpload} from "../lib/staffMaterials";
import {staffDocumentPreviewKind} from "@shared/staff-document-preview.js";
import StaffDocumentPreview from "./StaffDocumentPreview";

type Props = { materials: StaffApplicantMaterials|null; loading:boolean; error:string };
function stamp(value:string|null) { return value ? formatStamp(value) : null; }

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
  {key:"immigration",label:"Immigration / legal-status documentation (when required)"},
  {key:"uniquely_you",label:"Uniquely You full report"}
];
function name(doc:StaffUpload) {
  return doc.fileName.includes("__") ? doc.fileName.split("__").slice(1).join("__") : doc.fileName;
}
function size(bytes:string|null) {
  const n=Number(bytes||0);
  if(!Number.isFinite(n)||n<=0)return "";
  return n<1024*1024?Math.ceil(n/1024)+" KB":(n/(1024*1024)).toFixed(1)+" MB";
}
export function ApplicantUploadsReview({materials,loading,error,kinds}:Props&{kinds?:string[]}) {
  const [opening,setOpening]=useState("");
  const [previewLoading,setPreviewLoading]=useState("");
  const [downloadError,setDownloadError]=useState("");
  const [preview,setPreview]=useState<{file:StaffUpload;url:string}|null>(null);
  const previewRequest=useRef(0);

  async function downloadFile(file:StaffUpload) {
    // Open a tab on the direct click, before the async signature request, to
    // avoid Safari blocking the download as a popup.
    const popup=window.open("about:blank","_blank");
    setOpening(file.storagePath);setDownloadError("");
    try {
      const signedUrl=await getStaffUploadDownloadUrl(file.storagePath);
      if(popup){popup.opener=null;popup.location.href=signedUrl;}
      else window.location.assign(signedUrl);
    }catch(e) {
      popup?.close();
      setDownloadError(e instanceof Error?e.message:"Unable to download this private file.");
    }finally{setOpening("");}
  }

  async function viewFile(file:StaffUpload) {
    if(staffDocumentPreviewKind(file.fileName)==="unsupported")return;
    const token=++previewRequest.current;
    setPreviewLoading(file.storagePath);setDownloadError("");
    try {
      const url=await getStaffUploadPreviewUrl(file.storagePath);
      if(token===previewRequest.current)setPreview({file,url});
    }catch(e) {
      if(token===previewRequest.current)setDownloadError(e instanceof Error?e.message:"Unable to preview this private file.");
    }finally {
      if(token===previewRequest.current)setPreviewLoading("");
    }
  }

  function closePreview() {
    previewRequest.current++;
    setPreview(null);
    setPreviewLoading("");
  }

  function documentActions(file:StaffUpload) {
    const available=staffDocumentPreviewKind(file.fileName)!=="unsupported";
    const busy=Boolean(opening||previewLoading);
    return <div className="staff-upload-actions">
      {available&&<button type="button" className="btn btn-secondary staff-upload-view"
        disabled={busy} onClick={()=>void viewFile(file)}>
        {previewLoading===file.storagePath?"Opening…":"View"}
      </button>}
      <button type="button" className="btn btn-secondary"
        disabled={busy} onClick={()=>void downloadFile(file)}>
        {opening===file.storagePath?"Downloading…":"Download"}
      </button>
    </div>;
  }
  function documentRow(file:StaffUpload) {
    return <div className="staff-upload-row" key={file.storagePath}>
      <span>{name(file)}{file.sizeBytes?" · "+size(file.sizeBytes):""}{file.uploadedAt?" · "+stamp(file.uploadedAt):""}</span>
      {documentActions(file)}
    </div>;
  }

  if(loading)return <p className="muted">Loading uploaded documents…</p>;
  if(error)return <p className="errors" role="alert">{error}</p>;
  if(!materials)return <p className="muted">Document details are unavailable for this staff role.</p>;

  const docs=materials.documents||[];
  const displayedDocs=kinds?docs.filter(doc=>kinds.includes(doc.kind)):docs;
  const required=kinds?KINDS.filter(kind=>kinds.includes(kind.key)):KINDS.slice(0,3);
  const done=required.filter((kind)=>docs.some((doc)=>doc.kind===kind.key)).length;
  return <div>
    <p className="muted">{done} of {required.length} {kinds?"relevant":"standard"} document categories uploaded. Select View to preview images or PDFs without downloading. Files remain private.</p>
    {downloadError&&<div className="errors" role="alert">{downloadError}</div>}
    <StaffResponseView title="Submitted documents" meta={docs.length+" file"+(docs.length===1?"":"s")}>
      {KINDS.filter((kind)=>(!kinds||kinds.includes(kind.key))&&(!["immigration","uniquely_you"].includes(kind.key)||displayedDocs.some((doc)=>doc.kind===kind.key))).map((kind)=>{
        const files=displayedDocs.filter((doc)=>doc.kind===kind.key);
        return <section className="staff-uploads-kind" key={kind.key}>
          <h3>{kind.label}</h3>
          {!files.length?<p className="muted">Not uploaded</p>:files.map(documentRow)}
        </section>;
      })}
      {displayedDocs.filter((doc)=>!KINDS.some((kind)=>kind.key===doc.kind)).map((file)=>
        <section className="staff-uploads-kind" key={file.storagePath}>
          <h3>Other documents</h3>{documentRow(file)}
        </section>)}
    </StaffResponseView>
    {preview&&<StaffDocumentPreview file={preview.file} src={preview.url}
      label={KINDS.find((kind)=>kind.key===preview.file.kind)?.label||"Uploaded document"}
      onClose={closePreview} onDownload={()=>void downloadFile(preview.file)}
      downloading={opening===preview.file.storagePath}/>}
  </div>;
}

/** Short supporting evidence beside the education verification decision.
 * Full Ministerial Application remains accessible in its own task. */
export function ApplicantEducationEvidence({materials}:{materials:StaffApplicantMaterials|null}){
  const answers=materials?.applicationAnswers;
  if(!answers||materials?.applicationStatus!=="submitted")
    return <p className="muted">Education history will appear when the applicant submits their application.</p>;
  return <StaffResponseView title="Applicant education history">
    <ResponseSection title="Education and preparation">
      <ResponseField label="Schools and colleges" value={answers.schools}/>
      <ResponseField label="Certificates and ministry training" value={answers.certificates}/>
    </ResponseSection>
  </StaffResponseView>;
}
