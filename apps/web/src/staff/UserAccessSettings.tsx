import { FormEvent, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  LIVE_STAFF_ROLE_LABELS,
  getLiveStaffAccountAdminContext,
  inviteLiveStaffAccount,
  type LiveStaffAccount,
  type LiveStaffRole,
  type StaffAdminRegion,
  type StaffAccountAdminContext
} from "../lib/liveStaffAccounts";

type Scope = { key: string; title: string; subtitle: string; region: StaffAdminRegion | null };

function statusLabel(row: LiveStaffAccount) {
  if (row.mustSetPassword) return row.emailConfirmed ? "Password setup required" : "Invitation pending";
  return row.status === "active" ? "Active" : row.status.replaceAll("_"," ");
}

function AccessSection({
  scope,
  context,
  onRefresh,
  openByDefault
}:{
  scope:Scope;
  context:StaffAccountAdminContext;
  onRefresh:()=>Promise<void>;
  openByDefault:boolean;
}) {
  const isNational = scope.region === null;
  const rows = context.accounts.filter((row) =>
    isNational
      ? row.roleKey === "national_administrator" || row.regionId === null
      : row.regionId === scope.region?.regionId && row.roleKey !== "national_administrator"
  );
  const roleOptions = isNational
    ? context.rolesCreatable.filter((role)=>role==="national_administrator" || role==="national_credentialing_committee_admin")
    : context.rolesCreatable.filter((role)=>role!=="national_administrator" && role!=="national_credentialing_committee_admin");

  const [name,setName]=useState("");
  const [email,setEmail]=useState("");
  const [roleKey,setRoleKey]=useState<LiveStaffRole>(roleOptions[0] || "credentialing_manager");
  const [districtId,setDistrictId]=useState("");
  const [adding,setAdding]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  useEffect(()=>{
    if(!roleOptions.includes(roleKey)) setRoleKey(roleOptions[0] || "credentialing_manager");
    if(roleKey!=="district_director") setDistrictId("");
  },[scope.key,context.rolesCreatable.join("|")]);

  const needsDistrict = roleKey === "district_director";

  async function submit(event:FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      if (!roleOptions.length) throw new Error("Your role cannot add users in this section.");
      if (needsDistrict && !districtId) throw new Error("Choose a district.");
      const result=await inviteLiveStaffAccount({
        name,
        email,
        roleKey,
        regionId:isNational?null:scope.region!.regionId,
        districtId:needsDistrict?districtId:null
      });
      setName(""); setEmail(""); setDistrictId("");
      setNotice(result.delivery==="invite" ? "Invitation sent." : "Secure sign-in link sent.");
      await onRefresh();
    } catch(err) {
      setError(err instanceof Error?err.message:"Could not add this user.");
    } finally { setBusy(false); }
  }

  return <details className="settings-access-group" open={openByDefault}>
    <summary>
      <span>
        <strong>{scope.title}</strong>
        <small>{scope.subtitle}</small>
      </span>
      <span className="settings-count">{rows.length}</span>
    </summary>
    <div className="settings-access-body">
      {rows.length===0 ? <p className="muted">No users in this section yet.</p> :
        <div className="settings-user-list">
          {rows.map((row,index)=><div className="settings-user-row" key={row.email+"-"+row.roleKey+"-"+index}>
            <div><strong>{row.name}</strong><small>{row.email}</small></div>
            <div><span>{LIVE_STAFF_ROLE_LABELS[row.roleKey] || row.roleKey}</span>{row.districtName&&<small>{row.districtName}</small>}</div>
            <span className="settings-user-status">{statusLabel(row)}</span>
          </div>)}
        </div>}

      {roleOptions.length>0 && <>
        <button className="link settings-add-user-toggle" type="button" onClick={()=>setAdding((value)=>!value)}>
          {adding ? "Cancel adding user" : isNational ? "Add National user" : "Add user to "+scope.title}
        </button>
        {adding&&<form className="settings-add-user-form" onSubmit={(event)=>void submit(event)}>
          {error&&<div className="errors">{error}</div>}
          {notice&&<div className="ok">{notice}</div>}
          <div className="row">
            <label>Name<input value={name} onChange={(event)=>setName(event.target.value)} required /></label>
            <label>Email<input type="email" value={email} onChange={(event)=>setEmail(event.target.value)} required /></label>
          </div>
          {!isNational&&<div className="row">
            <label>Role<select value={roleKey} onChange={(event)=>{setRoleKey(event.target.value as LiveStaffRole);setDistrictId("");}}>
              {roleOptions.map((role)=><option value={role} key={role}>{LIVE_STAFF_ROLE_LABELS[role]}</option>)}
            </select></label>
            {needsDistrict&&<label>District<select value={districtId} onChange={(event)=>setDistrictId(event.target.value)} required>
              <option value="">Choose district</option>
              {(scope.region?.districts||[]).map((district)=><option key={district.districtId} value={district.districtId}>{district.name}</option>)}
            </select></label>}
          </div>}
          {isNational&&<p className="muted">Master Administrators manage the system. National Credentialing Committee Admins receive credential files only after Regional Board action and do not receive regional configuration or user-administration privileges.</p>}
          <button className="btn btn-primary" disabled={busy}>{busy?"Sending invitation…":"Add user & send invitation"}</button>
        </form>}
      </>}
    </div>
  </details>;
}

export default function UserAccessSettings() {
  const [params]=useSearchParams();
  const focusRegion=params.get("region");
  const [context,setContext]=useState<StaffAccountAdminContext|null|undefined>(undefined);
  const [error,setError]=useState("");

  async function refresh(){
    const next=await getLiveStaffAccountAdminContext();
    setContext(next);
  }

  useEffect(()=>{void refresh().catch((err)=>{setError(err instanceof Error?err.message:"Could not load user access.");setContext(null);});},[]);

  const scopes=useMemo<Scope[]>(()=>{
    if(!context)return [];
    const regions=[...context.managedRegions].sort((a,b)=>a.name.localeCompare(b.name));
    return [
      ...(context.isMaster?[{key:"national",title:"National",subtitle:"Master administration · all regions",region:null as StaffAdminRegion|null}]:[]),
      ...regions.map((region)=>({key:region.code,title:region.name.replace(/^Open Bible /,""),subtitle:region.name,region}))
    ];
  },[context]);

  if(context===undefined)return <p className="muted">Loading user access…</p>;
  if(!context)return <div className="errors">{error||"Your account does not manage staff access."}</div>;

  return <div className="settings-panel-stack">
    <div className="settings-section-heading">
      <div><p className="label">People & permissions</p><h2>User access</h2><p className="muted">{context.isMaster?"Manage National and the five Open Bible regions separately.":"Manage users only inside your assigned region."}</p></div>
    </div>
    {error&&<div className="errors">{error}</div>}
    <div className="settings-access-groups">
      {scopes.map((scope)=><AccessSection key={scope.key} scope={scope} context={context} onRefresh={refresh} openByDefault={scope.key==="national" || scope.key===focusRegion}/>)}
    </div>
  </div>;
}
