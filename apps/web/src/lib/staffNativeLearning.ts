import {requireSupabase} from "./supabase";

export type StaffOrientationWrittenAnswer={
  question:string;
  answer:string;
};
export type StaffNativeLesson={
  stepKey:string;
  title:string;
  complete:boolean;
  completedAt:string|null;
  writtenAnswers:StaffOrientationWrittenAnswer[];
};
export type StaffNativeLearningSection={
  sectionKey:string;
  completed:number;
  total:number;
  lessons?:StaffNativeLesson[];
};

/** Role-scoped RPC; uses the application's assigned pathway version and
 * recorded applicant completions, never a self-reported staff checkbox. */
export async function getStaffNativeLearningProgress(applicationId:string){
  const client=requireSupabase();
  const {data,error}=await client.rpc("current_staff_applicant_learning_progress",{
    p_application_id:applicationId
  });
  if(error)throw error;
  return (Array.isArray(data)?data:[]) as StaffNativeLearningSection[];
}
