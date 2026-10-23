import ApplicantPageHeader from "../components/ApplicantPageHeader";
import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import AccountSettingsPanel from "./AccountSettingsPanel";
import { getLiveAuthSession } from "../lib/liveApplicant";

export default function AccountSettings() {
  const [signedIn,setSignedIn]=useState<boolean|null>(null);

  useEffect(()=>{let current=true;void getLiveAuthSession()
    .then((auth)=>{if(current)setSignedIn(Boolean(auth));})
    .catch(()=>{if(current)setSignedIn(false);});
    return()=>{current=false;};
  },[]);

  if(signedIn===null)return <div className="wrap page-shell page-form"><p className="muted">Loading settings…</p></div>;
  if(!signedIn)return <Navigate to="/login" replace/>;

  return <div className="wrap page-shell page-form account-settings-page">
    <ApplicantPageHeader title={<>My profile</>} eyebrow={<>Settings</>}>
      <p className="lede">Update your name, sign-in email, and password.</p>
    </ApplicantPageHeader>
    <AccountSettingsPanel/>
  </div>;
}
