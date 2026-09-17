import type { SessionUser } from "./session";

const KEY = "obe-credentialing-region-contacts-v1";

export type RegionContact = {
  regionCode: string;
  displayName: string;
  address: string;
  phone: string;
  email: string;
  website: string;
};

const DEFAULTS: RegionContact[] = [
  {
    regionCode: "east",
    displayName: "Open Bible Churches — East Region",
    address: "645 Helke Rd, P.O. Box 518, Vandalia, OH 45377",
    phone: "937-898-2864",
    email: "credentials@openbibleeast.org",
    website: "https://www.openbibleeast.org"
  },
  {
    regionCode: "pacific",
    displayName: "Open Bible Churches — Pacific Region",
    address: "",
    phone: "",
    email: "info@pacificopenbible.com",
    website: "http://pacificopenbible.com"
  },
  {
    regionCode: "central",
    displayName: "Open Bible Churches — Central Region",
    address: "",
    phone: "",
    email: "info@openbiblecentral.org",
    website: "http://openbiblecentral.org"
  },
  {
    regionCode: "mountain_plains",
    displayName: "Open Bible Churches — Mountain Plains Region",
    address: "",
    phone: "",
    email: "info@openbiblemountainplains.org",
    website: "https://www.obmpr.org"
  },
  {
    regionCode: "southeast",
    displayName: "Open Bible Churches — Southeast Region",
    address: "",
    phone: "",
    email: "info@openbiblesoutheast.com",
    website: "http://openbiblesoutheast.com"
  }
];

function load(): RegionContact[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as RegionContact[];
      return DEFAULTS.map((seed) => saved.find((row) => row.regionCode === seed.regionCode) || seed);
    }
  } catch {
    /* Development-only legacy fallback. */
  }
  return DEFAULTS.map((row) => ({ ...row }));
}

function save(rows: RegionContact[]) {
  localStorage.setItem(KEY, JSON.stringify(rows));
  window.dispatchEvent(new Event("obe-store-changed"));
}

export function getRegionContact(regionCode: string | null | undefined): RegionContact | null {
  if (!regionCode) return null;
  return load().find((row) => row.regionCode === regionCode) || null;
}

export async function getLiveRegionContact(regionCode: string | null | undefined): Promise<RegionContact | null> {
  if (!regionCode) return null;
  if (import.meta.env.DEV) return getRegionContact(regionCode);
  const response = await fetch(`/api/region-contact?region=${encodeURIComponent(regionCode)}`);
  if (response.status === 404) return null;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || "Could not load regional contact information."));
  return payload as RegionContact;
}

export function listRegionContacts(): RegionContact[] {
  return load();
}

export function canEditRegionContact(user: SessionUser | null) {
  if (!user) return false;
  return (
    user.role === "national_administrator" ||
    user.role === "regional_administrator" ||
    user.role === "credentialing_manager" ||
    user.role === "red"
  );
}

export function saveRegionContact(actor: SessionUser, next: RegionContact): RegionContact {
  if (!canEditRegionContact(actor)) throw new Error("You cannot update region contact information.");
  if (actor.role !== "national_administrator" && actor.regionCode !== next.regionCode) {
    throw new Error("You can only update contact information for your region.");
  }
  const rows = load();
  const index = rows.findIndex((row) => row.regionCode === next.regionCode);
  const cleaned = {
    ...next,
    displayName: next.displayName.trim(),
    address: next.address.trim(),
    phone: next.phone.trim(),
    email: next.email.trim(),
    website: next.website.trim()
  };
  if (index >= 0) rows[index] = cleaned;
  else rows.push(cleaned);
  save(rows);
  return cleaned;
}

export function formatRegionContact(contact: RegionContact | null) {
  if (!contact) return "";
  return [contact.displayName, contact.address, contact.phone, contact.email].filter(Boolean).join(" · ");
}
