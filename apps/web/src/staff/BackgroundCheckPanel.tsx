import {formatStamp} from "../lib/format";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getBackgroundCheckReportUrl,
  getStaffBackgroundCheck,
  staffBackgroundCheckAction,
  uploadBackgroundCheckReport,
  type StaffBackgroundCheckContext
} from "../lib/backgroundChecks";

function pretty(value: string | null | undefined) {
  return String(value || "Not requested").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function BackgroundCheckPanel({ applicationId,onChanged }: { applicationId: string;onChanged?:()=>Promise<void>|void }) {
  const [context, setContext] = useState<StaffBackgroundCheckContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [externalReferenceId, setExternalReferenceId] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);

  async function refresh() {
    setContext(await getStaffBackgroundCheck(applicationId));
  }

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const next = await getStaffBackgroundCheck(applicationId);
        if (current) setContext(next);
      } catch (err) {
        if (current) setError(err instanceof Error ? err.message : "Could not load background check.");
      } finally { if (current) setLoading(false); }
    })();
    return () => { current = false; };
  }, [applicationId]);

  async function act(action: "mark_requested" | "complete" | "follow_up_required" | "cancel_and_replace") {
    if (action === "follow_up_required" && !note.trim()) { setError("Add an internal follow-up note."); return; }
    if (action === "cancel_and_replace" && !note.trim()) { setError("Add a reason for replacing this request."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      await staffBackgroundCheckAction({ applicationId, action, note: note.trim() || null, externalReferenceId: externalReferenceId.trim() || null });
      setNote(""); setExternalReferenceId("");
      setNotice(action === "mark_requested" ? "Background check marked as requested. The applicant can now see the action item." : action === "complete" ? "Background check requirement completed." : action === "follow_up_required" ? "Background check moved to follow-up required." : "A replacement background-check case is ready.");
      await refresh();
      await onChanged?.();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update background check."); }
    finally { setBusy(false); }
  }

  async function upload() {
    const caseId = context?.case?.caseId;
    if (!caseId || !file) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await uploadBackgroundCheckReport(caseId, file);
      setFile(null);
      setNotice("Background check report uploaded securely. Review it, then complete the requirement or mark follow-up required.");
      await refresh();
      await onChanged?.();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not upload report."); }
    finally { setBusy(false); }
  }

  async function openReport() {
    const caseId = context?.case?.caseId;
    if (!caseId) return;
    setBusy(true); setError("");
    try {
      const url = await getBackgroundCheckReportUrl(caseId);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not open report."); }
    finally { setBusy(false); }
  }

  if (loading) return <section className="card embedded-panel"><p className="muted">Loading background check…</p></section>;
  if (!context) return <section className="card embedded-panel"><div className="errors">{error || "Background check could not be loaded."}</div></section>;

  const current = context.case;
  const status = current?.status || "not_requested";
  const canUpload = Boolean(current && !["complete","cancelled"].includes(status));
  const isComplete=status==="complete";

  const applicantProviderDetails=(
    <div className="file-panel">
      <section>
        <h3>Applicant</h3>
        <div className="req-row"><span>Name</span><strong>{context.applicantName}</strong></div>
        <div className="req-row"><span>Email</span><strong>{context.email}</strong></div>
        <div className="actions">
          <button className="btn btn-secondary" type="button" onClick={() => void navigator.clipboard.writeText(context.applicantName)}>Copy name</button>
          <button className="btn btn-secondary" type="button" onClick={() => void navigator.clipboard.writeText(context.email)}>Copy email</button>
        </div>
      </section>
      <section>
        <h3>Provider</h3>
        <div className="req-row"><span>Provider</span><strong>{context.provider.providerName || "Not configured"}</strong></div>
        {context.provider.adminUrl && <div className="actions"><a className="btn btn-primary" href={context.provider.adminUrl} target="_blank" rel="noreferrer">Open provider website</a></div>}
      </section>
    </div>
  );

  return <section className="card embedded-panel">
    {!isComplete&&<p className="eyebrow">Background Check</p>}
    {isComplete?<p className="muted staff-background-complete">Requirement complete. The confidential report remains available to authorized reviewers.</p>:
    <div className="dash-head">
      <div><h2 className="panel-title">{pretty(status)}</h2><p className="muted">The third-party provider performs the check; this platform tracks the request, applicant completion, report, review, and final requirement status.</p></div>
      <div className="progress-num"><span>Region</span>{context.regionName || "—"}</div>
    </div>}
    {error && <div className="errors panel-notice">{error}</div>}
    {notice && <div className="ok panel-notice">{notice}</div>}

    {!isComplete&&!context.provider.enabled && <div className="errors panel-notice">Background checks are not configured for this region. <Link to="/settings?section=background">Open Region Settings</Link> to add the provider and portal URL.</div>}

    {isComplete?<details className="panel-section staff-background-details">
      <summary>Provider and applicant details</summary>
      {applicantProviderDetails}
    </details>:applicantProviderDetails}

    {status === "not_requested" && <div className="panel-section">
      <p className="muted">Enter the applicant on the regional provider site, send the provider request, then mark it sent here.</p>
      <label>Provider reference / order ID <span className="muted">(optional)</span><input value={externalReferenceId} onChange={(event) => setExternalReferenceId(event.target.value)} placeholder="Optional vendor reference" /></label>
      <div className="actions"><button className="btn btn-primary" disabled={busy || !context.provider.enabled} type="button" onClick={() => void act("mark_requested")}>Request sent</button></div>
    </div>}

    {status === "requested" && <div className="panel-section"><div className="ok">Applicant action required. Their pathway tells them to complete the provider request and confirm when finished.</div></div>}
    {status === "applicant_reported_complete" && <div className="panel-section"><div className="ok">Applicant reported completion. Awaiting the provider report.</div></div>}
    {status === "follow_up_required" && <div className="panel-section"><div className="errors">Internal follow-up required. The applicant only sees that the background check is under review.</div>{current?.followUpNote && <p><strong>Internal note:</strong> {current.followUpNote}</p>}</div>}

    {canUpload && <div className="panel-section">
      <h3>Provider report</h3>
      <p className="muted">PDF only. The report is stored in restricted private storage and is not visible to the applicant or District Director.</p>
      <input type="file" accept="application/pdf,.pdf" onChange={(event) => setFile(event.target.files?.[0] || null)} />
      <div className="actions"><button className="btn btn-primary" disabled={busy || !file} type="button" onClick={() => void upload()}>Upload report</button></div>
    </div>}

    {context.report && <div className="panel-section">
      <div className="req-row"><span>Report</span><strong>{context.report.filename}</strong></div>
      <div className="actions"><button className="btn btn-secondary" disabled={busy} type="button" onClick={() => void openReport()}>Open secure report</button></div>
    </div>}

    {(status === "report_received" || status === "follow_up_required") && <div className="panel-section">
      <label>Internal review note<textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Required only when marking follow-up required" /></label>
      <div className="actions">
        <button className="btn btn-primary" disabled={busy || !context.report} type="button" onClick={() => void act("complete")}>Background check complete</button>
        <button className="btn btn-secondary" disabled={busy || !context.report} type="button" onClick={() => void act("follow_up_required")}>Follow-up required</button>
      </div>
    </div>}

    {current && !["complete","cancelled","not_requested"].includes(status) && <div className="panel-section">
      <details><summary>Replace this request</summary><p className="muted">Use this if the provider request must be cancelled and started again. The old case remains in the audit history.</p><label>Reason<textarea value={note} onChange={(event) => setNote(event.target.value)} /></label><div className="actions"><button className="btn btn-secondary" disabled={busy} type="button" onClick={() => void act("cancel_and_replace")}>Cancel and create replacement</button></div></details>
    </div>}

    {context.events.length > 0 && <details className="panel-section activity-details"><summary>Background check activity</summary>{context.events.map((event, index) => <div className="req-row" key={`${event.at}-${index}`}><span>{pretty(event.type)}</span><span className="muted">{formatStamp(event.at)}</span></div>)}</details>}
  </section>;
}
