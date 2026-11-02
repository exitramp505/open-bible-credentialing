import {useEffect,useState} from "react";
import {useParams,Link} from "react-router-dom";
import {getLiveAuthSession} from "../lib/liveApplicant";
import DRReviewPanel from "./DRReviewPanel";

export default function DRAssignedPage(){
  const {caseId}=useParams();
  const [signedIn,setSignedIn]=useState<boolean|null>(null);
  useEffect(()=>{
    let active=true;
    void getLiveAuthSession().then(session=>{if(active)setSignedIn(Boolean(session));})
      .catch(()=>{if(active)setSignedIn(false);});
    return()=>{active=false;};
  },[]);
  if(!caseId)return <p className="errors">D&R assignment not found.</p>;
  if(signedIn===null)return <div className="wrap"><p className="muted">Checking your account…</p></div>;
  if(!signedIn)return <div className="wrap">
    <h1>Confidential credentialing review</h1>
    <p>Sign in using the account assigned to this review, then reopen the secure assignment link.</p>
    <Link to="/login" className="btn btn-primary">Sign in</Link>
  </div>;
  return <div className="wrap">
    <p className="eyebrow">Open Bible · Confidential credentialing</p>
    <h1>Assigned D&R interview</h1>
    <p className="muted">Only the assigned interviewer and authorized credentialing staff can view or complete this form.</p>
    <DRReviewPanel applicationId={null} caseId={caseId} mode="interview"/>
    <p className="muted"><Link to="/staff">Return to credentialing</Link></p>
  </div>;
}
