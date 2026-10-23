import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import {downloadInterviewPacketPdf} from "../lib/interviewPdfExport";
import {packetPublicFields} from "@shared/interview-pdf-core.js";
import {requireSupabase} from "../lib/supabase";
import {
  getStaffInterviewPacket,
  openPacketDocument,
  type FrozenInterviewPacket,
  type PacketDocument
} from "../lib/interviewPackets";

function labelFor(key: string) {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : key;
}

function scalar(value: unknown) {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value === null || value === undefined || value === "") return "—";
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) {
    const date = new Date(text);
    if (!Number.isNaN(date.valueOf())) return date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  }
  return text;
}

function hasDisplayValue(value: unknown): boolean {
  if (value === null || value === undefined || value === "") return false;
  if (Array.isArray(value)) return value.some(hasDisplayValue);
  if (typeof value === "object") return Object.values(value as Record<string, unknown>).some(hasDisplayValue);
  return true;
}

function RenderValue({ value }: { value: unknown }): ReactNode {
  if (Array.isArray(value)) {
    if (!value.length) return <span className="packet-empty">None recorded</span>;
    if (value.every((item) => typeof item !== "object" || item === null)) {
      return <ul className="packet-inline-list">{value.map((item, index) => <li key={index}>{scalar(item)}</li>)}</ul>;
    }
    return <div className="packet-nested-list">{value.map((item, index) => <div className="packet-nested-card" key={index}><RenderValue value={item} /></div>)}</div>;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, item]) => hasDisplayValue(item));
    if (!entries.length) return <span className="packet-empty">None recorded</span>;
    return <dl className="packet-fields">
      {entries.map(([key, item]) => <div className="packet-field" key={key}>
        <dt>{labelFor(key)}</dt>
        <dd><RenderValue value={item} /></dd>
      </div>)}
    </dl>;
  }
  return <>{scalar(value)}</>;
}

function PacketSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className="packet-section">
    <h2>{title}</h2>
    {children}
  </section>;
}

function Readiness({ packet }: { packet: FrozenInterviewPacket }) {
  return <div className="packet-readiness packet-readiness-print">
    {packet.snapshot.readiness.map((item) => <div className="packet-readiness-row" key={item.key}>
      <span>{item.tracked === false ? "◇" : item.complete ? "✓" : "○"}</span>
      <div><strong>{item.label}</strong>{item.note && <div className="muted supporting-meta">{item.note}</div>}</div>
      <span>{item.tracked === false ? "Verify externally" : item.complete ? "Complete" : "Missing"}</span>
    </div>)}
  </div>;
}

function References({ rows }: { rows: Array<Record<string, unknown>> }) {
  if (!rows.length) return <p className="packet-empty">No submitted references were captured in this packet version.</p>;
  return <div className="packet-reference-list">
    {rows.map((row, index) => <div className="packet-reference" key={index}>
      <h3>{String(row.recipientName || `Reference ${index + 1}`)}</h3>
      <p className="muted">{[row.referenceType, row.relationshipCapacity, row.organizationName].filter(Boolean).map(String).join(" · ")}</p>
      <RenderValue value={row.answers} />
      {hasDisplayValue(row.flags) && <div className="packet-callout"><strong>Reference flags</strong><RenderValue value={row.flags} /></div>}
    </div>)}
  </div>;
}

