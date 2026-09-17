import { requireSupabase } from "./supabase";
import type { FrozenInterviewPacket } from "./interviewPackets";
import type { InterviewWorkspace } from "./interviewWorkspace";

export type CommitteeRequirement = {
  key: string;
  label: string;
  complete: boolean;
  count?: number;
};

export type CommitteeValidation = {
  valid: boolean;
  totalMembers: number;
  leaderCount: number;
  regionalBoardMembers: number;
  localCredentialedMinisters: number;
  packetReady: boolean;
  packetCurrent: boolean;
  reasons: string[];
  requirements: CommitteeRequirement[];
};

export type CommitteeMember = {
  memberId: string;
  name: string;
  email: string;
  phone: string | null;
  isLeader: boolean;
  isRegionalBoardMember: boolean;
  isOpenBibleCredentialedMinister: boolean;
  isLocalOrApplicantChurch: boolean;
  additionalRoleLabel: string | null;
  qualificationNote: string | null;
  linkedUserId: string | null;
  status: string;
  addedVia: "staff" | "leader";
  createdAt: string;
  accessActive: boolean;
  accessExpiresAt: string | null;
};

export type CommitteeSummary = {
  committeeId: string;
  applicationId: string;
  status: "draft" | "ready" | "in_progress" | "completed" | "cancelled";
  packetId: string;
  packetVersion: number;
  packetStatus: "frozen" | "superseded";
  packetReady: boolean;
  createdAt: string;
  readyAt: string | null;
};

export type StaffCommitteeContext = {
  canManage: boolean;
  committee: CommitteeSummary | null;
  validation: CommitteeValidation | null;
  members: CommitteeMember[];
  latestReadyPacket: { packetId: string; version: number; createdAt: string } | null;
};

export type CommitteeAccess = {
  memberId: string;
  token: string;
  expiresAt: string;
  isLeader: boolean;
};

export type CreateCommitteeResult = {
  context: StaffCommitteeContext;
  leaderAccess: CommitteeAccess;
};

export type CommitteePortalContext = {
  member: { memberId: string; name: string; email: string; isLeader: boolean };
  committee: { committeeId: string; status: CommitteeSummary["status"]; packetVersion: number; packetStatus: string; readyAt: string | null };
  validation: CommitteeValidation;
  members: CommitteeMember[];
  packet: FrozenInterviewPacket | null;
  workspace: InterviewWorkspace | null;
  expiresAt: string;
};

export type CommitteeMemberInput = {
  name: string;
  email: string;
  phone?: string;
  isRegionalBoardMember: boolean;
  isOpenBibleCredentialedMinister: boolean;
  isLocalOrApplicantChurch: boolean;
  additionalRoleLabel?: string;
  qualificationNote?: string;
};

export function committeeAccessUrl(token: string) {
  return `${window.location.origin}/interview/committee#token=${encodeURIComponent(token)}`;
}

export async function getStaffInterviewCommittee(applicationId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_interview_committee", { p_application_id: applicationId });
  if (error) throw error;
  return data as StaffCommitteeContext;
}

export async function createStaffInterviewCommittee(applicationId: string, leader: CommitteeMemberInput) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("create_staff_interview_committee", {
    p_application_id: applicationId,
    p_leader_name: leader.name,
    p_leader_email: leader.email,
    p_leader_phone: leader.phone || null,
    p_is_regional_board_member: leader.isRegionalBoardMember,
    p_is_open_bible_credentialed_minister: leader.isOpenBibleCredentialedMinister,
    p_is_local_or_applicant_church: leader.isLocalOrApplicantChurch,
    p_qualification_note: leader.qualificationNote || null
  });
  if (error) throw error;
  return data as CreateCommitteeResult;
}

export async function refreshStaffInterviewCommitteePacket(applicationId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("refresh_staff_interview_committee_packet", { p_application_id: applicationId });
  if (error) throw error;
  return data as StaffCommitteeContext;
}

export async function issueStaffCommitteeAccess(applicationId: string, memberId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("issue_staff_interview_committee_access", { p_application_id: applicationId, p_member_id: memberId });
  if (error) throw error;
  return data as CommitteeAccess;
}

export async function revokeStaffCommitteeAccess(applicationId: string, memberId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("revoke_staff_interview_committee_access", { p_application_id: applicationId, p_member_id: memberId });
  if (error) throw error;
  return data as StaffCommitteeContext;
}

export async function markStaffCommitteeReady(applicationId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("mark_staff_interview_committee_ready", { p_application_id: applicationId });
  if (error) throw error;
  return data as StaffCommitteeContext;
}

export async function cancelStaffCommittee(applicationId: string, note?: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("cancel_staff_interview_committee", { p_application_id: applicationId, p_note: note || null });
  if (error) throw error;
  return data as StaffCommitteeContext;
}

async function committeePortalRequest<T>(body: Record<string, unknown>) {
  const response = await fetch("/api/interview-committee", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(data.error || "Could not load the interview committee."));
  return data as T;
}

export function getCommitteeTokenFromFragment() {
  const fragment = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash;
  return new URLSearchParams(fragment).get("token") || "";
}

export async function getCommitteePortalContext(token: string) {
  return committeePortalRequest<CommitteePortalContext>({ action: "context", token });
}

export async function addCommitteePortalMember(token: string, payload: CommitteeMemberInput) {
  return committeePortalRequest<CommitteePortalContext>({ action: "addMember", token, payload });
}

export async function updateCommitteePortalMember(token: string, memberId: string, payload: CommitteeMemberInput) {
  return committeePortalRequest<CommitteePortalContext>({ action: "updateMember", token, memberId, payload });
}

export async function removeCommitteePortalMember(token: string, memberId: string) {
  return committeePortalRequest<CommitteePortalContext>({ action: "removeMember", token, memberId });
}

export async function markCommitteePortalReady(token: string) {
  return committeePortalRequest<CommitteePortalContext>({ action: "markReady", token });
}

export async function issueCommitteePortalAccess(token: string, memberId: string) {
  return committeePortalRequest<CommitteeAccess>({ action: "issueAccess", token, memberId });
}

export async function openCommitteePortalDocument(token: string, storagePath: string) {
  const data = await committeePortalRequest<{ url: string }>({ action: "document", token, storagePath });
  if (!data.url) throw new Error("Could not create a secure document link.");
  window.open(data.url, "_blank", "noopener,noreferrer");
}
