import { requireSupabase } from "./supabase";

export type StaffApplicantNote = {
  id: string;
  stageKey: string | null;
  body: string;
  at: string;
  actor: string;
  fromWorkflow: boolean;
};

export async function getStaffApplicantNotes(applicationId: string) {
  const client=requireSupabase();
  const {data,error}=await client.rpc("current_staff_applicant_notes",{p_application_id:applicationId});
  if (error) throw error;
  return (Array.isArray(data)?data:[]) as StaffApplicantNote[];
}

export async function addStaffApplicantNote(applicationId:string,body:string,stageKey?:string|null) {
  const client=requireSupabase();
  const {data,error}=await client.rpc("add_staff_applicant_note",{
    p_application_id:applicationId,
    p_body:body,
    p_stage_key:stageKey || null
  });
  if (error) throw error;
  return (Array.isArray(data)?data:[]) as StaffApplicantNote[];
}
