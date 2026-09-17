import { completeLiveStaffPasswordSetup } from "./liveStaffAccounts";
import { requireSupabase } from "./supabase";

export type AccountSettingsContext = {
  userId: string;
  name: string;
  email: string;
  pendingEmail: string | null;
  isStaff: boolean;
};

export async function getAccountSettings() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_account_settings");
  if (error) throw error;
  return data as AccountSettingsContext;
}

export async function updateAccountName(name: string) {
  const client = requireSupabase();
  const clean = name.trim();
  if (clean.length < 2) throw new Error("Enter your name.");

  const { error: authError } = await client.auth.updateUser({
    data: { full_name: clean }
  });
  if (authError) throw authError;

  const { data, error } = await client.rpc("save_current_account_display_name", {
    p_name: clean
  });
  if (error) throw error;
  return data as { name: string; email: string };
}

export async function updateAccountEmail(email: string) {
  const client = requireSupabase();
  const clean = email.trim().toLowerCase();
  if (!clean || !clean.includes("@")) throw new Error("Enter a valid email address.");

  const { data, error } = await client.auth.updateUser({ email: clean });
  if (error) throw error;
  return {
    email: data.user?.email || clean,
    pendingEmail: clean
  };
}

export async function updateAccountPassword(password: string, isStaff: boolean) {
  if (password.length < 12) throw new Error("Use at least 12 characters.");
  const client = requireSupabase();
  const { error } = await client.auth.updateUser({ password });
  if (error) throw error;

  if (isStaff) {
    await completeLiveStaffPasswordSetup();
  }
}
