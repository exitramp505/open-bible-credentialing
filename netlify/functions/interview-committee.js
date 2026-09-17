import { adminClient, json } from "./_reference-server.js";

const MAX_BODY_BYTES = 32 * 1024;

async function rpc(supabase, name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

export default async (request) => {
  try {
    if (request.method !== "POST") return json(405, { error: "Method not allowed." });
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > MAX_BODY_BYTES) return json(413, { error: "Request is too large." });

    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "");
    const token = String(body.token || "");
    if (!token || token.length < 40) return json(401, { error: "A valid committee access link is required." });

    const supabase = adminClient();

    if (action === "context") {
      const data = await rpc(supabase, "server_interview_committee_context", { p_token: token });
      return json(200, data);
    }

    if (action === "addMember") {
      const data = await rpc(supabase, "server_leader_add_interview_committee_member", {
        p_token: token,
        p_payload: body.payload || {}
      });
      return json(200, data);
    }

    if (action === "updateMember") {
      const memberId = String(body.memberId || "");
      if (!memberId) return json(400, { error: "Committee member is required." });
      const data = await rpc(supabase, "server_leader_update_interview_committee_member", {
        p_token: token,
        p_member_id: memberId,
        p_payload: body.payload || {}
      });
      return json(200, data);
    }

    if (action === "removeMember") {
      const memberId = String(body.memberId || "");
      if (!memberId) return json(400, { error: "Committee member is required." });
      const data = await rpc(supabase, "server_leader_remove_interview_committee_member", {
        p_token: token,
        p_member_id: memberId
      });
      return json(200, data);
    }

    if (action === "markReady") {
      const data = await rpc(supabase, "server_leader_mark_interview_committee_ready", { p_token: token });
      return json(200, data);
    }

    if (action === "issueAccess") {
      const memberId = String(body.memberId || "");
      if (!memberId) return json(400, { error: "Committee member is required." });
      const data = await rpc(supabase, "server_leader_issue_interview_committee_access", {
        p_token: token,
        p_member_id: memberId
      });
      return json(200, data);
    }

    if (action === "saveSchedule") {
      const data = await rpc(supabase, "server_leader_save_interview_schedule", {
        p_token: token,
        p_payload: body.payload || {}
      });
      return json(200, data);
    }

    if (action === "saveQuestionPlan") {
      const data = await rpc(supabase, "server_leader_save_interview_question_plan", {
        p_token: token,
        p_assignments: Array.isArray(body.assignments) ? body.assignments : []
      });
      return json(200, data);
    }

    if (action === "updateChecklist") {
      const key = String(body.key || "");
      if (!key) return json(400, { error: "Checklist item is required." });
      const data = await rpc(supabase, "server_leader_update_interview_checklist", {
        p_token: token,
        p_key: key,
        p_value: Boolean(body.value)
      });
      return json(200, data);
    }

    if (action === "startInterview") {
      const data = await rpc(supabase, "server_leader_start_interview", { p_token: token });
      return json(200, data);
    }

    if (action === "completeDiscussion") {
      const data = await rpc(supabase, "server_leader_complete_interview_discussion", { p_token: token });
      return json(200, data);
    }

    if (action === "document") {
      const storagePath = String(body.storagePath || "");
      if (!storagePath) return json(400, { error: "Document is required." });
      const access = await rpc(supabase, "server_interview_committee_document_access", {
        p_token: token,
        p_storage_path: storagePath
      });
      const { data, error } = await supabase.storage
        .from(String(access.bucket || "credentialing-uploads"))
        .createSignedUrl(String(access.storagePath), 10 * 60, { download: String(access.filename || "credential-document") });
      if (error || !data?.signedUrl) throw error || new Error("Could not create a secure document link.");
      return json(200, { url: data.signedUrl, expiresIn: 600 });
    }

    return json(400, { error: "Unsupported committee action." });
  } catch (error) {
    const message = String(error?.message || "Could not process the interview committee request.");
    const authLike = /invalid|expired|revoked|access link/i.test(message);
    console.error("interview-committee", authLike ? "committee access rejected" : message);
    return json(authLike ? 401 : 400, { error: message });
  }
};
