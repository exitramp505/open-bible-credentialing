import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { getLiveApplicantContext, getLiveAuthSession, type LiveApplicantContext } from "../lib/liveApplicant";
import {
  getApplicantSitWaiver,
  saveApplicantSitWaiver,
  screeningQualifies,
  type SitScreening,
  type SitWaiverAnswers,
  type SitWaiverContext
} from "../lib/sitWaiver";

function boolValue(value: boolean | undefined) {
  return value === true ? "yes" : value === false ? "no" : "";
}

function addressText(address: Record<string, unknown> | undefined) {
  if (!address) return "";
  return [address.line1, address.line2, address.city, address.state, address.postalCode]
    .filter(Boolean)
    .join(", ");
}

function statusCopy(context: SitWaiverContext) {
  if (context.status === "not_applicable") return "Based on your screening answers, a Secular Income Tithe Waiver does not apply. Once credentialed, your ministerial tithe should be sent to the National Office.";
  if (context.status === "submitted") return "Your SIT Waiver application has been submitted and is awaiting Regional Executive Director review.";
  if (context.status === "national_pending") return "Your Regional Executive Director has approved this request for National review. Final approval is still pending with Open Bible Churches.";
  if (context.status === "red_not_approved") return "The regional review did not approve this SIT Waiver request. Contact your credentialing office if you have questions.";
  if (context.status === "national_approved") return "Your SIT Waiver has received final National approval.";
  if (context.status === "national_not_approved") return "Your SIT Waiver was not approved at the National level. Contact your credentialing office if you have questions.";
  return "Complete the screening questions to determine whether this waiver applies to you.";
}

