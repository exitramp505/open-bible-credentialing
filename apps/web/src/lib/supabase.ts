import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = String(import.meta.env.VITE_SUPABASE_URL || "").trim();
const publishableKey = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "").trim();

export const supabase: SupabaseClient | null =
  url && publishableKey
    ? createClient(url, publishableKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      })
    : null;

export function requireSupabase() {
  if (!supabase) {
    throw new Error("The credentialing service is not configured for applicant sign-in yet.");
  }
  return supabase;
}

export function isSupabaseConfigured() {
  return Boolean(supabase);
}
