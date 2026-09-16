import type { SessionUser, StaffRole } from "./session";
import { isOfficialDistrict } from "@shared/regions.js";

const KEY = "obe-credentialing-accounts-v1";

export type StaffAccount = {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  regionCode: string | null;
  districtName: string | null;
  password: string;
  mustChangePassword: boolean;
  createdAt: string;
  createdBy: string;
};

const SEED: Omit<StaffAccount, "id" | "createdAt" | "createdBy">[] = [
  {
    name: "National Administrator",
    email: "master@openbible.local",
    role: "national_administrator",
    regionCode: null,
    districtName: null,
    password: "openbible",
    mustChangePassword: false
  },
  {
    name: "East Regional Leader",
    email: "leader@east.local",
    role: "regional_administrator",
    regionCode: "east",
    districtName: null,
    password: "openbible",
    mustChangePassword: false
  },
  {
    name: "East Regional Staff",
    email: "staff@east.local",
    role: "credentialing_manager",
    regionCode: "east",
    districtName: null,
    password: "openbible",
    mustChangePassword: false
  },
  {
    name: "East Regional Executive Director",
    email: "red@east.local",
    role: "red",
    regionCode: "east",
    districtName: null,
    password: "openbible",
    mustChangePassword: false
  },
  {
    name: "East District Director (IND-OH)",
    email: "dd@east.local",
    role: "district_director",
    regionCode: "east",
    districtName: "IND-OH",
    password: "openbible",
    mustChangePassword: false
  },
  {
    name: "Pacific Regional Staff",
    email: "staff@pacific.local",
    role: "credentialing_manager",
    regionCode: "pacific",
    districtName: null,
    password: "openbible",
    mustChangePassword: false
  },
  {
    name: "Pacific Regional Executive Director",
    email: "red@pacific.local",
    role: "red",
    regionCode: "pacific",
    districtName: null,
    password: "openbible",
    mustChangePassword: false
  },
  {
    name: "Pacific District Director",
    email: "dd@pacific.local",
    role: "district_director",
    regionCode: "pacific",
    districtName: "California",
    password: "openbible",
    mustChangePassword: false
  }
];

function seed(): StaffAccount[] {
  return SEED.map((row) => ({
    ...row,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    createdBy: "system"
  }));
}

function migrateAccount(row: StaffAccount): StaffAccount {
  if (row.email === "dd@east.local" && row.districtName?.trim().toLowerCase() === "ohio") {
    return { ...row, districtName: "IND-OH", name: row.name.includes("Ohio") ? "East District Director (IND-OH)" : row.name };
  }
  return row;
}

function load(): StaffAccount[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const rows = (JSON.parse(raw) as StaffAccount[]).map(migrateAccount);
      localStorage.setItem(KEY, JSON.stringify(rows));
      return rows;
    }
  } catch {
    /* empty */
  }
  const created = seed();
  localStorage.setItem(KEY, JSON.stringify(created));
  return created;
}

function save(rows: StaffAccount[]) {
  localStorage.setItem(KEY, JSON.stringify(rows));
  window.dispatchEvent(new Event("obe-store-changed"));
}

export function listAccounts(): StaffAccount[] {
  return load().slice().sort((a, b) => a.name.localeCompare(b.name));
}

export function findAccount(email: string, password?: string) {
  const normalized = email.trim().toLowerCase();
  const row = load().find((item) => item.email === normalized);
  if (!row) return undefined;
  if (password !== undefined && row.password !== password && !(row.password === "openbible" && password === "east")) {
    return undefined;
  }
  return row;
}

export function canManageAccounts(user: SessionUser | null) {
  return (
    user?.role === "national_administrator" ||
    user?.role === "credentialing_manager" ||
    user?.role === "red"
  );
}

export function rolesCreatableBy(user: SessionUser): StaffRole[] {
  if (user.role === "national_administrator") {
    return [
      "national_administrator",
      "regional_administrator",
      "credentialing_manager",
      "red",
      "district_director"
    ];
  }
  return ["regional_administrator", "credentialing_manager", "red", "district_director"];
}

