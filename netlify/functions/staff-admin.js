import { adminClient, requireUser, siteOrigin, json } from "./_reference-server.js";

const ALLOWED_ROLE_KEYS = new Set([
  "national_administrator",
  "regional_administrator",
  "credentialing_manager",
  "red",
  "district_director",
  "doctrinal_reviewer",
  "interview_coordinator",
  "advocate"
]);

export default async (request) => {
  if (request.method !== "POST") return json(405,{ error:"POST only" });

  let body = {};
  try { body = await request.json(); } catch { return json(400,{ error:"Invalid JSON" }); }
  if (body.action !== "invite") return json(400,{ error:"Unsupported staff admin action" });

  try {
    const { user } = await requireUser(request);
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const roleKey = String(body.roleKey || "").trim();
    const regionId = body.regionId ? String(body.regionId) : null;
    const districtId = body.districtId ? String(body.districtId) : null;

    if (!name) return json(400,{ error:"Name is required." });
    if (!email || !email.includes("@")) return json(400,{ error:"Enter a valid email address." });
    if (!ALLOWED_ROLE_KEYS.has(roleKey)) return json(400,{ error:"Choose a valid staff role." });

    const supabase = adminClient();
    const { data: prepared, error: prepareError } = await supabase.rpc("server_prepare_staff_invite", {
      p_actor_user_id: user.id,
      p_name: name,
      p_email: email,
      p_role_key: roleKey,
      p_region_id: regionId,
      p_district_id: districtId
    });
    if (prepareError) throw prepareError;

    const redirectTo = `${siteOrigin(request)}/account/password`;
    let delivery = "invite";

    const { error: inviteError } = await supabase.auth.admin.inviteUserByEmail(email, {
      redirectTo,
      data: { full_name: name }
    });

    if (inviteError) {
      const message = String(inviteError.message || "").toLowerCase();
      const existing = Boolean(prepared?.existingAuthUser) || message.includes("already") || message.includes("registered");
      if (!existing) throw inviteError;

      const { error: magicError } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: redirectTo }
      });
      if (magicError) throw magicError;
      delivery = "magic_link";
    }

    return json(200,{ invited:true, delivery, email });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not add staff access.";
    if (message === "AUTH_REQUIRED") return json(401,{ error:"Sign in again to continue." });
    return json(400,{ error:message });
  }
};
