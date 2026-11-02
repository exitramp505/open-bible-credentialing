import {requireSupabase} from "./supabase";

/** Private National Office record. No beneficiary data is copied to packets. */
export type LifeBeneficiary={
  priority:"primary"|"secondary";
  type:"person"|"organization";
  name:string;
  address:string;
  taxId:string;
};
export type LifeBenefitRecord={
  applicationId:string;
  applicantName:string;
  applicantEmail:string;
  status:"not_started"|"draft"|"submitted";
  beneficiaries:LifeBeneficiary[];
  signatureName:string|null;
  submittedAt:string|null;
  revision:number;
};

export function emptyBeneficiary(priority:"primary"|"secondary"="primary"):LifeBeneficiary{
  return {priority,type:"person",name:"",address:"",taxId:""};
}
export async function getApplicantLifeBenefit(){
  const {data,error}=await requireSupabase().rpc("current_applicant_life_benefit");
  if(error)throw error;
  return (data||null) as LifeBenefitRecord|null;
}
export async function saveApplicantLifeBenefit(
  beneficiaries:LifeBeneficiary[],signatureName:string,submit:boolean
){
  const {data,error}=await requireSupabase().rpc("save_applicant_life_benefit",{
    p_beneficiaries:beneficiaries,p_signature_name:signatureName,p_submit:submit
  });
  if(error)throw error;
  return data as LifeBenefitRecord;
}
export async function getNationalLifeBenefit(applicationId:string){
  const {data,error}=await requireSupabase().rpc("current_national_life_benefit",{
    p_application_id:applicationId
  });
  if(error)throw error;
  return data as LifeBenefitRecord;
}
