import ApplicantPageHeader from "../components/ApplicantPageHeader";
import { FormEvent, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getLiveApplicantContext } from "../lib/liveApplicant";
import { getLiveStaffContext } from "../lib/references";
import { isSupabaseConfigured, requireSupabase } from "../lib/supabase";
import { DEMO_STAFF, signIn } from "../lib/session";

const showDemoAccounts = import.meta.env.DEV;

export default function Login() {
  const navigate = useNavigate();
  const emailInput = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState(showDemoAccounts ? "master@openbible.local" : "");
  const [password, setPassword] = useState(showDemoAccounts ? "openbible" : "");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);

    try {
      if (showDemoAccounts) {
        try {
          const user = signIn(email, password);
          if (user.mustChangePassword) {
            navigate("/account/password");
            return;
          }
          navigate(user.role === "applicant" ? "/me" : "/staff");
          return;
        } catch (localError) {
          if (!isSupabaseConfigured()) throw localError;
        }
      }

      const client = requireSupabase();
      const { error: authError } = await client.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password
      });
      if (authError) throw authError;

      const staff = await getLiveStaffContext();
      if (staff) {
        navigate(staff.mustSetPassword ? "/account/password" : "/staff");
        return;
      }

      const applicant = await getLiveApplicantContext();
      if (applicant) {
        navigate("/me");
        return;
      }

      await client.auth.signOut();
      throw new Error("This account is not attached to an active credentialing applicant or staff role.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function sendStaffSignInLink() {
    setError("");
    setNotice("");
    const input = emailInput.current;
    const normalized = email.trim().toLowerCase();
    if (!normalized || !input?.validity.valid) {
      setError("Enter a valid staff email address in the Email field to request a sign-in link.");
      input?.focus();
      return;
    }
    setBusy(true);
    try {
      const client = requireSupabase();
      const emailRedirectTo = new URL("/staff", window.location.origin).toString();
      const { error: otpError } = await client.auth.signInWithOtp({
        email: normalized,
        options: {
          shouldCreateUser: false,
          emailRedirectTo
        }
      });
      if (otpError) throw otpError;
      setNotice("If this email has credentialing staff access, a secure sign-in link has been sent. Check your inbox and spam folder.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the staff sign-in link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap page-shell page-auth">
      <ApplicantPageHeader back={false} title={<>Sign in</>} eyebrow={<>Credentialing account</>}>
      </ApplicantPageHeader>
      <form className="card auth-card" onSubmit={(event) => void onSubmit(event)} aria-busy={busy}>
        <p className="muted">
          Welcome back. Sign in to continue your credentialing pathway.
        </p>

        {showDemoAccounts && (
          <>
            <p className="muted">Development staff accounts use password <strong>openbible</strong>.</p>
            <table className="table">
              <thead><tr><th>Account</th><th>Email</th><th>Sees</th></tr></thead>
              <tbody>{DEMO_STAFF.map((row) => (
                <tr key={row.email}>
                  <td>{row.name}</td>
                  <td><button type="button" className="link" onClick={() => { setEmail(row.email); setPassword("openbible"); }}>{row.email}</button></td>
                  <td className="muted">{row.description}</td>
                </tr>
              ))}</tbody>
            </table>
          </>
        )}

        {notice && <div className="ok" role="status">{notice}</div>}
        {error && <div className="errors" role="alert">{error}</div>}
        <label htmlFor="sign-in-email">Email</label>
        <input ref={emailInput} id="sign-in-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        <label htmlFor="sign-in-password">Password</label>
        <input id="sign-in-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        <div className="actions">
          <button className="btn btn-primary" type="submit" disabled={busy || !password}>{busy ? "Working…" : "Sign in"}</button>
          {!showDemoAccounts && <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void sendStaffSignInLink()}>Staff: email me a sign-in link</button>}
        </div>
        {!showDemoAccounts && <p className="muted">Staff setting up an account or signing in without a password can request a link using their staff email.</p>}
        <details className="applicant-help"><summary>Need help getting started?</summary>
          <Link className="btn btn-secondary" to="/start">I need to begin as an applicant</Link>
        </details>
      </form>
    </div>
  );
}