export default function SitWaiver() {
  const [signedIn, setSignedIn] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [applicant, setApplicant] = useState<LiveApplicantContext | null>(null);
  const [context, setContext] = useState<SitWaiverContext | null>(null);
  const [screening, setScreening] = useState<SitScreening>({});
  const [answers, setAnswers] = useState<SitWaiverAnswers>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const auth = await getLiveAuthSession();
        if (!current) return;
        if (!auth) { setSignedIn(false); return; }
        const nextApplicant = await getLiveApplicantContext();
        if (!current) return;
        if (!nextApplicant) throw new Error("Your credentialing file could not be loaded.");
        setApplicant(nextApplicant);
        const next = await getApplicantSitWaiver();
        if (!current) return;
        setContext(next);
        setScreening(next?.screening || {});
        const existing = next?.answers || {};
        setAnswers({
          mailingAddress: existing.mailingAddress || addressText(next?.mailingAddress),
          primaryPhone: existing.primaryPhone || next?.phone || "",
          secondaryPhone: existing.secondaryPhone || "",
          email: existing.email || next?.email || "",
          affiliatedChurchName: existing.affiliatedChurchName || "",
          affiliatedChurchAddress: existing.affiliatedChurchAddress || "",
          leadPastorName: existing.leadPastorName || "",
          leadPastorEmail: existing.leadPastorEmail || "",
          secularOccupation: existing.secularOccupation || "",
          secularHoursWeekly: existing.secularHoursWeekly || "",
          churchStaff: existing.churchStaff,
          churchHoursWeekly: existing.churchHoursWeekly || "",
          churchCompensated: existing.churchCompensated,
          tithesMinistryIncomeToNational: existing.tithesMinistryIncomeToNational,
          churchInFullCooperation: existing.churchInFullCooperation,
          signatureName: existing.signatureName || "",
          signedDate: existing.signedDate || "",
          feeAcknowledged: existing.feeAcknowledged || false
        });
      } catch (err) {
        if (current) setError(err instanceof Error ? err.message : "Could not load the SIT Waiver step.");
      } finally { if (current) setLoading(false); }
    })();
    return () => { current = false; };
  }, []);

  const screeningComplete = useMemo(() =>
    screening.hasSecularIncome !== undefined
    && screening.ministryOtherThanLeadPastor !== undefined
    && screening.attendsAffiliatedOpenBibleChurch !== undefined,
  [screening]);
  const qualifies = screeningQualifies(screening);
  const locked = Boolean(context && !["not_started", "draft"].includes(context.status));

  function updateScreening(key: keyof SitScreening, value: string) {
    setScreening((current) => ({ ...current, [key]: value === "" ? undefined : value === "yes" }));
    setError(""); setNotice("");
  }

  function updateAnswer<K extends keyof SitWaiverAnswers>(key: K, value: SitWaiverAnswers[K]) {
    setAnswers((current) => ({ ...current, [key]: value }));
    setError(""); setNotice("");
  }

  async function save(submit: boolean) {
    setBusy(true); setError(""); setNotice("");
    try {
      const next = await saveApplicantSitWaiver(screening, answers, submit);
      setContext(next);
      setScreening(next.screening || {});
      setAnswers(next.answers || answers);
      setNotice(submit ? "SIT Waiver step submitted." : "SIT Waiver draft saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the SIT Waiver step.");
    } finally { setBusy(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    await save(true);
  }

  if (!signedIn) return <Navigate to="/login" replace />;
  if (loading) return <div className="wrap"><p className="muted">Loading SIT Waiver…</p></div>;
  if (!applicant) return <div className="wrap"><h1>Secular Income Tithe Waiver</h1><div className="errors">{error || "Your credentialing file could not be loaded."}</div></div>;
  if (applicant.applicationFormStatus !== "submitted") return <div className="wrap"><h1>Secular Income Tithe Waiver</h1><p className="muted">Submit your ministerial credential application before completing this step.</p><Link to="/me/application">Return to application</Link></div>;

  return <div className="wrap">
    <p className="eyebrow">{applicant.displayId} · Form 6.0</p>
    <h1>Secular Income Tithe Waiver</h1>
    <p className="lede">Answer the three screening questions first. The waiver application only applies when all three conditions are met.</p>
    {error && <div className="errors" style={{ marginBottom: 16 }}>{error}</div>}
    {notice && <div className="ok" style={{ marginBottom: 16 }}>{notice}</div>}

    {locked ? <>
      <section className="card">
        <p className="label">Status</p><h2>{context?.status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())}</h2>
        <p>{context ? statusCopy(context) : ""}</p>
        {context?.redDecidedAt && <p className="muted">Regional decision recorded {new Date(context.redDecidedAt).toLocaleDateString()}.</p>}
        {context?.nationalDecidedAt && <p className="muted">National decision recorded {new Date(context.nationalDecidedAt).toLocaleDateString()}.</p>}
      </section>
      <div className="actions" style={{ marginTop: 18 }}><Link className="btn btn-secondary" to="/me">Back to pathway</Link></div>
    </> : <form onSubmit={(event) => void submit(event)}>
      <section className="card">
        <p className="label">Eligibility screening</p>
        <label>Do you earn income that is not derived from ministry (secular income)?</label>
        <select required value={boolValue(screening.hasSecularIncome)} onChange={(event) => updateScreening("hasSecularIncome", event.target.value)}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select>
        <label>Is your service in ministry something other than Lead Pastor?</label>
        <select required value={boolValue(screening.ministryOtherThanLeadPastor)} onChange={(event) => updateScreening("ministryOtherThanLeadPastor", event.target.value)}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select>
        <label>Do you attend an affiliated Open Bible Church?</label>
        <select required value={boolValue(screening.attendsAffiliatedOpenBibleChurch)} onChange={(event) => updateScreening("attendsAffiliatedOpenBibleChurch", event.target.value)}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select>
      </section>

      {screeningComplete && !qualifies && <section className="card" style={{ marginTop: 16 }}>
        <h2>A SIT Waiver does not apply</h2>
        <p>Based on these answers, once credentialed, your ministerial tithe should be sent to the National Office. You do not need to pay the SIT Waiver fee.</p>
        <div className="actions"><button className="btn btn-primary" type="submit" disabled={busy}>Complete this step</button><Link className="btn btn-secondary" to="/me">Back to pathway</Link></div>
      </section>}

      {qualifies && <>
        <section className="card" style={{ marginTop: 16 }}>
          <p className="label">Applicant information</p><h2>{context?.applicantName || applicant.name}</h2>
          <label>Mailing address</label><textarea value={answers.mailingAddress || ""} onChange={(event) => updateAnswer("mailingAddress", event.target.value)} />
          <label>Primary phone number</label><input type="tel" value={answers.primaryPhone || ""} onChange={(event) => updateAnswer("primaryPhone", event.target.value)} />
          <label>Secondary phone number <span className="muted">(optional)</span></label><input type="tel" value={answers.secondaryPhone || ""} onChange={(event) => updateAnswer("secondaryPhone", event.target.value)} />
          <label>Email</label><input type="email" value={answers.email || ""} onChange={(event) => updateAnswer("email", event.target.value)} />
        </section>

        <section className="card" style={{ marginTop: 16 }}>
          <p className="label">Church information</p>
          <label>Affiliated Open Bible Church you attend</label><input required value={answers.affiliatedChurchName || ""} onChange={(event) => updateAnswer("affiliatedChurchName", event.target.value)} />
          <label>Church address</label><textarea required value={answers.affiliatedChurchAddress || ""} onChange={(event) => updateAnswer("affiliatedChurchAddress", event.target.value)} />
          <label>Lead Pastor's name</label><input required value={answers.leadPastorName || ""} onChange={(event) => updateAnswer("leadPastorName", event.target.value)} />
          <label>Lead Pastor's email</label><input required type="email" value={answers.leadPastorEmail || ""} onChange={(event) => updateAnswer("leadPastorEmail", event.target.value)} />
          <label>To the best of your knowledge, has your church been in full cooperation with the provisions, procedures, and regulations of the Open Bible Manual, including the 5% and MVP for the previous two years?</label>
          <select required value={boolValue(answers.churchInFullCooperation)} onChange={(event) => updateAnswer("churchInFullCooperation", event.target.value === "" ? undefined : event.target.value === "yes")}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select>
        </section>

        <section className="card" style={{ marginTop: 16 }}>
          <p className="label">Income and ministry</p>
          <label>Minister's secular occupation</label><input required value={answers.secularOccupation || ""} onChange={(event) => updateAnswer("secularOccupation", event.target.value)} />
          <label>Number of hours worked weekly in this occupation</label><input required type="number" min="0" max="168" step="0.5" value={answers.secularHoursWeekly || ""} onChange={(event) => updateAnswer("secularHoursWeekly", event.target.value)} />
          <label>Are you on staff at the church?</label>
          <select required value={boolValue(answers.churchStaff)} onChange={(event) => updateAnswer("churchStaff", event.target.value === "" ? undefined : event.target.value === "yes")}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select>
          {answers.churchStaff === true && <>
            <label>If yes, how many hours do you work for the church each week?</label><input required type="number" min="0" max="168" step="0.5" value={answers.churchHoursWeekly || ""} onChange={(event) => updateAnswer("churchHoursWeekly", event.target.value)} />
            <label>Are you compensated by the church?</label><select required value={boolValue(answers.churchCompensated)} onChange={(event) => updateAnswer("churchCompensated", event.target.value === "" ? undefined : event.target.value === "yes")}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select>
            {answers.churchCompensated === true && <><label>Are you tithing to the National Office on your ministry income?</label><select required value={boolValue(answers.tithesMinistryIncomeToNational)} onChange={(event) => updateAnswer("tithesMinistryIncomeToNational", event.target.value === "" ? undefined : event.target.value === "yes")}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select></>}
          </>}
        </section>

        <section className="card" style={{ marginTop: 16 }}>
          <p className="label">Signature and fee acknowledgment</p>
          <label>Type your full name as your signature</label><input required value={answers.signatureName || ""} onChange={(event) => updateAnswer("signatureName", event.target.value)} />
          <label>Date</label><input required type="date" value={answers.signedDate || ""} onChange={(event) => updateAnswer("signedDate", event.target.value)} />
          <label className="check"><input type="checkbox" checked={Boolean(answers.feeAcknowledged)} onChange={(event) => updateAnswer("feeAcknowledged", event.target.checked)} /> I understand that the current SIT Waiver fee is $375 and the waiver will not be processed until the required fee has been received by the National Office.</label>
        </section>

        <div className="actions" style={{ marginTop: 18 }}><button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void save(false)}>Save draft</button><button className="btn btn-primary" type="submit" disabled={busy || !answers.feeAcknowledged}>{busy ? "Saving…" : "Submit SIT Waiver"}</button><Link className="btn btn-secondary" to="/me">Back to pathway</Link></div>
      </>}
    </form>}
  </div>;
}
