import { createClient } from "@supabase/supabase-js";

if (process.env.CREATE_TEST_STAFF !== "1") {
  process.exit(0);
}

const supabaseUrl = process.env.SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const password = process.env.TEST_STAFF_PASSWORD;

if (!supabaseUrl || !secret || !password) {
  throw new Error("Test staff bootstrap environment is incomplete.");
}

const supabase = createClient(supabaseUrl, secret, {
  auth: { autoRefreshToken: false, persistSession: false }
});

const { data: org, error: orgError } = await supabase
  .from("organizations")
  .select("id")
  .eq("name", "Open Bible Churches")
  .single();
if (orgError) throw orgError;

const { data: east, error: regionError } = await supabase
  .from("regions")
  .select("id")
  .eq("code", "east")
  .single();
if (regionError) throw regionError;

const { data: indoh, error: districtError } = await supabase
  .from("districts")
  .select("id")
  .eq("region_id", east.id)
  .eq("name", "IND-OH")
  .single();
if (districtError) throw districtError;

const definitions = [
  { email: "test-national@credentialing.example.com", name: "Test National Administrator", role: "national_administrator", regionId: null, districtId: null },
  { email: "test-regional-admin@credentialing.example.com", name: "Test East Regional Administrator", role: "regional_administrator", regionId: east.id, districtId: null },
  { email: "test-credentialing@credentialing.example.com", name: "Test East Credentialing Manager", role: "credentialing_manager", regionId: east.id, districtId: null },
  { email: "test-red@credentialing.example.com", name: "Test East RED", role: "red", regionId: east.id, districtId: null },
  { email: "test-dd@credentialing.example.com", name: "Test IND-OH District Director", role: "district_director", regionId: east.id, districtId: indoh.id },
  { email: "test-interviewer@credentialing.example.com", name: "Test Interview Coordinator", role: "interview_coordinator", regionId: east.id, districtId: null }
];

for (const definition of definitions) {
  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email: definition.email,
    password,
    email_confirm: true,
    user_metadata: { full_name: definition.name },
    app_metadata: { account_type: "staff", test_account: true }
  });
  if (createError || !created.user) {
    throw new Error(`Could not create ${definition.email}: ${createError?.message || "Unknown error"}`);
  }

  const userId = created.user.id;
  const { error: accountError } = await supabase.from("user_accounts").insert({
    id: userId,
    email: definition.email,
    status: "active"
  });
  if (accountError) throw new Error(`Could not link ${definition.email}: ${accountError.message}`);

  const { error: roleError } = await supabase.from("role_assignments").insert({
    user_id: userId,
    role_key: definition.role,
    organization_id: org.id,
    region_id: definition.regionId,
    district_id: definition.districtId
  });
  if (roleError) throw new Error(`Could not assign ${definition.email}: ${roleError.message}`);
}

console.log(`Created ${definitions.length} credentialing test staff accounts.`);
