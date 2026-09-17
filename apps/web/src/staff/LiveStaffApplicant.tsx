import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { getLiveAuthSession } from "../lib/liveApplicant";
import { getLiveStaffContext, type LiveStaffContext } from "../lib/references";
import { getStaffBackgroundCheckStatus, type StaffBackgroundCheckStatus } from "../lib/backgroundChecks";
import BackgroundCheckPanel from "./BackgroundCheckPanel";
import {
  getStaffApplicant,
  resendStaffInvite,
  sendLiveApplicantInvite,
  transitionStaffIntake,
  type LiveStaffApplicant
} from "../lib/staffApplicants";

type Answers = Record<string, unknown>;

function pretty(value: string | null | undefined) {
  return String(value || "Not started").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function text(value: unknown) {
  if (value === true) return "Yes";
  if (value === false) return "No";
  return String(value || "").trim();
}

function Field({ label, value }: { label: string; value: unknown }) {
  const rendered = text(value);
  if (!rendered) return null;
  return <div className="file-block"><p className="label">{label}</p><p style={{ whiteSpace: "pre-wrap" }}>{rendered}</p></div>;
}

export default function LiveStaffApplicant() {
  const { id = "" } = useParams();
  const [staff, setStaff] = useState<LiveStaffContext | null>(null);
  const [row, setRow] = useState<LiveStaffApplicant | null>(null);
  const [backgroundStatus, setBackgroundStatus] = useState<StaffBackgroundCheckStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [districtId, setDistrictId] = useState("");
  const [credentialTypeCode, setCredentialTypeCode] = useState("");
  const [note, setNote] = useState("");
  const [inviteUrl, setInviteUrl] = useState("");

  async function refresh() {
    const next = await getStaffApplicant(id);
    setRow(next);
    if (next) {
      setDistrictId(next.districtId || next.districtOptions[0]?.id || "");
      setCredentialTypeCode(next.credentialTypeCode || next.credentialTypeOptions[0]?.code || "");
      try { setBackgroundStatus(await getStaffBackgroundCheckStatus(next.applicationId)); }
      catch { setBackgroundStatus(null); }
    }
  }

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const auth = await getLiveAuthSession();
        if (!current) return;
        if (!auth) { setSignedIn(false); return; }
        const nextStaff = await getLiveStaffContext();
        if (!current) return;
        setStaff(nextStaff);
        if (nextStaff) {
          const next = await getStaffApplicant(id);
          if (!current) return;
          setRow(next);
          if (next) {
            setDistrictId(next.districtId || next.districtOptions[0]?.id || "");
            setCredentialTypeCode(next.credentialTypeCode || next.credentialTypeOptions[0]?.code || "");
            try {
              const status = await getStaffBackgroundCheckStatus(next.applicationId);
              if (current) setBackgroundStatus(status);
            } catch {
              if (current) setBackgroundStatus(null);
            }
          }
        }
      } catch (err) {
        if (current) setError(err instanceof Error ? err.message : "Could not load this applicant.");
      } finally { if (current) setLoading(false); }
    })();
    return () => { current = false; };
  }, [id]);

  const roles = useMemo(() => new Set(staff?.roles.map((item) => item.role) || []), [staff]);
  const canManage = roles.has("national_administrator") || roles.has("credentialing_manager");
  const canDistrict = canManage || roles.has("district_director");
  const canRed = canManage || roles.has("red") || roles.has("national_administrator");
  const canBackgroundReports = canManage || roles.has("regional_administrator") || roles.has("red");

  async function act(action: string) {
    if (!row) return;
    if (["cm_decline_intake", "dd_decline_intake", "red_decline_intake"].includes(action) && !note.trim()) {
      setError("Add a short note explaining the decline.");
      return;
    }
    if (["confirm_routing_to_district", "confirm_routing_with_exception"].includes(action) && !districtId) {
      setError("Choose a district first.");
      return;
    }
    if (action === "red_approve_intake" && !credentialTypeCode) {
      setError("Choose the credential type before approving.");
      return;
    }

    setBusy(true); setError(""); setNotice(""); setInviteUrl("");
    try {
      const result = await transitionStaffIntake({
        applicationId: row.applicationId,
        action,
        districtId,
        credentialTypeCode,
        note: note.trim() || null
      });
      setNote("");
      if (result.inviteToken && result.inviteEmail) {
        const mail = await sendLiveApplicantInvite({
          email: result.inviteEmail,
          applicantName: row.applicantName,
          token: result.inviteToken,
          regionName: row.regionName
        });
        setInviteUrl(mail.inviteUrl);
        setNotice(mail.sent ? `Applicant approved and invitation emailed to ${result.inviteEmail}.` : `Applicant approved. The invitation is ready, but email was not sent: ${mail.reason}`);
      } else {
        setNotice("Applicant record updated.");
      }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update this applicant.");
    } finally { setBusy(false); }
  }

  async function resendInvite() {
    if (!row) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await resendStaffInvite(row.applicationId);
      const mail = await sendLiveApplicantInvite({ email: result.inviteEmail, applicantName: row.applicantName, token: result.inviteToken, regionName: row.regionName });
      setInviteUrl(mail.inviteUrl);
      setNotice(mail.sent ? `A new invitation was emailed to ${result.inviteEmail}.` : `A new invitation is ready, but email was not sent: ${mail.reason}`);
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not resend the invitation."); }
    finally { setBusy(false); }
  }

  if (!signedIn) return <Navigate to="/login" replace />;
  if (loading) return <div className="wrap"><p className="muted">Loading applicant…</p></div>;
  if (!staff) return <div className="wrap"><div className="errors">This account does not have credentialing staff access.</div></div>;
  if (!row) return <div className="wrap"><p>Applicant not found, or not visible to your staff role.</p><Link to="/staff">Back to applicants</Link></div>;

  const answers = row.gettingAcquaintedAnswers as Answers;
  const address = (answers.address || {}) as Record<string, unknown>;
  const pastor = (answers.pastor || {}) as Record<string, unknown>;
  const marital = (answers.marital || {}) as Record<string, unknown>;

  return <div className="wrap wide">
    <div className="dash-head">
      <div><p className="eyebrow">{row.displayId} · {row.regionName || "Region pending"}</p><h1>{row.applicantName}</h1><p className="muted">{row.email}{row.phone ? ` · ${row.phone}` : ""}</p></div>
      <div><Link className="btn btn-secondary" to="/staff">Back to applicants</Link></div>
    </div>

    {error && <div className="errors" style={{ marginBottom: 16 }}>{error}</div>}
    {notice && <div className="ok" style={{ marginBottom: 16 }}>{notice}</div>}
    {inviteUrl && <section className="card" style={{ marginBottom: 18 }}><h2>Applicant invitation</h2><p className="muted">Keep this link available until the applicant creates their account.</p><input readOnly value={inviteUrl} /><div className="actions"><button className="btn btn-secondary" type="button" onClick={() => void navigator.clipboard.writeText(inviteUrl)}>Copy invitation link</button></div></section>}

    <div className="grid-3" style={{ marginBottom: 18 }}>
      <div className="card"><p className="label">Workflow</p><div className="stat" style={{ fontSize: 20 }}>{pretty(row.workflowState)}</div></div>
      <div className="card"><p className="label">References</p><div className="stat" style={{ fontSize: 20 }}>{pretty(row.referencesStatus)}</div></div>
      <div className="card"><p className="label">Doctrine</p><div className="stat" style={{ fontSize: 20 }}>{pretty(row.doctrineStatus)}</div></div>
    </div>

    {row.hasOpenException && <div className="errors" style={{ marginBottom: 18 }}>This file has an additional regional review requirement. The confidential details are kept in the protected exception workflow.</div>}

    <section className="card" style={{ marginBottom: 18 }}>
      <p className="eyebrow">Current step</p>
      {row.workflowState === "awaiting_routing" && canManage && <>
        <h2>Route Getting Acquainted</h2>
        <label>District<select value={districtId} onChange={(event) => setDistrictId(event.target.value)}><option value="">Choose district</option>{row.districtOptions.map((item) => <option key={item.id} value={item.id}>{item.code} — {item.name}</option>)}</select></label>
        <label>Staff note<textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional unless declining" /></label>
        <div className="actions"><button className="btn btn-primary" disabled={busy || !districtId} onClick={() => void act("confirm_routing_to_district")}>Send to District Director</button>{row.hasOpenException && <button className="btn btn-secondary" disabled={busy || !districtId} onClick={() => void act("confirm_routing_with_exception")}>Send to RED exception review</button>}<button className="btn btn-secondary" disabled={busy} onClick={() => void act("cm_decline_intake")}>Decline</button></div>
      </>}

      {row.workflowState === "awaiting_district_review" && canDistrict && <>
        <h2>District Director review</h2><p className="muted">Review the Getting Acquainted responses below, then approve for RED review or decline with a note.</p>
        <label>Review note<textarea value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <div className="actions"><button className="btn btn-primary" disabled={busy} onClick={() => void act("dd_approve_intake")}>Approve → RED review</button><button className="btn btn-secondary" disabled={busy} onClick={() => void act("dd_decline_intake")}>Decline</button></div>
      </>}

      {(row.workflowState === "awaiting_red_review" || row.workflowState === "red_exception_review") && canRed && <>
        <h2>Regional Executive Director review</h2>
        <label>Credential type<select value={credentialTypeCode} onChange={(event) => setCredentialTypeCode(event.target.value)}><option value="">Choose credential type</option>{row.credentialTypeOptions.map((item) => <option key={item.id} value={item.code}>{item.name}</option>)}</select></label>
        <label>Review note<textarea value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <div className="actions"><button className="btn btn-primary" disabled={busy || !credentialTypeCode} onClick={() => void act("red_approve_intake")}>Approve and invite applicant</button><button className="btn btn-secondary" disabled={busy} onClick={() => void act("red_decline_intake")}>Decline</button></div>
      </>}

      {row.workflowState === "invited" && <><h2>Waiting for applicant account</h2><p className="muted">The applicant has been approved and must create their credentialing account from the secure invitation.</p>{canRed && <div className="actions"><button className="btn btn-secondary" disabled={busy} onClick={() => void resendInvite()}>Create and send a new invitation</button></div>}</>}
      {row.workflowState === "active_pathway" && <><h2>Credentialing pathway active</h2><p className="muted">The applicant has created an account and is completing the credentialing pathway.</p><div className="actions"><Link className="btn btn-secondary" to="/staff/references">References workspace</Link><Link className="btn btn-secondary" to="/staff/doctrine">Doctrine workspace</Link></div></>}
      {["declined","withdrawn","archived","credentialed"].includes(row.workflowState) && <><h2>{pretty(row.workflowState)}</h2><p className="muted">This file is not currently awaiting an intake action.</p></>}
      {!(["awaiting_routing","awaiting_district_review","awaiting_red_review","red_exception_review","invited","active_pathway","declined","withdrawn","archived","credentialed"].includes(row.workflowState)) && <><h2>{pretty(row.workflowState)}</h2><p className="muted">This stage is visible here while its full staff controls are migrated from the old prototype into the live platform.</p></>}
    </section>

    {canBackgroundReports ? <BackgroundCheckPanel applicationId={row.applicationId} /> : <section className="card" style={{ marginBottom: 18 }}>
      <p className="eyebrow">Background Check</p>
      <h2>{pretty(backgroundStatus?.status || "not_requested")}</h2>
      <p className="muted">This view shows requirement status only. Background-check reports and internal review details are restricted to authorized regional credentialing staff.</p>
    </section>}

    <section className="card" style={{ marginBottom: 18 }}>
      <p className="eyebrow">Getting Acquainted</p><h2>Applicant responses</h2>
      <div className="file-panel">
        <section><h3>Call and preparation</h3><Field label="God's call" value={answers.godsCall} /><Field label="Why seeking a credential" value={answers.whySeekingCredential} /><Field label="Ministry preparation" value={answers.ministryPreparation} /><Field label="Family attitude toward ministry" value={answers.familyAttitude} /></section>
        <section><h3>Church and Open Bible</h3><Field label="Church" value={answers.churchName} /><Field label="Pastor" value={pastor.name} /><Field label="Pastor email" value={pastor.email} /><Field label="Pastor supportive" value={pastor.supportive} /><Field label="How they learned about Open Bible" value={answers.howLearnedAboutOpenBible} /><Field label="Why interested" value={answers.whyInterested} /><Field label="Fellowship" value={answers.fellowshipLength} /></section>
        <section><h3>Identity and contact</h3><Field label="Legal name" value={answers.legalName} /><Field label="Preferred name" value={answers.preferredName} /><Field label="Email" value={answers.email} /><Field label="Phone" value={answers.phone} /><Field label="Address" value={[address.line1,address.line2,address.city,address.state,address.postalCode].filter(Boolean).join(", ")} /></section>
        <section><h3>Family</h3><Field label="Marital status" value={marital.status} /><Field label="Spouse" value={answers.spouseName} /></section>
      </div>
    </section>

    {row.history.length > 0 && <section className="card"><h2>Activity</h2>{row.history.map((item, index) => <div key={`${item.at}-${index}`} className="req-row"><span>{pretty(item.action)}</span><span className="muted">{new Date(item.at).toLocaleString()}</span></div>)}</section>}
  </div>;
}
