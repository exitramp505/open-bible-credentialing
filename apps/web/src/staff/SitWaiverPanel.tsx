import { useEffect, useState } from "react";
import { getStaffSitWaiver, staffSitWaiverAction, type SitWaiverContext } from "../lib/sitWaiver";

function pretty(value: string | null | undefined) {
  return String(value || "not started").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function yesNo(value: unknown) {
  return value === true ? "Yes" : value === false ? "No" : "—";
}

function Field({ label, value }: { label: string; value: unknown }) {
  const rendered = value === true || value === false ? yesNo(value) : String(value || "").trim();
  if (!rendered) return null;
  return <div className="file-block"><p className="label">{label}</p><p style={{ whiteSpace: "pre-wrap" }}>{rendered}</p></div>;
}

export default function SitWaiverPanel({ applicationId, canDecide }: { applicationId: string; canDecide: boolean }) {
  const [context, setContext] = useState<SitWaiverContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    setContext(await getStaffSitWaiver(applicationId));
  }

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const next = await getStaffSitWaiver(applicationId);
        if (current) setContext(next);
      } catch (err) {
        if (current) setError(err instanceof Error ? err.message : "Could not load SIT Waiver status.");
      } finally { if (current) setLoading(false); }
    })();
    return () => { current = false; };
  }, [applicationId]);

  async function act(action: "red_approve" | "red_not_approve") {
    setBusy(true); setError(""); setNotice("");
    try {
      const next = await staffSitWaiverAction(applicationId, action, note.trim() || null);
      setContext(next); setNote("");
      setNotice(action === "red_approve" ? "Regional approval recorded. The waiver is now pending National review." : "Regional decision recorded.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the SIT Waiver.");
    } finally { setBusy(false); }
  }

  if (loading) return <section className="card" style={{ marginBottom: 18 }}><p className="eyebrow">SIT Waiver</p><p className="muted">Loading…</p></section>;
  if (!context) return null;

  const a = context.answers || {};
  const s = context.screening || {};

  return <section className="card" style={{ marginBottom: 18 }}>
    <p className="eyebrow">Secular Income Tithe Waiver</p>
    <div className="req-row"><h2 style={{ margin: 0 }}>{pretty(context.status)}</h2><strong>{context.qualifies ? "Waiver pathway" : context.status === "not_applicable" ? "Does not apply" : "Screening incomplete"}</strong></div>
    {error && <div className="errors" style={{ marginTop: 12 }}>{error}</div>}
    {notice && <div className="ok" style={{ marginTop: 12 }}>{notice}</div>}

    {context.status !== "not_started" && <div className="file-panel" style={{ marginTop: 14 }}>
      <section><h3>Eligibility screening</h3><Field label="Secular income" value={s.hasSecularIncome} /><Field label="Ministry other than Lead Pastor" value={s.ministryOtherThanLeadPastor} /><Field label="Attends affiliated Open Bible Church" value={s.attendsAffiliatedOpenBibleChurch} /></section>
      {context.qualifies && <>
        <section><h3>Church</h3><Field label="Church" value={a.affiliatedChurchName} /><Field label="Church address" value={a.affiliatedChurchAddress} /><Field label="Lead Pastor" value={a.leadPastorName} /><Field label="Lead Pastor email" value={a.leadPastorEmail} /><Field label="Church in full cooperation" value={a.churchInFullCooperation} /></section>
        <section><h3>Income and ministry</h3><Field label="Secular occupation" value={a.secularOccupation} /><Field label="Secular hours weekly" value={a.secularHoursWeekly} /><Field label="On church staff" value={a.churchStaff} /><Field label="Church hours weekly" value={a.churchHoursWeekly} /><Field label="Compensated by church" value={a.churchCompensated} /><Field label="Tithes ministry income to National" value={a.tithesMinistryIncomeToNational} /></section>
        <section><h3>Applicant acknowledgment</h3><Field label="Signature" value={a.signatureName} /><Field label="Date" value={a.signedDate} /><Field label="$375 fee acknowledged" value={a.feeAcknowledged} /></section>
      </>}
    </div>}

    {context.status === "submitted" && canDecide && <div style={{ marginTop: 16 }}>
      <p className="muted">Regional Executive Director approval is one step in the waiver process. Final approval is not complete until National / the Open Bible Administrative Committee acts.</p>
      <label>Regional review note <span className="muted">(required if not approving)</span></label>
      <textarea value={note} onChange={(event) => setNote(event.target.value)} />
      <div className="actions"><button className="btn btn-primary" disabled={busy} onClick={() => void act("red_approve")}>Approve for National review</button><button className="btn btn-secondary" disabled={busy} onClick={() => void act("red_not_approve")}>Do not approve</button></div>
    </div>}

    {context.status === "national_pending" && <p className="muted" style={{ marginTop: 14 }}>Regional approval has been recorded. Final National / Administrative Committee action is still pending.</p>}
    {context.status === "red_not_approved" && <p className="muted" style={{ marginTop: 14 }}>The regional review did not approve this waiver.{context.redNote ? ` Note: ${context.redNote}` : ""}</p>}
    {context.status === "national_approved" && <p className="ok" style={{ marginTop: 14 }}>Final National approval recorded.</p>}
    {context.status === "national_not_approved" && <p className="muted" style={{ marginTop: 14 }}>National did not approve this waiver.</p>}
  </section>;
}
