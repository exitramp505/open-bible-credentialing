import { requireSupabase } from "./supabase";

export type PacketReadinessItem = {
  key: string;
  label: string;
  complete: boolean;
  blocking: boolean;
  tracked?: boolean;
  note?: string;
};

export type PacketDocument = {
  kind: string;
  filename: string;
  storagePath: string;
  createdAt: string | null;
  updatedAt: string | null;
};

export type InterviewPacketSnapshot = {
  packetType: "pre_interview";
  confidentiality: string;
  generatedAt: string;
  readyForInterview: boolean;
  readiness: PacketReadinessItem[];
  applicant: Record<string, unknown>;
  gettingAcquainted: Record<string, unknown>;
  credentialApplication: Record<string, unknown>;
  documents: PacketDocument[];
  references: Array<Record<string, unknown>>;
  doctrine: Record<string, unknown>;
  backgroundCheck: Record<string, unknown>;
  divorceRemarriage: Array<Record<string, unknown>>;
  sitWaiver: Record<string, unknown>;
  interviewPreparation: {
    instructions?: string;
    focusAreas?: string[];
    committeeNotes?: string;
  };
  privacy: {
    excluded?: string[];
    reason?: string;
  };
};

export type InterviewPacketHistory = {
  packetId: string;
  packetType: "pre_interview";
  version: number;
  status: "frozen" | "superseded";
  ready: boolean;
  createdAt: string;
  createdBy: string | null;
};

export type InterviewPacketBuilderContext = {
  canBuild: boolean;
  preview: InterviewPacketSnapshot;
  history: InterviewPacketHistory[];
};

export type FrozenInterviewPacket = {
  packetId: string;
  applicationId: string;
  packetType: "pre_interview";
  version: number;
  status: "frozen" | "superseded";
  ready: boolean;
  createdAt: string;
  snapshot: InterviewPacketSnapshot;
};

export async function getStaffInterviewPacketBuilder(applicationId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_interview_packet_builder", {
    p_application_id: applicationId
  });
  if (error) throw error;
  return (data || null) as InterviewPacketBuilderContext | null;
}

export async function buildStaffInterviewPacket(applicationId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("build_staff_interview_packet", {
    p_application_id: applicationId
  });
  if (error) throw error;
  return data as FrozenInterviewPacket;
}

export async function getStaffInterviewPacket(packetId: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_staff_interview_packet", {
    p_packet_id: packetId
  });
  if (error) throw error;
  return (data || null) as FrozenInterviewPacket | null;
}

export async function openPacketDocument(storagePath: string) {
  const client = requireSupabase();
  const { data, error } = await client.storage
    .from("credentialing-uploads")
    .createSignedUrl(storagePath, 10 * 60);
  if (error) throw error;
  if (!data?.signedUrl) throw new Error("Could not create a secure document link.");
  window.open(data.signedUrl, "_blank", "noopener,noreferrer");
}


/** Only a regional staff packet builder can delete unused versions.
 * The database enforces permissions, foreign-key protection and audit logs. */
export async function deleteStaffInterviewPacket(packetId: string) {
  const {data,error}=await requireSupabase().rpc("delete_staff_interview_packet",{p_packet_id:packetId});
  if(error)throw error;
  if(!data?.deleted)throw new Error("The packet could not be removed.");
  return data as {deleted:boolean;version:number};
}
