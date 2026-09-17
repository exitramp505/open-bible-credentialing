import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  buildStaffInterviewPacket,
  getStaffInterviewPacketBuilder,
  type InterviewPacketBuilderContext
} from "../lib/interviewPackets";

function formatWhen(value: string) {
  return new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

export default function InterviewPacketPanel({ applicationId }: { applicationId: string }) {
  const [context, setContext] = useState<InterviewPacketBuilderContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build the interview packet.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <section className="card" style={{ marginTop: 18 }}><p className="muted">Loading interview packet builder…</p></section>;
  if (!context) return <section className="card" style={{ marginTop: 18 }}><p className="label">Interview packet</p><div className="errors">{error || "Interview packet data is unavailable."}</div></section>;

  return <section className="card packet-builder" style={{ marginTop: 18 }}>
    <div className="packet-builder-head">
      <div>
        <p className="label">Pre-interview packet</p>
        <h2 style={{ marginTop: 4 }}>Interview Packet Builder</h2>
        <p className="muted">Collects the credentialing record into a versioned, read-only snapshot for the interview committee. Building a new version never changes an older packet.</p>
      </div>
      <span className={`pill ${context.preview.readyForInterview ? "" : "warn"}`}>
        {context.preview.readyForInterview ? "Interview-ready" : `${missing.length} prerequisite${missing.length === 1 ? "" : "s"} incomplete`}
      </span>
    </div>

    {error && <div className="errors" style={{ marginTop: 14 }}>{error}</div>}
    {notice && <div className="ok" style={{ marginTop: 14 }}>{notice}</div>}

    <div className="packet-readiness" style={{ marginTop: 16 }}>
      {context.preview.readiness.map((item) => <div className="packet-readiness-row" key={item.key}>
        <span aria-hidden="true">{item.tracked === false ? "◇" : item.complete ? "✓" : "○"}</span>
        <div>
          <strong>{item.label}</strong>
          {item.note && <div className="muted" style={{ fontSize: 12 }}>{item.note}</div>}
        </div>
        <span className="muted">{item.tracked === false ? "Verify externally" : item.complete ? "Complete" : "Missing"}</span>
      </div>)}
    </div>

    {external.length > 0 && <div className="packet-note" style={{ marginTop: 14 }}>
      <strong>External checks are intentionally visible.</strong> The builder does not mark the packet fully verified for items the credentialing site does not yet track natively.
    </div>}

    <div className="actions">
      {context.canBuild ? <button className="btn btn-primary" disabled={busy} onClick={() => void build()}>
        {busy ? "Building…" : context.preview.readyForInterview ? "Build frozen interview packet" : "Build review packet anyway"}
      </button> : <span className="muted">Your role can review packets but cannot create a new packet version.</span>}
    </div>

    {context.history.length > 0 && <div style={{ marginTop: 22 }}>
      <p className="label">Packet history</p>
      <div className="packet-history">
        {context.history.map((item) => <div className="packet-history-row" key={item.packetId}>
          <div>
            <strong>Version {item.version}</strong>
            <div className="muted" style={{ fontSize: 12 }}>{formatWhen(item.createdAt)}{item.createdBy ? ` · ${item.createdBy}` : ""}</div>
          </div>
          <div className="packet-history-meta">
            <span className={`pill ${item.ready ? "" : "warn"}`}>{item.ready ? "Ready" : "Review copy"}</span>
            <span className="pill">{item.status === "frozen" ? "Current" : "Superseded"}</span>
            <Link className="btn btn-secondary" to={`/staff/${applicationId}/interview-packet/${item.packetId}`}>Open</Link>
          </div>
        </div>)}
      </div>
    </div>}
  </section>;
}
