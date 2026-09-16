import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DEMO_STAFF, signIn } from "../lib/session";

const shown = DEMO_STAFF;

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("master@openbible.local");
  const [password, setPassword] = useState("openbible");
  const [error, setError] = useState("");

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      const user = signIn(email, password);
      if (user.mustChangePassword) {
        navigate("/account/password");
        return;
      }
      navigate(user.role === "applicant" ? "/me" : "/staff");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    }
  }

  return (
    <div className="wrap">
      <p className="eyebrow">Local accounts</p>
      <h1>Sign in</h1>
      <form className="card" style={{ maxWidth: 720 }} onSubmit={onSubmit}>
        <p className="muted">
          Staff seed accounts use password <strong>openbible</strong>. Applicants create a password
          from the invite email after the RED approves Getting Acquainted.
        </p>
        <table className="table">
          <thead>
            <tr>
              <th>Account</th>
              <th>Email</th>
              <th>Sees</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.email}>
                <td>{row.name}</td>
                <td>
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      setEmail(row.email);
                      setPassword("openbible");
                    }}
                  >
                    {row.email}
                  </button>
                </td>
                <td className="muted">{row.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {error && <div className="errors">{error}</div>}
        <label>Email</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
        <label>Password</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
        <div className="actions">
          <button className="btn btn-primary" type="submit">
            Sign in
          </button>
          <Link className="btn btn-secondary" to="/start">
            I need to begin as an applicant
          </Link>
        </div>
      </form>
    </div>
  );
}
