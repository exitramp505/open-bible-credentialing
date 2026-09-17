import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";

function password() {
  return `OBE-Test-${randomBytes(18).toString("base64url")}!`;
}

export default async (request) => {
  const url = new URL(request.url);
  const expected = Netlify.env.get("TEST_STAFF_BOOTSTRAP_TOKEN");
  const supplied = url.searchParams.get("token");
  if (!expected || !supplied || supplied !== expected) {
    return new Response("Not found", { status: 404 });
  }

  const supabaseUrl = Netlify.env.get("SUPABASE_URL");
  const secret = Netlify.env.get("SUPABASE_SECRET_KEY");
  if (!supabaseUrl || !secret) {
    return Response.json({ error: "Supabase server configuration is missing." }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, secret, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const { data: org, error: orgError } = await supabase
    .from("organizations")
    .select("id")
    .eq("name", "Open Bible Churches")
    .single();
  if (orgError) return Response.json({ error: orgError.message }, { status: 500 });

  const { data: east, error: regionError } = await supabase
    .from("regions")
    .select("id")
    .eq("code", "east")
    .single();
  if (regionError) return Response.json({ error: regionError.message }, { status: 500 });

  const { data: indoh, error: districtError } = await supabase
    .from("districts")
    .select("id")
    .eq("region_id", east.id)
    .eq("name", "IND-OH")
    .single();
  if (districtError) return Response.json({ error: districtError.message }, { status: 500 });

  const definitions = [
    { email: "test-national@credentialing.example.com", name: "Test National Administrator", role: "national_administrator", regionId: null, districtId: null },
    { email: "test-regional-admin@credentialing.example.com", name: "Test East Regional Administrator", role: "regional_administrator", regionId: east.id, districtId: null },
    { email: "test-credentialing@credentialing.example.com", name: "Test East Credentialing Manager", role: "credentialing_manager", regionId: east.id, districtId: null },
    { email: "test-red@credentialing.example.com", name: "Test East RED", role: "red", regionId: east.id, districtId: null },
    { email: "test-dd@credentialing.example.com", name: "Test IND-OH District Director", role: "district_director", regionId: east.id, districtId: indoh.id },
    { email: "test-interviewer@credentialing.example.com", name: "Test Interview Coordinator", role: "interview_coordinator", regionId: east.id, districtId: null }
  ];

  const credentials = [];
  for (const definition of definitions) {
    const tempPassword = password();
    const { data: created, error: createError } = await supabase.auth.admin.createUser({
      email: definition.email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { full_name: definition.name },
      app_metadata: { account_type: "staff", test_account: true }
    });
    if (createError || !created.user) {
      return Response.json({ error: `Could not create ${definition.email}: ${createError?.message || "Unknown error"}` }, { status: 500 });
    }

    const userId = created.user.id;
    const { error: accountError } = await supabase.from("user_accounts").insert({
      id: userId,
      email: definition.email,
      status: "active"
    });
    if (accountError) {
      return Response.json({ error: `Could not link ${definition.email}: ${accountError.message}` }, { status: 500 });
    }

    const { error: roleError } = await supabase.from("role_assignments").insert({
      user_id: userId,
      role_key: definition.role,
      organization_id: org.id,
      region_id: definition.regionId,
      district_id: definition.districtId
    });
    if (roleError) {
      return Response.json({ error: `Could not assign ${definition.email}: ${roleError.message}` }, { status: 500 });
    }

    credentials.push({
      email: definition.email,
      password: tempPassword,
      role: definition.role,
      region: definition.regionId ? "east" : null,
      district: definition.districtId ? "IND-OH" : null
    });
  }

  return Response.json({ created: credentials.length, credentials });
};

export const config = { path: "/api/bootstrap-test-staff" };
