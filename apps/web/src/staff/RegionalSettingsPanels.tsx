import PhoneInput from "../components/PhoneInput";
import { FormEvent, useEffect, useState } from "react";
import {
  getStaffRegionSettings,
  saveStaffRegionSettings,
  type RegionSettings
} from "../lib/backgroundChecks";

function RegionSelector({
  rows,
  regionId,
  onChange
}:{
  rows:RegionSettings[];
  regionId:string;
  onChange:(id:string)=>void;
}) {
  if(rows.length<=1)return null;
  return <div className="settings-region-selector">
    {rows.map((row)=><button
      type="button"
      key={row.regionId}
      className={regionId===row.regionId?"on":""}
      onClick={()=>onChange(row.regionId)}
    >{row.regionName.replace(/^Open Bible /,"")}</button>)}
  </div>;
}

function useRegionSettings() {
  const [rows,setRows]=useState<RegionSettings[]>([]);
  const [regionId,setRegionId]=useState("");
  const [form,setForm]=useState<RegionSettings|null>(null);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  useEffect(()=>{let current=true;void getStaffRegionSettings()
    .then((next)=>{if(!current)return;setRows(next);const first=next[0]||null;setForm(first);setRegionId(first?.regionId||"");})
    .catch((err)=>{if(current)setError(err instanceof Error?err.message:"Could not load regional settings.");})
    .finally(()=>{if(current)setLoading(false);});return()=>{current=false;};},[]);

  function select(id:string){setRegionId(id);setForm(rows.find((row)=>row.regionId===id)||null);setError("");setNotice("");}
  function patch<K extends keyof RegionSettings>(key:K,value:RegionSettings[K]){setForm((prev)=>prev?{...prev,[key]:value}:prev);}

  async function save(event:FormEvent){
    event.preventDefault();if(!form)return;
    setSaving(true);setError("");setNotice("");
    try{
      await saveStaffRegionSettings(form);
      const next=await getStaffRegionSettings();
      setRows(next);setForm(next.find((row)=>row.regionId===form.regionId)||form);setNotice("Settings saved.");
    }catch(err){setError(err instanceof Error?err.message:"Could not save settings.");}
    finally{setSaving(false);}
  }

  return {rows,regionId,form,loading,saving,error,notice,select,patch,save};
}

export function RegionalInformationSettings() {
  const state=useRegionSettings();
  if(state.loading)return <p className="muted">Loading regional information…</p>;
  if(!state.form)return <div className="errors">{state.error||"No regional settings are available for your role."}</div>;

  return <div className="settings-panel-stack">
    <div className="settings-section-heading"><div><p className="label">Regional setup</p><h2>Regional information</h2><p className="muted">Contact information used throughout credentialing for each region you manage.</p></div></div>
    <RegionSelector rows={state.rows} regionId={state.regionId} onChange={state.select}/>
    <form className="settings-section-card" onSubmit={(event)=>void state.save(event)}>
      {state.error&&<div className="errors">{state.error}</div>}
      {state.notice&&<div className="ok">{state.notice}</div>}
      <div className="settings-section-heading"><div><p className="label">{state.form.regionName}</p><h3>Credentialing office</h3></div></div>
      <label>Display name<input value={state.form.displayName} onChange={(event)=>state.patch("displayName",event.target.value)}/></label>
      <label>Mailing address<textarea value={state.form.address} onChange={(event)=>state.patch("address",event.target.value)}/></label>
      <div className="row">
        <label>Phone<PhoneInput value={state.form.phone} onChange={(value)=>state.patch("phone",value)}/></label>
        <label>Email<input type="email" value={state.form.email} onChange={(event)=>state.patch("email",event.target.value)}/></label>
      </div>
      <label>Website<input value={state.form.website} onChange={(event)=>state.patch("website",event.target.value)}/></label>
      <button className="btn btn-primary" disabled={state.saving}>{state.saving?"Saving…":"Save regional information"}</button>
    </form>
  </div>;
}

export function BackgroundCheckSettings() {
  const state=useRegionSettings();
  if(state.loading)return <p className="muted">Loading background-check settings…</p>;
  if(!state.form)return <div className="errors">{state.error||"No background-check settings are available for your role."}</div>;

  return <div className="settings-panel-stack">
    <div className="settings-section-heading"><div><p className="label">Credentialing operations</p><h2>Background checks</h2><p className="muted">Each region can use its own provider and applicant instructions.</p></div></div>
    <RegionSelector rows={state.rows} regionId={state.regionId} onChange={state.select}/>
    <form className="settings-section-card" onSubmit={(event)=>void state.save(event)}>
      {state.error&&<div className="errors">{state.error}</div>}
      {state.notice&&<div className="ok">{state.notice}</div>}
      <div className="settings-section-heading"><div><p className="label">{state.form.regionName}</p><h3>Provider configuration</h3></div></div>
      <label className="checkbox"><input type="checkbox" checked={state.form.backgroundEnabled} onChange={(event)=>state.patch("backgroundEnabled",event.target.checked)}/> Enable background checks for this region</label>
      <label>Provider name<input value={state.form.backgroundProviderName} onChange={(event)=>state.patch("backgroundProviderName",event.target.value)} placeholder="Provider company name"/></label>
      <label>Provider staff/admin URL<input value={state.form.backgroundProviderAdminUrl} onChange={(event)=>state.patch("backgroundProviderAdminUrl",event.target.value)} placeholder="https://…"/></label>
      <label>Applicant-facing name<input value={state.form.backgroundApplicantFacingName} onChange={(event)=>state.patch("backgroundApplicantFacingName",event.target.value)}/></label>
      <label>Applicant instructions<textarea value={state.form.backgroundApplicantInstructions} onChange={(event)=>state.patch("backgroundApplicantInstructions",event.target.value)} placeholder="What should the applicant expect or do?"/></label>
      <label>Support text<textarea value={state.form.backgroundSupportText} onChange={(event)=>state.patch("backgroundSupportText",event.target.value)} placeholder="Contact/help text shown to applicants"/></label>
      <div className="row">
        <label>Request method<select value={state.form.backgroundRequestMethod} onChange={(event)=>state.patch("backgroundRequestMethod",event.target.value as RegionSettings["backgroundRequestMethod"])}>
          <option value="provider_portal">External provider portal</option><option value="email">Email request</option><option value="manual">Manual process</option><option value="api">API integration</option>
        </select></label>
        <label>Applicant invitation<select value={state.form.backgroundInvitationBehavior} onChange={(event)=>state.patch("backgroundInvitationBehavior",event.target.value as RegionSettings["backgroundInvitationBehavior"])}>
          <option value="provider_emails_applicant">Provider emails applicant</option><option value="staff_sends_instructions">Staff sends instructions</option><option value="no_applicant_action">No applicant action</option>
        </select></label>
      </div>
      <button className="btn btn-primary" disabled={state.saving}>{state.saving?"Saving…":"Save background-check settings"}</button>
    </form>
  </div>;
}
