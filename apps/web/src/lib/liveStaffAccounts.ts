import { requireSupabase } from "./supabase";

export type LiveStaffRole =
  | "national_administrator"
  | "national_credentialing_committee_admin"
  | "regional_administrator"
  | "credentialing_manager"
  | "red"
  | "district_director"
  | "doctrinal_reviewer"
  | "interview_coordinator"
  | "advocate";

export const LIVE_STAFF_ROLE_LABELS: Record<LiveStaffRole,string> = {
  national_administrator: "Master Administrator",
  national_credentialing_committee_admin: "National Credentialing Committee Admin",
  regional_administrator: "Regional Administrator",
  credentialing_manager: "Regional Credentialing Leader",
  red: "Regional Executive Director",
  district_director: "District Director",
  doctrinal_reviewer: "Doctrinal Reviewer",
  interview_coordinator: "Interview Coordinator",
  advocate: "New Credentialed Ministers Advocate"
};

export type StaffAdminRegion = {
  regionId: string;
  code: string;
  name: string;
  districts: Array<{ districtId: string; code: string; name: string }>;
};

export type LiveStaffAccount = {
  userId: string | null;
  name: string;
  email: string;
  roleKey: LiveStaffRole;
  regionId: string | null;
  regionName: string | null;
  districtId: string | null;
  districtName: string | null;
  status: string;
  emailConfirmed: boolean;
  mustSetPassword: boolean;
  passwordSetupCompletedAt: string | null;
  invitedAt: string | null;
};

export type StaffAccountAdminContext = {
  isMaster: boolean;
  managedRegions: StaffAdminRegion[];
  rolesCreatable: LiveStaffRole[];
  accounts: LiveStaffAccount[];
};

async function authHeaders() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error("Sign in again to continue.");
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${data.session.access_token}`
  };
}

export async function getLiveStaffAccountAdminContext() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_account_admin_context");
  if (error) throw error;
  return (data || null) as StaffAccountAdminContext | null;
}

export async function inviteLiveStaffAccount(input: {
  name: string;
  email: string;
  roleKey: LiveStaffRole;
  regionId: string | null;
  districtId: string | null;
}) {
  const response = await fetch("/api/staff-admin", {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ action: "invite", ...input })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || "Could not add staff access."));
  return payload as { invited: boolean; delivery: "invite" | "magic_link"; email: string };
}

export async function completeLiveStaffPasswordSetup() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("complete_staff_password_setup");
  if (error) throw error;
  return data as { completed: boolean; email: string };
}
