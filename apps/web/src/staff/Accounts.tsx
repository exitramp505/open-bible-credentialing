import { FormEvent, useEffect, useMemo, useState } from "react";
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
import {
  LIVE_STAFF_ROLE_LABELS,
  getLiveStaffAccountAdminContext,
  inviteLiveStaffAccount,
  type LiveStaffRole,
  type StaffAccountAdminContext
} from "../lib/liveStaffAccounts";

function PrototypeAccounts() {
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
      <p className="eyebrow">People · development</p>
      <h1>Staff accounts</h1>
      <p className="muted">
        Dummy accounts are retained in development mode for role and region testing.
      </p>

      <form className="card" onSubmit={onCreate}>
        <p className="label">New dummy account</p>
        {error && <div className="errors">{error}</div>}
        {created && (
          <div className="ok">
            Account created for {created.email}. Temporary password: <strong>{created.tempPassword}</strong>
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
              {creatable.map((item) => <option key={item} value={item}>{ROLE_TITLES[item]}</option>)}
            </select>
          </div>
          {session.role === "national_administrator" && role !== "national_administrator" && (
            <div>
              <label>Region</label>
              <select value={regionCode} onChange={(e) => setRegionCode(e.target.value)}>
                {REGION_ORDER.map((code) => (
                  <option key={code} value={code}>{REGION_NAMES[code as keyof typeof REGION_NAMES]}</option>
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
            {districtsForRegion(session.role === "national_administrator" ? regionCode : session.regionCode).length > 0 && (
              <p className="muted">Use the official list for this region.</p>
            )}
          </>
        )}
        <div className="actions"><button className="btn btn-primary" type="submit">Create account</button></div>
      </form>

      <table className="table">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Scope</th><th></th></tr></thead>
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
                    <button type="button" className="link" onClick={() => onReset(row)}>Reset password</button>
                    {" · "}
                    <button type="button" className="link" onClick={() => onRemove(row)}>Remove</button>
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

function LiveAccounts() {
  const [context, setContext] = useState<StaffAccountAdminContext | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roleKey, setRoleKey] = useState<LiveStaffRole>("credentialing_manager");
  const [regionId, setRegionId] = useState("");
  const [districtId, setDistrictId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const next = await getLiveStaffAccountAdminContext();
    setContext(next);
    if (next) {
      if (!next.rolesCreatable.includes(roleKey)) setRoleKey(next.rolesCreatable[0] || "credentialing_manager");
      if (!regionId || !next.managedRegions.some((r) => r.regionId === regionId)) {
        setRegionId(next.managedRegions[0]?.regionId || "");
      }
    }
  }

  useEffect(() => {
    void refresh().catch((err) => {
      setError(err instanceof Error ? err.message : "Could not load staff administration.");
      setContext(null);
    });
  }, []);

  const selectedRegion = context?.managedRegions.find((row) => row.regionId === regionId) || null;
  const needsRegion = roleKey !== "national_administrator";
  const needsDistrict = roleKey === "district_director";

  async function onInvite(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!context) return;
    if (needsRegion && !regionId) {
      setError("Choose a region.");
      return;
    }
    if (needsDistrict && !districtId) {
      setError("Choose a district.");
      return;
    }

    setBusy(true);
    try {
      const result = await inviteLiveStaffAccount({
        name,
        email,
        roleKey,
        regionId: needsRegion ? regionId : null,
        districtId: needsDistrict ? districtId : null
      });
      setNotice(
        result.delivery === "invite"
          ? `Invitation sent to ${result.email}. They will set a password after opening the invite.`
          : `A fresh secure sign-in link was sent to ${result.email}. They will set a password after opening it.`
      );
      setName("");
      setEmail("");
      setDistrictId("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add staff access.");
    } finally {
      setBusy(false);
    }
  }

  if (context === undefined) return <div className="wrap staff-wrap"><p>Loading staff accounts…</p></div>;
  if (!context) return <Navigate to="/staff" replace />;

  return (
    <div className="wrap staff-wrap">
      <p className="eyebrow">People</p>
      <h1>Staff access</h1>
      <p className="muted">
        {context.isMaster
          ? "Master administration can add staff in any Open Bible region."
          : "You can add staff only inside the region or regions assigned to you."}
        {" "}New staff receive a secure Supabase invitation and must create a password after first sign-in.
      </p>

      <form className="card" onSubmit={(event) => void onInvite(event)}>
        <p className="label">Add staff member</p>
        {error && <div className="errors">{error}</div>}
        {notice && <div className="ok">{notice}</div>}

        <div className="row">
          <div>
            <label>Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div>
            <label>Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
        </div>

        <div className="row">
          <div>
            <label>Role</label>
            <select value={roleKey} onChange={(e) => {
              const next = e.target.value as LiveStaffRole;
              setRoleKey(next);
              if (next !== "district_director") setDistrictId("");
            }}>
              {context.rolesCreatable.map((item) => (
                <option key={item} value={item}>{LIVE_STAFF_ROLE_LABELS[item]}</option>
              ))}
            </select>
          </div>

          {needsRegion && (
            <div>
              <label>Region</label>
              {context.managedRegions.length === 1 ? (
                <input value={context.managedRegions[0].name} disabled />
              ) : (
                <select value={regionId} onChange={(e) => { setRegionId(e.target.value); setDistrictId(""); }}>
                  {context.managedRegions.map((region) => (
                    <option key={region.regionId} value={region.regionId}>{region.name}</option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        {needsDistrict && (
          <div>
            <label>District</label>
            <select value={districtId} onChange={(e) => setDistrictId(e.target.value)} required>
              <option value="">Choose district</option>
              {(selectedRegion?.districts || []).map((district) => (
                <option key={district.districtId} value={district.districtId}>{district.name}</option>
              ))}
            </select>
          </div>
        )}

        <div className="actions">
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? "Sending invitation…" : "Add person & send invitation"}
          </button>
        </div>
      </form>

      <div className="card">
        <p className="label">People you can manage</p>
        <table className="table">
          <thead>
            <tr><th>Name</th><th>Email</th><th>Role</th><th>Scope</th><th>Status</th></tr>
          </thead>
          <tbody>
            {context.accounts.map((row, index) => (
              <tr key={`${row.email}-${row.roleKey}-${row.regionId || "all"}-${index}`}>
                <td>{row.name}</td>
                <td>{row.email}</td>
                <td>{LIVE_STAFF_ROLE_LABELS[row.roleKey] || row.roleKey}</td>
                <td>
                  {row.roleKey === "national_administrator"
                    ? "All regions"
                    : `${row.regionName || "Region"}${row.districtName ? ` · ${row.districtName}` : ""}`}
                </td>
                <td>
                  {row.mustSetPassword
                    ? (row.emailConfirmed ? "Password setup required" : "Invitation pending")
                    : row.status === "active" ? "Active" : row.status}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {context.accounts.length === 0 && <p className="muted">No staff accounts are in your management scope yet.</p>}
      </div>
    </div>
  );
}

export default function Accounts() {
  return import.meta.env.DEV ? <PrototypeAccounts /> : <LiveAccounts />;
}
