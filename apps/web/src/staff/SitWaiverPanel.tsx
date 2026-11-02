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
  return <div className="file-block"><p className="label">{label}</p><p className="prewrap">{rendered}</p></div>;
}

export default function SitWaiverPanel({ applicationId, canDecide,onChanged }: { applicationId: string; canDecide: boolean;onChanged?:()=>Promise<void>|void }) {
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

  async function act(action: "national_approve" | "national_not_approve") {
    setBusy(true); setError(""); setNotice("");
    try {
      const next = await staffSitWaiverAction(applicationId, action, note.trim() || null);
      setContext(next); setNote("");
      setNotice(action === "national_approve" ? "National approval recorded." : "National decision recorded.");
      await refresh();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the SIT Waiver.");
    } finally { setBusy(false); }
  }

  if (loading) return <section className="card embedded-panel"><p className="eyebrow">SIT Waiver</p><p className="muted">Loading…</p></section>;
  if (!context) return null;

  const a = context.answers || {};
  const screening = context.screening || {};

  return <section className="card embedded-panel">
    <p className="eyebrow">National Office · Confidential Secular Income Tithe Waiver</p>
    <div className="req-row"><h2 className="panel-title flush-heading">{pretty(context.status)}</h2><strong>{context.qualifies ? "Waiver pathway" : context.status === "not_applicable" ? "Does not apply" : "Screening incomplete"}</strong></div>
    {error && <div className="errors section-spaced-sm">{error}</div>}
    {notice && <div className="ok section-spaced-sm">{notice}</div>}

    {context.status !== "not_started" && <div className="file-panel section-spaced-sm">
      <section><h3>Eligibility screening</h3><Field label="Secular income" value={screening.hasSecularIncome} /><Field label="Ministry other than Lead Pastor" value={screening.ministryOtherThanLeadPastor} /><Field label="Attends affiliated Open Bible Church" value={screening.attendsAffiliatedOpenBibleChurch} /></section>
      {context.qualifies && <>
        <section><h3>Church</h3><Field label="Church" value={a.affiliatedChurchName} /><Field label="Church address" value={a.affiliatedChurchAddress} /><Field label="Lead Pastor" value={a.leadPastorName} /><Field label="Lead Pastor email" value={a.leadPastorEmail} /><Field label="Church in full cooperation" value={a.churchInFullCooperation} /></section>
        <section><h3>Income and ministry</h3><Field label="Secular occupation" value={a.secularOccupation} /><Field label="Secular hours weekly" value={a.secularHoursWeekly} /><Field label="On church staff" value={a.churchStaff} /><Field label="Church hours weekly" value={a.churchHoursWeekly} /><Field label="Compensated by church" value={a.churchCompensated} /><Field label="Tithes ministry income to National" value={a.tithesMinistryIncomeToNational} /></section>
        <section><h3>Applicant acknowledgment</h3><Field label="Signature" value={a.signatureName} /><Field label="Date" value={a.signedDate} /><Field label="$375 fee acknowledged" value={a.feeAcknowledged} /></section>
      </>}
    </div>}

    {["submitted","national_pending","red_not_approved"].includes(context.status) && canDecide &&
      <div className="panel-section">
        <p className="muted">This form is submitted directly to the National Office. Its answers are excluded from regional credentialing packets and regional staff access.</p>
        <label>National decision note <span className="muted">(required when not approving)</span>
          <textarea value={note} onChange={event=>setNote(event.target.value)}
            placeholder="Optional approval note, or explanation when not approved."/>
        </label>
        <div className="actions">
          <button className="btn btn-primary" disabled={busy}
            onClick={()=>void act("national_approve")}>Approve SIT Waiver</button>
          <button className="btn btn-secondary" disabled={busy||!note.trim()}
            onClick={()=>void act("national_not_approve")}>Do not approve</button>
        </div>
      </div>}

    {context.status === "national_approved" && <p className="ok section-spaced-sm">Final National approval recorded.</p>}
    {context.status === "national_not_approved" && <p className="muted section-spaced-sm">National did not approve this waiver.</p>}
  </section>;
}
