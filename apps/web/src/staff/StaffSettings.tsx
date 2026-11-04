import { useEffect, useMemo, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import AccountSettingsPanel from "../applicant/AccountSettingsPanel";
import { getLiveAuthSession } from "../lib/liveApplicant";
import { getLiveStaffContext, type LiveStaffContext } from "../lib/references";
import { RegionalInformationSettings, BackgroundCheckSettings } from "./RegionalSettingsPanels";
import RegionalInvitationEmailSettings from "./RegionalInvitationEmailSettings";
import UserAccessSettings from "./UserAccessSettings";
import PathwayBuilderSettings from "./PathwayBuilderSettings";
import OrganizationSettings from "./OrganizationSettings";

type Section = "profile" | "regional" | "emails" | "background" | "organization" | "pathway" | "users";

const SECTION_COPY: Record<Section,{label:string;description:string}> = {
  profile:{label:"My profile",description:"Name, email, and password"},
  regional:{label:"Regional information",description:"Credentialing office details"},
  emails:{label:"Welcome emails",description:"Regional invitation message"},
  background:{label:"Background checks",description:"Provider and applicant instructions"},
  organization:{label:"Organization",description:"District names and assignments"},
  pathway:{label:"Pathway Builder",description:"Versions, sections, and steps"},
  users:{label:"User access",description:"Roles, regions, and invitations"}
};

export default function StaffSettings() {
  const [params,setParams]=useSearchParams();
  const [staff,setStaff]=useState<LiveStaffContext|null|undefined>(undefined);
  const [signedIn,setSignedIn]=useState(true);
  const [error,setError]=useState("");

  const requested=(params.get("section")||"profile") as Section;
  const canManageUsers=Boolean(staff?.canManageAccounts);
  const roleKeys=new Set(staff?.roles.map((item)=>item.role) || []);
  const isMaster=roleKeys.has("national_administrator");
  const canManageRegionalSettings=roleKeys.has("national_administrator") || roleKeys.has("red") || roleKeys.has("credentialing_manager");
  const canManageEmailTemplates=canManageRegionalSettings || roleKeys.has("regional_administrator");
  const available=useMemo<Section[]>(()=>[
    "profile",
    ...(canManageRegionalSettings?["regional" as Section,"background" as Section]:[]),
    ...(canManageEmailTemplates?["emails" as Section]:[]),
    ...(isMaster?["pathway" as Section]:[]),
    ...(isMaster?["organization" as Section]:[]),
    ...(canManageUsers?["users" as Section]:[])
  ],[canManageRegionalSettings,canManageEmailTemplates,canManageUsers,isMaster]);
  const section=available.includes(requested)?requested:"profile";

  useEffect(()=>{let current=true;void (async()=>{
    try{
      const auth=await getLiveAuthSession();
      if(!current)return;
      if(!auth){setSignedIn(false);return;}
      const next=await getLiveStaffContext();
      if(!current)return;
      setStaff(next);
    }catch(err){if(current)setError(err instanceof Error?err.message:"Could not load settings.");}
  })();return()=>{current=false;};},[]);

  if(!signedIn)return <Navigate to="/login" replace/>;
  if(error)return <div className="wrap page-shell page-workspace"><h1>Settings unavailable</h1><p className="errors" role="alert">{error}</p><button className="btn btn-secondary" onClick={()=>window.location.reload()}>Try again</button></div>;
  if(staff===undefined)return <div className="wrap page-shell page-workspace"><p className="muted" role="status">Loading settings…</p></div>;
  if(!staff)return <Navigate to="/account/settings" replace/>;

  return <div className="wrap wide page-shell page-workspace staff-settings-page">
    <header className="settings-page-head page-header">
      <div><p className="eyebrow">Administration</p><h1>Settings</h1><p className="lede">One place for your profile, regional setup, background checks, and user access.</p></div>
    </header>
    {error&&<div className="errors">{error}</div>}

    <div className="settings-layout">
      <label className="staff-settings-mobile-nav">Settings section
        <select value={section} onChange={event=>setParams({section:event.target.value})}>
          {available.map(key=><option key={key} value={key}>{SECTION_COPY[key].label}</option>)}
        </select>
      </label>
      <nav className="settings-nav" aria-label="Settings sections">
        {available.map((key)=><button
          type="button"
          key={key}
          aria-current={section===key?"page":undefined}
          className={section===key?"on":""}
          onClick={()=>setParams({section:key})}
        >
          <strong>{SECTION_COPY[key].label}</strong>
          <small>{SECTION_COPY[key].description}</small>
        </button>)}
      </nav>

      <section className="settings-content" aria-label={SECTION_COPY[section].label}>
        {section==="profile"&&<AccountSettingsPanel/>}
        {section==="regional"&&<RegionalInformationSettings/>}
        {section==="background"&&<BackgroundCheckSettings/>}
        {section==="emails"&&canManageEmailTemplates&&<RegionalInvitationEmailSettings/>}
        {section==="organization"&&isMaster&&<OrganizationSettings/>}
        {section==="pathway"&&isMaster&&<PathwayBuilderSettings/>}
        {section==="users"&&canManageUsers&&<UserAccessSettings/>}
      </section>
    </div>
  </div>;
}
