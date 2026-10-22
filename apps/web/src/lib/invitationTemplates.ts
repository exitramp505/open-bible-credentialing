import { requireSupabase } from "./supabase";
import { DEFAULT_INVITATION_BODY, DEFAULT_INVITATION_SUBJECT, templateUnknownVariables } from "@shared/invites.js";

export type StaffInvitationTemplate = {
  regionId: string;
  regionCode: string;
  regionName: string;
  replyEmail: string | null;
  subject: string;
  body: string;
  customized: boolean;
  updatedAt: string | null;
};

export async function getStaffInvitationTemplates(): Promise<StaffInvitationTemplate[]> {
  const { data, error } = await requireSupabase().rpc("current_staff_invitation_templates");
  if (error) throw error;
  return ((Array.isArray(data) ? data : []) as Partial<StaffInvitationTemplate>[]).map((row) => ({
    regionId: String(row.regionId || ""),
    regionCode: String(row.regionCode || ""),
    regionName: String(row.regionName || ""),
    replyEmail: row.replyEmail || null,
    subject: String(row.subject || DEFAULT_INVITATION_SUBJECT),
    body: String(row.body || DEFAULT_INVITATION_BODY),
    customized: Boolean(row.customized),
    updatedAt: row.updatedAt || null
  }));
}

export async function saveStaffInvitationTemplate(input: {
  regionId: string;
  subject: string;
  body: string;
}) {
  const subject = input.subject.trim();
  const body = input.body.trim();
  if (subject.length < 4 || subject.length > 160 || /[\r\n]/.test(subject)) {
    throw new Error("Enter a subject between 4 and 160 characters on one line.");
  }
  if (body.length < 30 || body.length > 5000) {
    throw new Error("Enter a message between 30 and 5,000 characters.");
  }
  const unknown = templateUnknownVariables(subject, body);
  if (unknown.length) {
    throw new Error(`Unsupported variable: ${unknown.join(", ")}. Use {firstName}, {regionName}, and {replyEmail} only.`);
  }
  const { error } = await requireSupabase().rpc("save_staff_invitation_template", {
    p_region_id: input.regionId,
    p_subject: subject,
    p_body: body
  });
  if (error) throw error;
}
