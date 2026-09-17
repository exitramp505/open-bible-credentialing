import { FormEvent, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { getLiveAuthSession } from "../lib/liveApplicant";
import { getStaffRegionSettings, saveStaffRegionSettings, type RegionSettings } from "../lib/backgroundChecks";

export default function RegionContactPage() {
  const [rows, setRows] = useState<RegionSettings[]>([]);
  const [regionId, setRegionId] = useState("");
  const [form, setForm] = useState<RegionSettings | null>(null);
  const [signedIn, setSignedIn] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const auth = await getLiveAuthSession();
        if (!current) return;
        if (!auth) { setSignedIn(false); return; }
        const next = await getStaffRegionSettings();
        if (!current) return;
        setRows(next);
        const first = next[0] || null;
        setForm(first);
        setRegionId(first?.regionId || "");
      } catch (err) {
        if (current) setError(err instanceof Error ? err.message : "Could not load region settings.");
      } finally { if (current) setLoading(false); }
    })();
    return () => { current = false; };
  }, []);

  function selectRegion(id: string) {
    setRegionId(id);
    setForm(rows.find((row) => row.regionId === id) || null);
    setError(""); setSaved(false);
  }

  function patch<K extends keyof RegionSettings>(key: K, value: RegionSettings[K]) {
    setForm((prev) => prev ? { ...prev, [key]: value } : prev);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    setSaving(true); setError(""); setSaved(false);
    try {
      await saveStaffRegionSettings(form);
      const next = await getStaffRegionSettings();
      setRows(next);
      setForm(next.find((row) => row.regionId === form.regionId) || form);
      setSaved(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save region settings."); }
    finally { setSaving(false); }
  }

  if (!signedIn) return <Navigate to="/login" replace />;
  if (loading) return <div className="wrap"><p className="muted">Loading region settings…</p></div>;
  if (!form) return <div className="wrap"><h1>Region settings</h1><div className="errors">{error || "Your account does not have access to regional settings."}</div></div>;

  return <div className="wrap wide">
    <p className="eyebrow">Region settings</p>
    <h1>Regional credentialing setup</h1>
    <p className="lede">These settings are stored in Supabase and apply to everyone working in this region. Background-check provider configuration is no longer stored in an individual browser.</p>

    {rows.length > 1 && <div className="card" style={{ marginBottom: 18 }}><label>Region<select value={regionId} onChange={(event) => selectRegion(event.target.value)}>{rows.map((row) => <option key={row.regionId} value={row.regionId}>{row.regionName}</option>)}</select></label></div>}

    <form onSubmit={onSubmit}>
      {error && <div className="errors" style={{ marginBottom: 14 }}>{error}</div>}
      {saved && <div className="ok" style={{ marginBottom: 14 }}>Region settings saved.</div>}

      <section className="card" style={{ marginBottom: 18 }}>
        <p className="eyebrow">Regional contact</p><h2>Credentialing office</h2>
        <label>Display name<input value={form.displayName} onChange={(event) => patch("displayName", event.target.value)} /></label>
        <label>Mailing address<textarea value={form.address} onChange={(event) => patch("address", event.target.value)} /></label>
        <div className="row"><div><label>Phone<input value={form.phone} onChange={(event) => patch("phone", event.target.value)} /></label></div><div><label>Email<input type="email" value={form.email} onChange={(event) => patch("email", event.target.value)} /></label></div></div>
        <label>Website<input value={form.website} onChange={(event) => patch("website", event.target.value)} /></label>
      </section>

      <section className="card" style={{ marginBottom: 18 }}>
        <p className="eyebrow">Background checks</p><h2>Provider setup</h2>
        <p className="muted">Each region may use its own provider. Staff use the provider portal to initiate a request, while the credentialing platform remains the system of record.</p>
        <label className="checkbox"><input type="checkbox" checked={form.backgroundEnabled} onChange={(event) => patch("backgroundEnabled", event.target.checked)} /> Enable background checks for this region</label>
        <label>Provider name<input value={form.backgroundProviderName} onChange={(event) => patch("backgroundProviderName", event.target.value)} placeholder="Provider company name" /></label>
        <label>Provider staff/admin URL<input value={form.backgroundProviderAdminUrl} onChange={(event) => patch("backgroundProviderAdminUrl", event.target.value)} placeholder="https://…" /></label>
        <label>Applicant-facing name<input value={form.backgroundApplicantFacingName} onChange={(event) => patch("backgroundApplicantFacingName", event.target.value)} /></label>
        <label>Applicant instructions<textarea value={form.backgroundApplicantInstructions} onChange={(event) => patch("backgroundApplicantInstructions", event.target.value)} placeholder="Example: Watch for an email from the provider and follow its secure instructions." /></label>
        <label>Support text<textarea value={form.backgroundSupportText} onChange={(event) => patch("backgroundSupportText", event.target.value)} placeholder="Optional contact/help text shown to applicants" /></label>
        <div className="row"><div><label>Request method<select value={form.backgroundRequestMethod} onChange={(event) => patch("backgroundRequestMethod", event.target.value as RegionSettings["backgroundRequestMethod"])}><option value="provider_portal">External provider portal</option><option value="email">Email request</option><option value="manual">Manual process</option><option value="api">API integration</option></select></label></div><div><label>Applicant invitation<select value={form.backgroundInvitationBehavior} onChange={(event) => patch("backgroundInvitationBehavior", event.target.value as RegionSettings["backgroundInvitationBehavior"])}><option value="provider_emails_applicant">Provider emails applicant</option><option value="staff_sends_instructions">Staff sends instructions</option><option value="no_applicant_action">No applicant action</option></select></label></div></div>
      </section>

      <div className="actions"><button className="btn btn-primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save region settings"}</button></div>
    </form>
  </div>;
}
