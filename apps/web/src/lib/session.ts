export type StaffRole =
  | "national_administrator"
  | "regional_administrator"
  | "credentialing_manager"
  | "red"
  | "district_director";

import { accountToSession, findAccount } from "./accounts";
import { findApplicantAccount } from "./applicantAccounts";
import { listApplications } from "./store";

export type SessionUser = {
  email: string;
  name: string;
  role: StaffRole | "applicant";
  regionCode: string | null;
  districtName: string | null;
  applicationId?: string | null;
  mustChangePassword?: boolean;
};

const KEY = "obe-credentialing-session-v1";

/** Seed logins shown on the sign-in page. Live accounts live in accounts.ts. */
export const DEMO_STAFF: Array<
  SessionUser & { description: string }
> = [
  {
    email: "master@openbible.local",
    name: "National Administrator",
    role: "national_administrator",
    regionCode: null,
    districtName: null,
    description: "Master login. All regions, full access."
  },
  {
    email: "leader@east.local",
    name: "East Regional Leader",
    role: "regional_administrator",
    regionCode: "east",
    districtName: null,
    description: "Sees East applicants. Does not manage files or approvals."
  },
  {
    email: "staff@east.local",
    name: "East Regional Staff",
    role: "credentialing_manager",
    regionCode: "east",
    districtName: null,
    description: "Fully manages East applicants, including district assignment."
  },
  {
    email: "red@east.local",
    name: "East Regional Executive Director",
    role: "red",
    regionCode: "east",
    districtName: null,
    description: "Sees East pipeline. Approves after the District Director."
  },
  {
    email: "dd@east.local",
    name: "East District Director (IND-OH)",
    role: "district_director",
    regionCode: "east",
    districtName: "IND-OH",
    description: "Sees IND-OH applicants. Approves Getting Acquainted only."
  },
  {
    email: "staff@pacific.local",
    name: "Pacific Regional Staff",
    role: "credentialing_manager",
    regionCode: "pacific",
    districtName: null,
    description: "Fully manages Pacific applicants."
  },
  {
    email: "red@pacific.local",
    name: "Pacific Regional Executive Director",
    role: "red",
    regionCode: "pacific",
    districtName: null,
    description: "Sees Pacific pipeline. Approves after the District Director."
  },
  {
    email: "dd@pacific.local",
    name: "Pacific District Director (California)",
    role: "district_director",
    regionCode: "pacific",
    districtName: "California",
    description: "Sees California applicants. Approves Getting Acquainted only."
  }
];

export function getSession(): SessionUser | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const user = JSON.parse(raw) as SessionUser;
    if (user.email === "dd@east.local" && user.districtName?.trim().toLowerCase() === "ohio") {
      user.districtName = "IND-OH";
      user.name = "East District Director (IND-OH)";
      localStorage.setItem(KEY, JSON.stringify(user));
    }
    return user;
  } catch {
    return null;
  }
}

export function signIn(email: string, password: string): SessionUser {
  const normalized = email.trim().toLowerCase();
  const staff = findAccount(normalized, password);
  if (staff) {
    const user = { ...accountToSession(staff), mustChangePassword: staff.mustChangePassword };
    localStorage.setItem(KEY, JSON.stringify(user));
    return user;
  }

  const applicant = findApplicantAccount(normalized, password);
  if (applicant) {
    const file = listApplications().find((row) => row.id === applicant.applicationId);
    const user: SessionUser = {
      email: applicant.email,
      name: applicant.name,
      role: "applicant",
      regionCode: applicant.regionCode,
      districtName: file?.districtName || null,
      applicationId: applicant.applicationId
    };
    localStorage.setItem(KEY, JSON.stringify(user));
    return user;
  }

  const keys = ["obe-credentialing-local-v2", "obe-credentialing-local-v1"];
  for (const key of keys) {
    const parsed = JSON.parse(localStorage.getItem(key) || "{\"applications\":[]}");
    const match = (parsed.applications || []).find(
      (row: {
        invitedEmail?: string;
        workflowState: string;
        regionCode?: string | null;
        answers?: { preferredName?: string; legalName?: string; firstName?: string; lastName?: string; email?: string };
      }) =>
        (row.invitedEmail === normalized || row.answers?.email === normalized) &&
        !["declined", "withdrawn", "archived"].includes(row.workflowState)
    );
    if (match && (password === "openbible" || password === "east")) {
      const user: SessionUser = {
        email: normalized,
        name: String(
          match.answers?.preferredName ||
            [match.answers?.firstName, match.answers?.lastName].filter(Boolean).join(" ") ||
            match.answers?.legalName ||
            "Applicant"
        ),
        role: "applicant",
        regionCode: match.regionCode || null,
        districtName: match.districtName || null
      };
      localStorage.setItem(KEY, JSON.stringify(user));
      return user;
    }
  }

  throw new Error("That email and password do not match a local account.");
}

export function signOut() {
  localStorage.removeItem(KEY);
}

export function canFullyManage(user: SessionUser | null) {
  return user?.role === "national_administrator" || user?.role === "credentialing_manager";
}

/** Master and regional staff may take DD and RED approvals when needed. */
export function canActForLeadership(user: SessionUser | null) {
  return canFullyManage(user);
}

export function mustChangePassword(user: SessionUser | null) {
  return Boolean(user?.mustChangePassword);
}

export function isStaff(user: SessionUser | null) {
  return Boolean(user && user.role !== "applicant");
}

export function roleLabel(user: SessionUser) {
  if (user.role === "national_administrator") return "National · all regions";
  if (user.role === "regional_administrator") return `Regional Leader · ${user.regionCode}`;
  if (user.role === "credentialing_manager") return `Regional Staff · ${user.regionCode}`;
  if (user.role === "red") return `RED · ${user.regionCode}`;
  if (user.role === "district_director") return `District Director · ${user.districtName}`;
  return "Applicant";
}