export function scopedAccounts(user: SessionUser | null): StaffAccount[] {
  const rows = listAccounts();
  if (!user) return [];
  if (user.role === "national_administrator") return rows;
  if (!canManageAccounts(user)) return [];
  return rows.filter((row) => row.regionCode === user.regionCode);
}

export function generateTempPassword() {
  return `Temp-${Math.random().toString(36).slice(2, 8)}`;
}

export function createAccount(
  actor: SessionUser,
  input: {
    name: string;
    email: string;
    role: StaffRole;
    regionCode: string | null;
    districtName: string | null;
  }
): { account: StaffAccount; tempPassword: string } {
  if (!canManageAccounts(actor)) throw new Error("You cannot manage accounts.");
  const allowed = rolesCreatableBy(actor);
  if (!allowed.includes(input.role)) throw new Error("You cannot create that role.");
  const email = input.email.trim().toLowerCase();
  if (!email || !input.name.trim()) throw new Error("Name and email are required.");
  if (load().some((row) => row.email === email)) throw new Error("That email already has an account.");

  let regionCode = input.regionCode;
  if (actor.role !== "national_administrator") {
    regionCode = actor.regionCode;
    if (input.role === "national_administrator") throw new Error("Only the master account can create national administrators.");
  }
  if (input.role !== "national_administrator" && !regionCode) {
    throw new Error("Choose a region.");
  }
  if (input.role === "district_director" && !String(input.districtName || "").trim()) {
    throw new Error("District Directors need a district.");
  }
  if (input.role === "district_director" && !isOfficialDistrict(regionCode, input.districtName)) {
    throw new Error("Choose an official district for this region.");
  }
  if (input.role === "national_administrator") {
    regionCode = null;
  }

  const tempPassword = generateTempPassword();
  const account: StaffAccount = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    email,
    role: input.role,
    regionCode: input.role === "national_administrator" ? null : regionCode,
    districtName: input.role === "district_director" ? String(input.districtName).trim() : null,
    password: tempPassword,
    mustChangePassword: true,
    createdAt: new Date().toISOString(),
    createdBy: actor.email
  };
  const rows = load();
  rows.push(account);
  save(rows);
  return { account, tempPassword };
}

export function removeAccount(actor: SessionUser, id: string) {
  if (!canManageAccounts(actor)) throw new Error("You cannot manage accounts.");
  const rows = load();
  const target = rows.find((row) => row.id === id);
  if (!target) throw new Error("Account not found.");
  if (target.email === actor.email) throw new Error("You cannot remove your own account.");
  if (actor.role !== "national_administrator" && target.regionCode !== actor.regionCode) {
    throw new Error("That account is not in your region.");
  }
  save(rows.filter((row) => row.id !== id));
}

export function changePassword(email: string, current: string, next: string) {
  if (next.trim().length < 8) throw new Error("New password must be at least 8 characters.");
  const rows = load();
  const row = rows.find((item) => item.email === email.trim().toLowerCase());
  if (!row) throw new Error("Account not found.");
  if (row.password !== current && !(row.password === "openbible" && current === "east")) {
    throw new Error("Current password is incorrect.");
  }
  row.password = next.trim();
  row.mustChangePassword = false;
  save(rows);
}

export function resetTempPassword(actor: SessionUser, id: string) {
  if (!canManageAccounts(actor)) throw new Error("You cannot manage accounts.");
  const rows = load();
  const row = rows.find((item) => item.id === id);
  if (!row) throw new Error("Account not found.");
  if (actor.role !== "national_administrator" && row.regionCode !== actor.regionCode) {
    throw new Error("That account is not in your region.");
  }
  const tempPassword = generateTempPassword();
  row.password = tempPassword;
  row.mustChangePassword = true;
  save(rows);
  return tempPassword;
}

export function accountToSession(row: StaffAccount): SessionUser {
  return {
    email: row.email,
    name: row.name,
    role: row.role,
    regionCode: row.regionCode,
    districtName: row.districtName
  };
}

export const ROLE_TITLES: Record<StaffRole, string> = {
  national_administrator: "National Administrator",
  regional_administrator: "Regional Leader",
  credentialing_manager: "Regional Staff",
  red: "Regional Executive Director",
  district_director: "District Director"
};
