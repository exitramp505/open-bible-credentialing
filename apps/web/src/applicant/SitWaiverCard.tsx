import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getApplicantSitWaiver, type SitWaiverContext } from "../lib/sitWaiver";

function status(context: SitWaiverContext | null) {
  if (!context || context.status === "not_started") return "Not started";
  if (context.status === "draft") return "Draft";
  if (context.status === "not_applicable") return "Complete — waiver not applicable";
  if (context.status === "submitted") return "Submitted for regional review";
  if (context.status === "national_pending") return "Regional approval complete — National review pending";
  if (context.status === "red_not_approved") return "Regional follow-up";
  if (context.status === "national_approved") return "Approved";
  if (context.status === "national_not_approved") return "National follow-up";
  return context.status.replaceAll("_", " ");
}

export default function SitWaiverCard({ applicationComplete }: { applicationComplete: boolean }) {
  const [context, setContext] = useState<SitWaiverContext | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!applicationComplete) { setLoaded(true); return; }
    let current = true;
    void getApplicantSitWaiver().then((next) => { if (current) setContext(next); }).catch(() => undefined).finally(() => { if (current) setLoaded(true); });
    return () => { current = false; };
  }, [applicationComplete]);

  const complete = context?.status === "not_applicable" || context?.status === "national_approved";
  const button = context?.status === "draft" ? "Continue SIT Waiver" : context && context.status !== "not_started" ? "View SIT Waiver status" : "Check SIT Waiver eligibility";

  return <section className="card pathway-card applicant-requirement-card">
    <p className="label">6. Secular Income Tithe Waiver</p>
    {!applicationComplete ? <p className="muted">This step opens after you submit your ministerial credential application.</p> : <>
      <p className="muted">A short screening determines whether the SIT Waiver applies. If it does, complete the waiver application for regional and National review.</p>
      <div className="req-row"><span>{complete ? "✓" : "○"} SIT Waiver</span><strong>{loaded ? status(context) : "Loading…"}</strong></div>
      <div className="actions"><Link className="btn btn-primary" to="/me/sit-waiver">{button}</Link></div>
    </>}
  </section>;
}
