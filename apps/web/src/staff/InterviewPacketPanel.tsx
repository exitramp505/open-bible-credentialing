import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  buildStaffInterviewPacket,
  deleteStaffInterviewPacket,
  getStaffInterviewPacketBuilder,
  type InterviewPacketBuilderContext
} from "../lib/interviewPackets";

function formatWhen(value: string) {
  return new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

export default function InterviewPacketPanel({ applicationId,onChanged }: { applicationId: string;onChanged?:()=>Promise<void>|void }) {
  const [context, setContext] = useState<InterviewPacketBuilderContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmDelete,setConfirmDelete] = useState<string|null>(null);
  const [deletingPacket,setDeletingPacket] = useState<string|null>(null);

  async function refresh() {
    const next = await getStaffInterviewPacketBuilder(applicationId);
    setContext(next);
  }

  useEffect(() => {
    let current = true;
    void getStaffInterviewPacketBuilder(applicationId)
      .then((next) => { if (current) setContext(next); })
      .catch((err) => { if (current) setError(err instanceof Error ? err.message : "Could not load the interview packet builder."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [applicationId]);

  const missing = useMemo(
    () => (context?.preview.readiness || []).filter((item) => item.blocking && !item.complete),
    [context]
  );
  const external = useMemo(
    () => (context?.preview.readiness || []).filter((item) => item.tracked === false),
    [context]
  );

  async function build() {
    setBusy(true); setError(""); setNotice("");
    try {
      const packet = await buildStaffInterviewPacket(applicationId);
      setNotice(`Interview packet v${packet.version} built and frozen.`);
      await refresh();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build the interview packet.");
    } finally {
      setBusy(false);
    }
  }

  async function deletePacket(packetId:string,version:number) {
    if(deletingPacket)return;
    setDeletingPacket(packetId);setError("");setNotice("");
    try {
      await deleteStaffInterviewPacket(packetId);
      setConfirmDelete(null);
      await refresh();
      await onChanged?.();
      setNotice("Version "+version+" deleted. Applicant records and uploaded files were not changed.");
    } catch(err) {
      setError(err instanceof Error?err.message:"Unable to delete this packet version.");
    } finally {setDeletingPacket(null);}
  }

  if (loading) return <section className="card embedded-panel"><p className="muted">Loading interview packet builder…</p></section>;
  if (!context) return <section className="card embedded-panel"><p className="label">Interview packet</p><div className="errors">{error || "Interview packet data is unavailable."}</div></section>;

  return <section className="card packet-builder embedded-panel">
    <div className="packet-builder-head">
      <div>
        <p className="label">Pre-interview packet</p>
        <h2 className="compact-heading">Interview Packet Builder</h2>
        <p className="muted">Collects the credentialing record into a versioned, read-only snapshot for the interview committee. Building a new version never changes an older packet.</p>
      </div>
      <span className={`pill ${context.preview.readyForInterview ? "" : "warn"}`}>
        {context.preview.readyForInterview ? "Interview-ready" : `${missing.length} prerequisite${missing.length === 1 ? "" : "s"} incomplete`}
      </span>
    </div>

    {error && <div className="errors section-spaced-sm">{error}</div>}
    {notice && <div className="ok section-spaced-sm">{notice}</div>}

    <div className="packet-readiness section-spaced">
      {context.preview.readiness.map((item) => <div className="packet-readiness-row" key={item.key}>
        <span aria-hidden="true">{item.tracked === false ? "◇" : item.complete ? "✓" : "○"}</span>
        <div>
          <strong>{item.label}</strong>
          {item.note && <div className="muted supporting-meta">{item.note}</div>}
        </div>
        <span className="muted">{item.tracked === false ? "Verify externally" : item.complete ? "Complete" : "Missing"}</span>
      </div>)}
    </div>

    {external.length > 0 && <div className="packet-note section-spaced-sm">
      <strong>External checks are intentionally visible.</strong> The builder does not mark the packet fully verified for items the credentialing site does not yet track natively.
    </div>}

    <div className="actions">
      {context.canBuild ? <button className="btn btn-primary" disabled={busy} onClick={() => void build()}>
        {busy ? "Building…" : context.preview.readyForInterview ? "Build frozen interview packet" : "Build review packet anyway"}
      </button> : <span className="muted">Your role can review packets but cannot create a new packet version.</span>}
    </div>

    <div className="panel-section-lg">
      <div className="packet-history-intro">
        <div>
          <h3>Saved packet versions</h3>
          <p className="muted">Open the current packet, or review and remove unused versions.</p>
        </div>
        <span className="muted packet-history-count">{context.history.length} saved</span>
      </div>
      {context.history.length===0?<p className="muted">No packets built yet.</p>:
      <div className="packet-history">
        {context.history.map((item)=> <div className={"packet-history-row"+(item.status==="frozen"?" current":"")} key={item.packetId}>
          <div className="packet-history-main">
            <span className="packet-history-version" aria-label={"Version "+item.version}>{item.version}</span>
            <div className="packet-history-summary">
              <strong>Version {item.version}{item.status==="frozen"?" · Current":""}</strong>
              <p className="muted">{formatWhen(item.createdAt)}{item.createdBy?" · "+item.createdBy:""}</p>
            </div>
          </div>
          <div className="packet-history-meta">
            <span className="packet-history-readiness">{item.ready?"Ready for interview":"Review copy"}</span>
            <Link className="btn btn-secondary" to={"/staff/"+applicationId+"/interview-packet/"+item.packetId}>Open</Link>
            {context.canBuild && <button type="button" className="packet-history-delete" disabled={Boolean(deletingPacket)}
              onClick={()=>setConfirmDelete(confirmDelete===item.packetId?null:item.packetId)}
              aria-expanded={confirmDelete===item.packetId} aria-label={"Delete version "+item.version}>
              Delete
            </button>}
          </div>
          {confirmDelete===item.packetId&&<div className="packet-delete-confirm" role="group" aria-label={"Confirm deleting version "+item.version}>
            <div>
              <strong>Delete version {item.version}?</strong>
              <p>This permanently removes this saved packet, not the applicant's forms or uploads.
                {item.status==="frozen"?" The newest remaining version becomes current.":""}
                {" "}Packets assigned to an interview committee cannot be deleted.</p>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-secondary" disabled={Boolean(deletingPacket)}
                onClick={()=>setConfirmDelete(null)}>Cancel</button>
              <button type="button" className="btn packet-delete-action" disabled={Boolean(deletingPacket)}
                onClick={()=>void deletePacket(item.packetId,item.version)}>
                {deletingPacket===item.packetId?"Deleting…":"Delete packet"}
              </button>
            </div>
          </div>}
        </div>)}
      </div>}
    </div>
  </section>;
}
