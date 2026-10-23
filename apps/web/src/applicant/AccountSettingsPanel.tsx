import ApplicantFeedback from "../components/ApplicantFeedback";
import { FormEvent, useEffect, useState } from "react";
import {
  getAccountSettings,
  updateAccountEmail,
  updateAccountName,
  updateAccountPassword,
  type AccountSettingsContext
} from "../lib/accountSettings";

export default function AccountSettingsPanel() {
  const [context,setContext]=useState<AccountSettingsContext | null>(null);
  const [name,setName]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [confirm,setConfirm]=useState("");
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  async function refresh() {
    const next=await getAccountSettings();
    setContext(next);
    setName(next.name || "");
    setEmail(next.pendingEmail || next.email || "");
    return next;
  }

  useEffect(()=>{ void refresh().catch((err)=>setError(err instanceof Error?err.message:"Could not load account settings.")); },[]);

  async function saveName(event:FormEvent) {
    event.preventDefault(); setBusy("name"); setError(""); setNotice("");
    try { await updateAccountName(name); await refresh(); setNotice("Name updated."); }
    catch(err){ setError(err instanceof Error?err.message:"Could not update your name."); }
    finally { setBusy(""); }
  }

  async function saveEmail(event:FormEvent) {
    event.preventDefault(); setBusy("email"); setError(""); setNotice("");
    try {
      if(!context)return;
      const next=email.trim().toLowerCase();
      if(next===context.email.toLowerCase()&&!context.pendingEmail){ setNotice("That is already your account email."); return; }
      await updateAccountEmail(next); await refresh();
      setNotice("Email change started. Confirm the message sent to the new address before it becomes your sign-in email.");
    } catch(err){ setError(err instanceof Error?err.message:"Could not update your email."); }
    finally { setBusy(""); }
  }

  async function savePassword(event:FormEvent) {
    event.preventDefault(); setBusy("password"); setError(""); setNotice("");
    try {
      if(password!==confirm) throw new Error("The passwords do not match.");
      if(!context)return;
      await updateAccountPassword(password,context.isStaff);
      setPassword(""); setConfirm(""); setNotice("Password updated.");
    } catch(err){ setError(err instanceof Error?err.message:"Could not update your password."); }
    finally { setBusy(""); }
  }

  return <div className="settings-panel-stack">
    {error&&<ApplicantFeedback error>{error}</ApplicantFeedback>}
    {notice&&<ApplicantFeedback>{notice}</ApplicantFeedback>}

    <section className="settings-section-card">
      <div className="settings-section-heading">
        <div><p className="label">Profile</p><h2>Personal account</h2><p className="muted">Your name and sign-in information.</p></div>
      </div>
      <form onSubmit={(event)=>void saveName(event)} className="settings-inline-form">
        <label>Name<input value={name} onChange={(event)=>setName(event.target.value)} autoComplete="name" required /></label>
        <button className="btn btn-secondary" disabled={busy==="name"}>{busy==="name"?"Saving…":"Save name"}</button>
      </form>
    </section>

    <section className="settings-section-card">
      <div className="settings-section-heading"><div><p className="label">Email</p><h2>Sign-in email</h2></div></div>
      <form onSubmit={(event)=>void saveEmail(event)} className="settings-inline-form">
        <label>Email address<input type="email" value={email} onChange={(event)=>setEmail(event.target.value)} autoComplete="email" required /></label>
        {context?.pendingEmail&&<p className="muted">Confirmation pending for {context.pendingEmail}.</p>}
        <button className="btn btn-secondary" disabled={busy==="email"}>{busy==="email"?"Saving…":"Change email"}</button>
      </form>
    </section>

    <section className="settings-section-card">
      <div className="settings-section-heading"><div><p className="label">Security</p><h2>Password</h2></div></div>
      <form onSubmit={(event)=>void savePassword(event)} className="settings-password-form">
        <div className="row">
          <label>New password<input type="password" value={password} onChange={(event)=>setPassword(event.target.value)} autoComplete="new-password" required /></label>
          <label>Confirm password<input type="password" value={confirm} onChange={(event)=>setConfirm(event.target.value)} autoComplete="new-password" required /></label>
        </div>
        <p className="muted">Use at least 12 characters.</p>
        <button className="btn btn-secondary" disabled={busy==="password"}>{busy==="password"?"Saving…":"Change password"}</button>
      </form>
    </section>
  </div>;
}
