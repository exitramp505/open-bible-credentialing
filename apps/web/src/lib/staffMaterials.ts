import { requireSupabase } from "./supabase";

export type StaffUpload = {
  storagePath: string;
  fileName: string;
  kind: string;
  uploadedAt: string | null;
  sizeBytes: string | null;
};
export type StaffApplicantMaterials = {
  applicationStatus: string;
  applicationSubmittedAt: string | null;
  applicationAnswers: Record<string,unknown>;
  documents: StaffUpload[];
};

/** The SQL RPC refuses users without scoped staff access to this application. */
export async function getStaffApplicantMaterials(applicationId: string): Promise<StaffApplicantMaterials | null> {
  const {data,error}=await requireSupabase().rpc("current_staff_applicant_materials",{p_application_id:applicationId});
  if(error)throw error;
  return (data||null) as StaffApplicantMaterials|null;
}
/** Signed URLs are created only after the storage RLS policy authorizes staff.
 * They expire in two minutes; the private bucket is never made public. */
export async function getStaffUploadDownloadUrl(storagePath: string) {
  const {data,error}=await requireSupabase().storage.from("credentialing-uploads").createSignedUrl(storagePath,120,{download:true});
  if(error || !data?.signedUrl) throw error || new Error("This document is not available to your staff role.");
  return data.signedUrl;
}


/** Identical staff/RLS permissions as Download, but without the download flag.
 * Supabase serves images/PDFs inline; the URL is valid for only 2 minutes. */
export async function getStaffUploadPreviewUrl(storagePath: string) {
  const {data,error}=await requireSupabase().storage
    .from("credentialing-uploads").createSignedUrl(storagePath,120);
  if(error || !data?.signedUrl) throw error || new Error("This document is not available to your staff role.");
  return data.signedUrl;
}
