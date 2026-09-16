import { FormEvent, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { REGION_NAMES, REGION_ORDER, districtsForRegion } from "@shared/regions.js";
import DistrictField from "./DistrictField";
import {
  ROLE_TITLES,
  canManageAccounts,
  createAccount,
  removeAccount,
  resetTempPassword,
  rolesCreatableBy,
  scopedAccounts,
  type StaffAccount
} from "../lib/accounts";
import { getSession, type StaffRole } from "../lib/session";
import { regionLabel } from "../lib/store";

export default function Accounts() {
  const session = getSession();
  const [rows, setRows] = useState(() => (session ? scopedAccounts(session) : []));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("district_director");
  const [regionCode, setRegionCode] = useState(session?.regionCode || "east");
  const [districtName, setDistrictName] = useState("");
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ email: string; tempPassword: string } | null>(null);

  const creatable = useMemo(() => (session ? rolesCreatableBy(session) : []), [session]);

  if (!session || !canManageAccounts(session)) return <Navigate to="/staff" replace />;

  function refresh() {
    setRows(scopedAccounts(session));
  }

  function onCreate(event: FormEvent) {
    event.preventDefault();
    setError("");
    setCreated(null);
    try {
      const result = createAccount(session, {
        name,
        email,
        role,
        regionCode: session.role === "national_administrator" ? regionCode : session.regionCode,
        districtName
      });
      setCreated({ email: result.account.email, tempPassword: result.tempPassword });
      setName("");
      setEmail("");
      setDistrictName("");
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account.");
    }
  }

  function onRemove(row: StaffAccount) {
    if (!confirm(`Remove ${row.name}? They will not be able to sign in.`)) return;
    try {
      removeAccount(session, row.id);
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove account.");
    }
  }

  function onReset(row: StaffAccount) {
    try {
      const temp = resetTempPassword(session, row.id);
      setCreated({ email: row.email, tempPassword: temp });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset password.");
    }
  }

  return (
    <div className="wrap staff-wrap">
      <p className="eyebrow">People</p>
      <h1>Staff accounts</h1>
      <p className="muted">
        Add a name and email. They get a temporary password and must change it on first sign-in.
        {session.role === "national_administrator"
          ? " You can create accounts in any region."
          : " You can only create and remove accounts in your region."}
      </p>

      <form className="card" onSubmit={onCreate}>
        <p className="label">New account</p>
        {error && <div className="errors">{error}</div>}
        {created && (
          <div className="ok">
            Account created for {created.email}. Temporary password: <strong>{created.tempPassword}</strong>
            <br />
            Copy it now. They will be asked to change it at first login.
          </div>
        )}
        <div className="row">
          <div>
            <label>Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label>Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        </div>
        <div className="row">
          <div>
            <label>Role</label>
            <select value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
              {creatable.map((item) => (
                <option key={item} value={item}>
                  {ROLE_TITLES[item]}
                </option>
              ))}
            </select>
          </div>
          {session.role === "national_administrator" && role !== "national_administrator" && (
            <div>
              <label>Region</label>
              <select value={regionCode} onChange={(e) => setRegionCode(e.target.value)}>
                {REGION_ORDER.map((code) => (
                  <option key={code} value={code}>
                    {REGION_NAMES[code as keyof typeof REGION_NAMES]}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        {role === "district_director" && (
          <>
            <label>District</label>
            <DistrictField
              id="account-district"
              regionCode={session.role === "national_administrator" ? regionCode : session.regionCode}
              value={districtName}
              onChange={setDistrictName}
              showHint={false}
            />
            {districtsForRegion(session.role === "national_administrator" ? regionCode : session.regionCode).length >
              0 && <p className="muted">Use the official list for this region.</p>}
          </>
        )}
        <div className="actions">
          <button className="btn btn-primary" type="submit">
            Create account
          </button>
        </div>
      </form>

      <table className="table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Role</th>
            <th>Scope</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{row.name}</td>
              <td>{row.email}</td>
              <td>{ROLE_TITLES[row.role]}</td>
              <td>
                {row.role === "national_administrator"
                  ? "All regions"
                  : `${regionLabel(row.regionCode)}${row.districtName ? ` · ${row.districtName}` : ""}`}
                {row.mustChangePassword ? " · temp password" : ""}
              </td>
              <td>
                {row.email !== session.email && (
                  <>
                    <button type="button" className="link" onClick={() => onReset(row)}>
                      Reset password
                    </button>
                    {" · "}
                    <button type="button" className="link" onClick={() => onRemove(row)}>
                      Remove
                    </button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
