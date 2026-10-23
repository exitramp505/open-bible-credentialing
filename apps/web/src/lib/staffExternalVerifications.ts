import {requireSupabase} from "./supabase";

export type StaffExternalStatus="verified"|"needs_follow_up"|"not_required"|"unverified";
export type StaffExternalVerification={
  key:string;
  status:StaffExternalStatus;
  note:string;
  recordedAt:string;
  recordedBy:string;
};

export async function getStaffExternalVerifications(applicationId:string) {
  const {data,error}=await requireSupabase().rpc("current_staff_external_verifications",{p_application_id:applicationId});
  if(error)throw error;
  return (Array.isArray(data)?data:[]) as StaffExternalVerification[];
}

export async function saveStaffExternalVerification(
  applicationId:string,key:string,status:StaffExternalStatus,note:string
){
  const {data,error}=await requireSupabase().rpc("staff_record_external_verification",{
    p_application_id:applicationId,p_requirement_key:key,p_status:status,p_note:note
  });
  if(error)throw error;
  return data;
}
