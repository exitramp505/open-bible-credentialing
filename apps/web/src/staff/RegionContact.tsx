import { FormEvent, useState } from "react";
import { Navigate } from "react-router-dom";
import { REGION_NAMES, REGION_ORDER } from "@shared/regions.js";
import { getSession } from "../lib/session";
import {
  canEditRegionContact,
  getRegionContact,
  listRegionContacts,
  saveRegionContact,
  type RegionContact as Contact
} from "../lib/regionContacts";

export default function RegionContactPage() {
  const session = getSession();
  const [regionCode, setRegionCode] = useState(session?.regionCode || "east");
  const [form, setForm] = useState<Contact>(
    () => getRegionContact(session?.regionCode || "east") || listRegionContacts()[0]
  );
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  if (!session || !canEditRegionContact(session)) return <Navigate to="/staff" replace />;
  const actor = session;

  const lockedRegion = actor.role !== "national_administrator";

  function loadRegion(code: string) {
    setRegionCode(code);
    const next = getRegionContact(code);
    if (next) setForm(next);
    setSaved(false);
    setError("");
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSaved(false);
    try {
      const next = saveRegionContact(actor, { ...form, regionCode });
      setForm(next);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    }
  }

  return (
    <div className="wrap">
      <p className="eyebrow">Region settings</p>
      <h1>Getting Acquainted contact</h1>
      <p className="lede">
        This is what applicants see on Getting Acquainted after they choose a mailing state in your
        region. It should be your office, not another region’s.
      </p>
      <form className="card" onSubmit={onSubmit}>
        {!lockedRegion && (
          <>
            <label>Region</label>
            <select value={regionCode} onChange={(e) => loadRegion(e.target.value)}>
              {REGION_ORDER.map((code) => (
                <option key={code} value={code}>
                  {REGION_NAMES[code as keyof typeof REGION_NAMES]}
                </option>
              ))}
            </select>
          </>
        )}
        {error && <div className="errors">{error}</div>}
        {saved && <div className="ok">Contact information saved. Applicants in this region will see it.</div>}
        <label>Display name</label>
        <input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
        <label>Mailing address</label>
        <textarea value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        <div className="row">
          <div>
            <label>Phone</label>
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div>
            <label>Email</label>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
        </div>
        <label>Website</label>
        <input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
        <div className="actions">
          <button className="btn btn-primary" type="submit">
            Save contact
          </button>
        </div>
      </form>
    </div>
  );
}
