import { FormEvent, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { changePassword } from "../lib/accounts";
import { getSession, isStaff, signIn } from "../lib/session";

export default function ChangePassword() {
  const session = getSession();
  const navigate = useNavigate();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");

  if (!session) return <Navigate to="/login" replace />;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      changePassword(session.email, current, next);
      signIn(session.email, next);
      navigate(isStaff(session) ? "/staff" : "/me");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change password.");
    }
  }

  return (
    <div className="wrap">
      <p className="eyebrow">Security</p>
      <h1>Set your password</h1>
      <form className="card" style={{ maxWidth: 480 }} onSubmit={onSubmit}>
        <p className="muted">Use the temporary password you were given, then choose a new one.</p>
        {error && <div className="errors">{error}</div>}
        <label>Current password</label>
        <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        <label>New password</label>
        <input type="password" value={next} onChange={(e) => setNext(e.target.value)} />
        <button className="btn btn-primary" type="submit">
          Save password
        </button>
      </form>
    </div>
  );
}