export default function InterviewPacketView() {
  const { id = "", packetId = "" } = useParams();
  const [packet, setPacket] = useState<FrozenInterviewPacket | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting,setExporting] = useState(false);
  const [exportStatus,setExportStatus] = useState("");
  const [coverPhotoUrl,setCoverPhotoUrl] = useState<string|null>(null);

  useEffect(() => {
    let current = true;
    void getStaffInterviewPacket(packetId)
      .then((next) => { if (current) setPacket(next); })
      .catch((err) => { if (current) setError(err instanceof Error ? err.message : "Could not load this interview packet."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [packetId]);

  useEffect(()=>{
    if(!packet)return;
    const photos=packet.snapshot.documents.filter((item)=>item.kind==="photo" && item.storagePath);
    const photo=photos[photos.length-1];
    if(!photo)return;
    let active=true;
    let url:string|null=null;
    void requireSupabase().storage.from("credentialing-uploads").download(photo.storagePath)
      .then(({data,error})=>{
        if(error||!data||!active)return;
        url=URL.createObjectURL(data);
        setCoverPhotoUrl(url);
      }).catch(()=>undefined);
    return ()=>{active=false;setCoverPhotoUrl(null);if(url)URL.revokeObjectURL(url);};
  },[packet]);

  async function openDocument(document: PacketDocument) {
    setError("");
    try {
      await openPacketDocument(document.storagePath);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open this document.");
    }
  }

  async function downloadPdf() {
    if(!packet||exporting)return;
    setExporting(true);setExportStatus("Preparing download…");setError("");
    try {
      await downloadInterviewPacketPdf(packet,(status)=>setExportStatus(status));
      setExportStatus("PDF downloaded.");
    } catch(err) {
      setError(err instanceof Error?err.message:"The PDF could not be created.");
      setExportStatus("");
    } finally{setExporting(false);}
  }

  if (loading) return <div className="wrap page-shell page-workspace"><p className="muted">Loading frozen interview packet…</p></div>;
  if (!packet) return <div className="wrap page-shell page-narrow"><h1>Interview packet</h1><div className="errors">{error || "Packet not found."}</div><div className="actions"><Link className="btn btn-secondary" to={`/staff/${id}`}>Back to applicant</Link></div></div>;

  const snapshot = packet.snapshot;
  const applicantName = String(snapshot.applicant?.name || "Applicant");

  return <div className="wrap wide page-shell page-workspace packet-page">
    <div className="packet-actions actions">
      <Link className="btn btn-secondary" to={`/staff/${id}`}>Back to applicant</Link>
      <button type="button" className="btn btn-primary" disabled={exporting} onClick={()=>void downloadPdf()}>
        {exporting?"Preparing PDF…":"Download PDF"}
      </button>
      {exportStatus&&<span className="muted packet-export-status" role="status" aria-live="polite">{exportStatus}</span>}
    </div>
    {error && <div className="errors packet-actions packet-error">{error}</div>}

    <article className="packet-sheet">
      <header className="packet-cover">
        <img src="/brand/obe-east-wordmark.webp" alt="Open Bible East" />
        {coverPhotoUrl&&<figure className="packet-cover-photo">
          <img src={coverPhotoUrl} alt={"Applicant portrait for "+applicantName}/>
          <figcaption>Applicant photo</figcaption>
        </figure>}
        <p className="packet-confidential">{snapshot.confidentiality}</p>
        <h1>Credential Applicant Interview Packet</h1>
        <h2>{applicantName}</h2>
        <div className="packet-cover-meta">
          <span>Packet version <strong>{packet.version}</strong></span>
          <span>Built <strong>{new Date(packet.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</strong></span>
          <span>Status <strong>{packet.ready ? "Interview-ready" : "Review copy — incomplete prerequisites"}</strong></span>
        </div>
        {packet.status === "superseded" && <div className="packet-warning">This is a superseded packet version. Use the current version for the interview unless you are reviewing history.</div>}
      </header>

      <PacketSection title="Packet readiness">
        <p className="muted">This checklist reflects the state of the credentialing record when this packet version was built. External items remain explicitly marked for verification.</p>
        <Readiness packet={packet} />
      </PacketSection>

      <PacketSection title="Applicant profile">
        <dl className="packet-fields">{packetPublicFields(snapshot.applicant).map((field:{label:string;value:string},index:number)=>
          <div className="packet-field" key={index}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}</dl>
      </PacketSection>
      <PacketSection title="Getting Acquainted"><RenderValue value={snapshot.gettingAcquainted} /></PacketSection>
      <PacketSection title="Application for Ministerial Credentials"><RenderValue value={snapshot.credentialApplication} /></PacketSection>

      <PacketSection title="Supporting documents">
        {snapshot.documents.length ? <div className="packet-documents">
          {snapshot.documents.map((document) => <div className="packet-document" key={document.storagePath}>
            <div><strong>{labelFor(document.kind)}</strong><div className="muted">{document.filename}</div></div>
            <button className="btn btn-secondary packet-doc-button" onClick={() => void openDocument(document)}>Open secure source</button>
          </div>)}
        </div> : <p className="packet-empty">No packet-eligible applicant documents were captured in this version.</p>}
        <p className="muted packet-print-note">Download PDF includes the applicant photo on the cover and full scanned image uploads in the appendix. Other permitted source formats are embedded as original attachments.</p>
      </PacketSection>

      <PacketSection title="References"><References rows={snapshot.references} /></PacketSection>
      <PacketSection title="Doctrinal assessment"><RenderValue value={snapshot.doctrine} /></PacketSection>
      <PacketSection title="Background check review"><RenderValue value={snapshot.backgroundCheck} /></PacketSection>
      <PacketSection title="Divorce & Remarriage review"><RenderValue value={snapshot.divorceRemarriage} /></PacketSection>
      <PacketSection title="Secular Income Tithe Waiver"><RenderValue value={snapshot.sitWaiver} /></PacketSection>

      <PacketSection title="Interview preparation">
        {snapshot.interviewPreparation.instructions && <p>{snapshot.interviewPreparation.instructions}</p>}
        {(snapshot.interviewPreparation.focusAreas || []).length > 0 && <ul className="packet-focus-list">
          {(snapshot.interviewPreparation.focusAreas || []).map((item) => <li key={item}>{item}</li>)}
        </ul>}
        <div className="packet-notes-area">
          <strong>Committee notes / questions</strong>
          {Array.from({ length: 8 }).map((_, index) => <div className="packet-note-line" key={index} />)}
        </div>
      </PacketSection>

      <PacketSection title="Privacy and source-record boundaries">
        <p>{snapshot.privacy.reason}</p>
        {(snapshot.privacy.excluded || []).length > 0 && <ul>{(snapshot.privacy.excluded || []).map((item) => <li key={item}>{item}</li>)}</ul>}
        <p className="muted">This packet is a frozen committee snapshot. Protected source workflows remain the system of record for restricted materials.</p>
      </PacketSection>
    </article>
  </div>;
}
