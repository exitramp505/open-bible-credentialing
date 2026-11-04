import {useEffect,useState,type ReactNode} from "react";
import {Link} from "react-router-dom";
import {getLiveApplicantContext} from "../lib/liveApplicant";

/** A paused applicant may sign in and view their status, but cannot keep
 * submitting steps from a previously bookmarked form or lesson URL. */
export default function ApplicantHoldGate({children}:{children:ReactNode}){
  const [state,setState]=useState<"checking"|"open"|"held"|"unavailable">("checking");
  useEffect(()=>{
    let live=true;
    void getLiveApplicantContext()
      .then(value=>{if(live)setState(value?.workflowState==="on_hold"?"held":value?"open":"unavailable");})
      .catch(()=>{if(live)setState("unavailable");});
    return()=>{live=false;};
  },[]);
  if(state==="checking")return <div className="wrap page-shell page-standard"><p className="muted">Checking your pathway status…</p></div>;
  if(state==="held")return <div className="wrap page-shell page-standard">
    <section className="card" role="status">
      <h1>Your pathway is on hold</h1>
      <p>Your credentialing office has paused your application. Everything you have completed is saved. There is nothing you need to submit until they resume your pathway.</p>
      <Link className="btn btn-secondary" to="/me">Return to my pathway</Link>
    </section>
  </div>;
  if(state==="unavailable")return <div className="wrap page-shell page-standard">
    <section className="card" role="status">
      <h1>Pathway unavailable</h1>
      <p>Sign in and open My pathway to review your current credentialing status.</p>
      <Link className="btn btn-secondary" to="/me">My pathway</Link>
    </section>
  </div>;
  return <>{children}</>;
}
