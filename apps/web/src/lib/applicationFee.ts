import { requireSupabase } from "./supabase";

export type ApplicationFeeStatus = {
  status: "not_reported" | "reported" | "verified" | "needs_follow_up";
  reportedAt: string | null;
  verifiedAt: string | null;
  staffNote: string | null;
};

const normalize = (value:unknown):ApplicationFeeStatus => {
  const row = (value&&typeof value==="object"&&!Array.isArray(value)?value:{}) as Partial<ApplicationFeeStatus>;
  const status = ["not_reported","reported","verified","needs_follow_up"].includes(row.status||"")
    ? row.status! : "not_reported";
  return {status,reportedAt:row.reportedAt||null,verifiedAt:row.verifiedAt||null,staffNote:row.staffNote||null};
};

export async function getApplicantApplicationFeeStatus():Promise<ApplicationFeeStatus> {
  const {data,error}=await requireSupabase().rpc("current_applicant_fee_status");
  if(error)throw error;
  return normalize(data);
}

export async function reportApplicantApplicationFeePayment():Promise<ApplicationFeeStatus> {
  const {data,error}=await requireSupabase().rpc("report_applicant_fee_payment");
  if(error)throw error;
  // Response only carries status; refresh to show updated timestamps.
  if(!data)return getApplicantApplicationFeeStatus();
  return getApplicantApplicationFeeStatus();
}

export async function getStaffApplicationFeeStatus(applicationId:string):Promise<ApplicationFeeStatus> {
  const {data,error}=await requireSupabase().rpc("current_staff_fee_status",{p_application_id:applicationId});
  if(error)throw error;
  return normalize(data);
}

export async function reviewStaffApplicationFee(applicationId:string,action:"verify"|"needs_follow_up",note:string):Promise<ApplicationFeeStatus> {
  const {error}=await requireSupabase().rpc("staff_review_application_fee",{
    p_application_id:applicationId,p_action:action,p_note:note.trim()||null
  });
  if(error)throw error;
  return getStaffApplicationFeeStatus(applicationId);
}
