import { FormEvent, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import {
  getAccountSettings,
  updateAccountEmail,
  updateAccountName,
  updateAccountPassword,
  type AccountSettingsContext
} from "../lib/accountSettings";
import { getLiveAuthSession } from "../lib/liveApplicant";

export default function AccountSettings() {
  const [signedIn,setSignedIn]=useState(true);
  const [loading,setLoading]=useState(true);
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

  useEffect(()=>{
    let current=true;
    void (async()=>{
      try {
        const auth=await getLiveAuthSession();
        if (!current) return;
        if (!auth) { setSignedIn(false); return; }
        const next=await getAccountSettings();
        if (!current) return;
        setContext(next);
        setName(next.name || "");
        setEmail(next.pendingEmail || next.email || "");
      } catch(err) {
        if (current) setError(err instanceof Error ? err.message : "Could not load account settings.");
      } finally {
        if (current) setLoading(false);
      }
    })();
    return ()=>{current=false;};
  },[]);

  async function saveName(event:FormEvent) {
    event.preventDefault();
    setBusy("name"); setError(""); setNotice("");
    try {
      await updateAccountName(name);
      await refresh();
      setNotice("Name updated.");
    } catch(err) {
      setError(err instanceof Error ? err.message : "Could not update your name.");
    } finally { setBusy(""); }
  }

  async function saveEmail(event:FormEvent) {
    event.preventDefault();
    setBusy("email"); setError(""); setNotice("");
    try {
      const next=email.trim().toLowerCase();
      if (!context) return;
      if (next===context.email.toLowerCase() && !context.pendingEmail) {
        setNotice("That is already your account email.");
        return;
      }
      await updateAccountEmail(next);
      await refresh();
      setNotice("Email change started. Check the confirmation message sent by Supabase. Your credentialing account will update after the new address is confirmed.");
    } catch(err) {
      setError(err instanceof Error ? err.message : "Could not update your email.");
    } finally { setBusy(""); }
  }

  async function savePassword(event:FormEvent) {
    event.preventDefault();
    setBusy("password"); setError(""); setNotice("");
    try {
      if (password!==confirm) throw new Error("The passwords do not match.");
      if (!context) return;
      await updateAccountPassword(password,context.isStaff);
      setPassword(""); setConfirm("");
      setNotice("Password updated.");
    } catch(err) {
      setError(err instanceof Error ? err.message : "Could not update your password.");
    } finally { setBusy(""); }
  }

  if (!signedIn) return <Navigate to="/login" replace />;
  if (loading) return <div className="wrap"><p className="muted">Loading account settings…</p></div>;

  return <div className="wrap account-settings-page">
    <p className="eyebrow">Your account</p>
    <h1>Account settings</h1>
    <p className="lede">Update the sign-in details for your credentialing account.</p>

    {error && <div className="errors" style={{marginBottom:16}}>{error}</div>}
    {notice && <div className="ok" style={{marginBottom:16}}>{notice}</div>}

    <div className="account-settings-grid">
      <form className="card" onSubmit={(event)=>void saveName(event)}>
        <p className="label">Name</p>
        <h2>Display name</h2>
        <label htmlFor="account-name">Name</label>
        <input id="account-name" value={name} onChange={(event)=>setName(event.target.value)} autoComplete="name" required />
        <p className="muted">This is the name used around your credentialing account. It does not replace a legal-name change process.</p>
        <button className="btn btn-primary" disabled={busy==="name"}>{busy==="name"?"Saving…":"Save name"}</button>
      </form>

      <form className="card" onSubmit={(event)=>void saveEmail(event)}>
        <p className="label">Email</p>
        <h2>Sign-in email</h2>
        <label htmlFor="account-email">Email address</label>
        <input id="account-email" type="email" value={email} onChange={(event)=>setEmail(event.target.value)} autoComplete="email" required />
        {context?.pendingEmail && <div className="committee-access-box" style={{marginTop:10}}>
          <strong>Confirmation pending</strong>
          <p>Confirm {context.pendingEmail} from the email Supabase sent before it becomes your sign-in address.</p>
        </div>}
        <p className="muted">Changing your email requires confirmation. Staff access and linked applicant contact information stay attached to your account after confirmation.</p>
        <button className="btn btn-primary" disabled={busy==="email"}>{busy==="email"?"Saving…":"Change email"}</button>
      </form>

      <form className="card" onSubmit={(event)=>void savePassword(event)}>
        <p className="label">Security</p>
        <h2>Change password</h2>
        <label htmlFor="account-password">New password</label>
        <input id="account-password" type="password" value={password} onChange={(event)=>setPassword(event.target.value)} autoComplete="new-password" required />
        <label htmlFor="account-password-confirm">Confirm new password</label>
        <input id="account-password-confirm" type="password" value={confirm} onChange={(event)=>setConfirm(event.target.value)} autoComplete="new-password" required />
        <p className="muted">Use at least 12 characters. A password-manager generated password is recommended.</p>
        <button className="btn btn-primary" disabled={busy==="password"}>{busy==="password"?"Saving…":"Change password"}</button>
      </form>
    </div>
  </div>;
}
