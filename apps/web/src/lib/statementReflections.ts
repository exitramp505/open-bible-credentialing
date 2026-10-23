import { requireSupabase } from "./supabase";
export type StatementReflection = {
  reflection: string;
  questions: string;
  updatedAt: string | null;
};
export type StaffStatementReflection = StatementReflection & {
  stepKey: string;
  title: string;
  complete: boolean;
};
export async function getApplicantStatementReflection(stepKey:string):Promise<StatementReflection>{
  const {data,error}=await requireSupabase().rpc("current_applicant_statement_reflection",{p_step_key:stepKey});
  if(error)throw error;
  return (data||{reflection:"",questions:"",updatedAt:null}) as StatementReflection;
}
export async function saveApplicantStatementReflection(stepKey:string,reflection:string,questions:string){
  const {data,error}=await requireSupabase().rpc("save_applicant_statement_reflection",{
    p_step_key:stepKey,p_reflection:reflection,p_questions:questions
  });
  if(error)throw error;
  return data as {saved:boolean;updatedAt:string};
}
export async function getStaffStatementReflections(applicationId:string):Promise<StaffStatementReflection[]>{
  const {data,error}=await requireSupabase().rpc("current_staff_statement_reflections",{p_application_id:applicationId});
  if(error)throw error;
  return (Array.isArray(data)?data:[]) as StaffStatementReflection[];
}
