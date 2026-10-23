import {useEffect,useRef,useState} from "react";
import {staffDocumentPreviewKind} from "@shared/staff-document-preview.js";
import type {StaffUpload} from "../lib/staffMaterials";

type Props = {
  file: StaffUpload;
  src: string;
  label: string;
  onClose: () => void;
  onDownload: () => void;
  downloading: boolean;
};

function displayName(file:StaffUpload) {
  return file.fileName.includes("__") ? file.fileName.split("__").slice(1).join("__") : file.fileName;
}

/** Native modal: Escape closes it, background becomes inert, and focus is
 * returned to the View button by the browser after the dialog closes. */
export default function StaffDocumentPreview({file,src,label,onClose,onDownload,downloading}:Props) {
  const dialogRef=useRef<HTMLDialogElement|null>(null);
  const [mediaFailed,setMediaFailed]=useState(false);
  useEffect(()=>{
    const dialog=dialogRef.current;
    if(!dialog)return;
    dialog.showModal();
    return ()=>{if(dialog.open)dialog.close();};
  },[]);
  const name=displayName(file);
  const kind=staffDocumentPreviewKind(file.fileName);
  return <dialog ref={dialogRef} className="staff-document-preview-dialog"
    aria-labelledby="staff-document-preview-title" onClose={onClose}>
    <header className="staff-document-preview-head">
      <div className="staff-document-preview-heading">
        <p className="eyebrow">Private document preview</p>
        <h2 id="staff-document-preview-title">{label}</h2>
        <p className="muted">{name}</p>
      </div>
      <div className="staff-document-preview-actions">
        <button type="button" className="btn btn-secondary" disabled={downloading} onClick={onDownload}>
          {downloading?"Downloading…":"Download"}
        </button>
        <button type="button" className="btn btn-secondary staff-document-preview-close"
          autoFocus onClick={()=>dialogRef.current?.close()} aria-label="Close document preview">Close ✕</button>
      </div>
    </header>
    <div className="staff-document-preview-body">
      {mediaFailed?<div className="staff-document-preview-fallback" role="alert">
        <strong>Preview unavailable</strong>
        <p>This file couldn't be displayed here. You can still download it.</p>
      </div>:kind==="image"?
        <img className="staff-document-preview-image" src={src} alt={"Preview of "+name}
          referrerPolicy="no-referrer" onError={()=>setMediaFailed(true)}/>:
        kind==="pdf"?
          <iframe className="staff-document-preview-pdf" title={"Preview of "+name}
            src={src} referrerPolicy="no-referrer" onError={()=>setMediaFailed(true)}/>:
          <div className="staff-document-preview-fallback">This file format cannot be previewed in the browser.</div>}
    </div>
  </dialog>;
}
