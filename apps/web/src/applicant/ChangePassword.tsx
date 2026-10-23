import ApplicantPageHeader from "../components/ApplicantPageHeader";
import { FormEvent, useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { changePassword } from "../lib/accounts";
import { completeLiveStaffPasswordSetup } from "../lib/liveStaffAccounts";
import { getLiveStaffContext } from "../lib/references";
import { getSession, isStaff, signIn } from "../lib/session";
import { requireSupabase } from "../lib/supabase";

export default function ChangePassword() {
  const localSession = import.meta.env.DEV ? getSession() : null;
  const navigate = useNavigate();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [liveReady, setLiveReady] = useState(import.meta.env.DEV);
  const [liveSignedIn, setLiveSignedIn] = useState(false);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    const client = requireSupabase();
    void client.auth.getSession().then(({ data, error: sessionError }) => {
      if (sessionError) setError(sessionError.message);
      setLiveSignedIn(Boolean(data.session));
      setLiveReady(true);
    });
  }, []);

  if (import.meta.env.DEV && !localSession) return <Navigate to="/login" replace />;
  if (!import.meta.env.DEV && liveReady && !liveSignedIn) return <Navigate to="/login" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");

    if (import.meta.env.DEV && localSession) {
      try {
        changePassword(localSession.email, current, next);
        signIn(localSession.email, next);
        navigate(isStaff(localSession) ? "/staff" : "/me");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not change password.");
      }
      return;
    }

    if (next.length < 12) {
      setError("Choose a password with at least 12 characters.");
      return;
    }
    if (next !== confirm) {
      setError("The passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const client = requireSupabase();
      const { error: passwordError } = await client.auth.updateUser({ password: next });
      if (passwordError) throw passwordError;

      const staff = await getLiveStaffContext();
      if (staff) {
        await completeLiveStaffPasswordSetup();
        window.location.replace("/staff");
      } else {
        navigate("/me", { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not set your password.");
    } finally {
      setBusy(false);
    }
  }

  if (!liveReady) {
    return <div className="wrap page-shell page-auth"><p className="muted">Loading account security…</p></div>;
  }

  return (
    <div className="wrap page-shell page-auth">
      <ApplicantPageHeader back={false} title={import.meta.env.DEV ? "Set your password" : "Create your password"} eyebrow={<>Security</>}>
      </ApplicantPageHeader>
      <form className="card auth-card" onSubmit={(event) => void onSubmit(event)}>
        <p className="muted">
          {import.meta.env.DEV
            ? "Use the temporary password you were given, then choose a new one."
            : "Your secure email link verified your identity. Create the password you will use for future sign-ins. You can still use an email sign-in link as a backup."}
        </p>
        {error && <div className="errors">{error}</div>}

        {import.meta.env.DEV && (
          <>
            <label htmlFor="changepassword-field-1">Current password</label>
            <input id="changepassword-field-1" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
          </>
        )}

        <label htmlFor="changepassword-field-2">New password</label>
        <input id="changepassword-field-2"
          type="password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoComplete="new-password"
          required
        />

        {!import.meta.env.DEV && (
          <>
            <label htmlFor="changepassword-field-3">Confirm new password</label>
            <input id="changepassword-field-3"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              required
            />
            <p className="muted">Use at least 12 characters. A password manager-generated password is recommended.</p>
          </>
        )}

        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save password"}
        </button>
      </form>
    </div>
  );
}
