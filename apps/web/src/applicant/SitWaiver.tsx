import ApplicantFeedback from "../components/ApplicantFeedback";
import ApplicantPageHeader from "../components/ApplicantPageHeader";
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
  if (loading) return <div className="wrap page-shell page-form"><p className="muted">Loading SIT Waiver…</p></div>;
  if (!applicant) return <div className="wrap page-shell page-form"><h1>Secular Income Tithe Waiver</h1><div className="errors">{error || "Your credentialing file could not be loaded."}</div></div>;
  if (applicant.applicationFormStatus !== "submitted") return <div className="wrap page-shell page-form"><h1>Secular Income Tithe Waiver</h1><p className="muted">Submit your ministerial credential application before completing this step.</p><Link to="/me/application">Return to application</Link></div>;

  return <div className="wrap page-shell page-form">
    <ApplicantPageHeader title={<>Secular Income Tithe Waiver</>} eyebrow={<>{applicant.displayId} · Form 6.0</>}>
      <p className="lede">Answer the three screening questions first. The waiver application only applies when all three conditions are met.</p>
    </ApplicantPageHeader>
    {error && <ApplicantFeedback error>{error}</ApplicantFeedback>}
    {notice && <ApplicantFeedback>{notice}</ApplicantFeedback>}

    {locked ? <>
      <section className="card">
        <p className="label">Status</p><h2>{context?.status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())}</h2>
        <p>{context ? statusCopy(context) : ""}</p>
        {context?.redDecidedAt && <p className="muted">Regional decision recorded {new Date(context.redDecidedAt).toLocaleDateString()}.</p>}
        {context?.nationalDecidedAt && <p className="muted">National decision recorded {new Date(context.nationalDecidedAt).toLocaleDateString()}.</p>}
      </section>
      <div className="actions"><Link className="btn btn-secondary" to="/me">Back to pathway</Link></div>
    </> : <form className="page-section-stack" onSubmit={(event) => void submit(event)}>
      <section className="card">
        <p className="label">Eligibility screening</p>
        <label htmlFor="waiver-field-1">Do you earn income that is not derived from ministry (secular income)?</label>
        <select id="waiver-field-1" required value={boolValue(screening.hasSecularIncome)} onChange={(event) => updateScreening("hasSecularIncome", event.target.value)}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select>
        <label htmlFor="waiver-field-2">Is your service in ministry something other than Lead Pastor?</label>
        <select id="waiver-field-2" required value={boolValue(screening.ministryOtherThanLeadPastor)} onChange={(event) => updateScreening("ministryOtherThanLeadPastor", event.target.value)}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select>
        <label htmlFor="waiver-field-3">Do you attend an affiliated Open Bible Church?</label>
        <select id="waiver-field-3" required value={boolValue(screening.attendsAffiliatedOpenBibleChurch)} onChange={(event) => updateScreening("attendsAffiliatedOpenBibleChurch", event.target.value)}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select>
      </section>

      {screeningComplete && !qualifies && <section className="card">
        <h2>A SIT Waiver does not apply</h2>
        <p>Based on these answers, once credentialed, your ministerial tithe should be sent to the National Office. You do not need to pay the SIT Waiver fee.</p>
        <div className="actions"><button className="btn btn-primary" type="submit" disabled={busy}>Complete this step</button><Link className="btn btn-secondary" to="/me">Back to pathway</Link></div>
      </section>}

      {qualifies && <>
        <section className="card">
          <p className="label">Applicant information</p><h2>{context?.applicantName || applicant.name}</h2>
          <label htmlFor="waiver-field-4">Mailing address</label><textarea id="waiver-field-4" value={answers.mailingAddress || ""} onChange={(event) => updateAnswer("mailingAddress", event.target.value)} />
          <label htmlFor="waiver-field-5">Primary phone number</label><input id="waiver-field-5" type="tel" value={answers.primaryPhone || ""} onChange={(event) => updateAnswer("primaryPhone", event.target.value)} />
          <label htmlFor="waiver-field-6">Secondary phone number <span className="muted">(optional)</span></label><input id="waiver-field-6" type="tel" value={answers.secondaryPhone || ""} onChange={(event) => updateAnswer("secondaryPhone", event.target.value)} />
          <label htmlFor="waiver-field-7">Email</label><input id="waiver-field-7" type="email" value={answers.email || ""} onChange={(event) => updateAnswer("email", event.target.value)} />
        </section>

        <section className="card">
          <p className="label">Church information</p>
          <label htmlFor="waiver-field-8">Affiliated Open Bible Church you attend</label><input id="waiver-field-8" required value={answers.affiliatedChurchName || ""} onChange={(event) => updateAnswer("affiliatedChurchName", event.target.value)} />
          <label htmlFor="waiver-field-9">Church address</label><textarea id="waiver-field-9" required value={answers.affiliatedChurchAddress || ""} onChange={(event) => updateAnswer("affiliatedChurchAddress", event.target.value)} />
          <label htmlFor="waiver-field-10">Lead Pastor's name</label><input id="waiver-field-10" required value={answers.leadPastorName || ""} onChange={(event) => updateAnswer("leadPastorName", event.target.value)} />
          <label htmlFor="waiver-field-11">Lead Pastor's email</label><input id="waiver-field-11" required type="email" value={answers.leadPastorEmail || ""} onChange={(event) => updateAnswer("leadPastorEmail", event.target.value)} />
          <label htmlFor="waiver-field-12">To the best of your knowledge, has your church been in full cooperation with the provisions, procedures, and regulations of the Open Bible Manual, including the 5% and MVP for the previous two years?</label>
          <select id="waiver-field-12" required value={boolValue(answers.churchInFullCooperation)} onChange={(event) => updateAnswer("churchInFullCooperation", event.target.value === "" ? undefined : event.target.value === "yes")}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select>
        </section>

        <section className="card">
          <p className="label">Income and ministry</p>
          <label htmlFor="waiver-field-13">Minister's secular occupation</label><input id="waiver-field-13" required value={answers.secularOccupation || ""} onChange={(event) => updateAnswer("secularOccupation", event.target.value)} />
          <label htmlFor="waiver-field-14">Number of hours worked weekly in this occupation</label><input id="waiver-field-14" required type="number" min="0" max="168" step="0.5" value={answers.secularHoursWeekly || ""} onChange={(event) => updateAnswer("secularHoursWeekly", event.target.value)} />
          <label htmlFor="waiver-field-15">Are you on staff at the church?</label>
          <select id="waiver-field-15" required value={boolValue(answers.churchStaff)} onChange={(event) => updateAnswer("churchStaff", event.target.value === "" ? undefined : event.target.value === "yes")}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select>
          {answers.churchStaff === true && <>
            <label htmlFor="waiver-field-16">If yes, how many hours do you work for the church each week?</label><input id="waiver-field-16" required type="number" min="0" max="168" step="0.5" value={answers.churchHoursWeekly || ""} onChange={(event) => updateAnswer("churchHoursWeekly", event.target.value)} />
            <label htmlFor="waiver-field-17">Are you compensated by the church?</label><select id="waiver-field-17" required value={boolValue(answers.churchCompensated)} onChange={(event) => updateAnswer("churchCompensated", event.target.value === "" ? undefined : event.target.value === "yes")}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select>
            {answers.churchCompensated === true && <><label htmlFor="waiver-field-18">Are you tithing to the National Office on your ministry income?</label><select id="waiver-field-18" required value={boolValue(answers.tithesMinistryIncomeToNational)} onChange={(event) => updateAnswer("tithesMinistryIncomeToNational", event.target.value === "" ? undefined : event.target.value === "yes")}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select></>}
          </>}
        </section>

        <section className="card">
          <p className="label">Signature and fee acknowledgment</p>
          <label htmlFor="waiver-field-19">Type your full name as your signature</label><input id="waiver-field-19" required value={answers.signatureName || ""} onChange={(event) => updateAnswer("signatureName", event.target.value)} />
          <label htmlFor="waiver-field-20">Date</label><input id="waiver-field-20" required type="date" value={answers.signedDate || ""} onChange={(event) => updateAnswer("signedDate", event.target.value)} />
          <label className="check"><input type="checkbox" checked={Boolean(answers.feeAcknowledged)} onChange={(event) => updateAnswer("feeAcknowledged", event.target.checked)} /> I understand that the current SIT Waiver fee is $375 and the waiver will not be processed until the required fee has been received by the National Office.</label>
        </section>

        <div className="actions"><button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void save(false)}>Save draft</button><button className="btn btn-primary" type="submit" disabled={busy || !answers.feeAcknowledged}>{busy ? "Saving…" : "Submit SIT Waiver"}</button><Link className="btn btn-secondary" to="/me">Back to pathway</Link></div>
      </>}
    </form>}
  </div>;
}
