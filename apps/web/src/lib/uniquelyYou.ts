import {requireSupabase} from "./supabase";
export {discRank,validDiscRank,validateUniquelyYou} from "@shared/uniquely-you.js";

export type UniquelyYouAnswers = {
  discExpected: string;
  discSelf: string;
  primaryGifts: string;
  learned: string;
};
export type UniquelyYouRecord = UniquelyYouAnswers & {
  status: "draft" | "submitted";
  updatedAt: string | null;
  submittedAt: string | null;
};
export type StaffUniquelyYouRecord = UniquelyYouAnswers & {
  status: "not_submitted" | "submitted";
  submittedAt: string | null;
};

export const EMPTY_UNIQUELY_YOU_ANSWERS: UniquelyYouAnswers = {
  discExpected: "", discSelf: "", primaryGifts: "", learned: ""
};

function payload(answers: UniquelyYouAnswers) {
  return {
    p_disc_expected: answers.discExpected,
    p_disc_self: answers.discSelf,
    p_primary_gifts: answers.primaryGifts,
    p_learned: answers.learned
  };
}

export async function getApplicantUniquelyYou(): Promise<UniquelyYouRecord> {
  const {data,error} = await requireSupabase().rpc("current_applicant_uniquely_you");
  if(error) throw error;
  return data as UniquelyYouRecord;
}

export async function saveApplicantUniquelyYouDraft(answers: UniquelyYouAnswers) {
  const {error} = await requireSupabase().rpc("save_applicant_uniquely_you_draft",payload(answers));
  if(error) throw error;
}

export async function submitApplicantUniquelyYou(answers: UniquelyYouAnswers): Promise<UniquelyYouRecord> {
  const {data,error} = await requireSupabase().rpc("submit_applicant_uniquely_you",payload(answers));
  if(error) throw error;
  return data as UniquelyYouRecord;
}

export async function getStaffUniquelyYou(applicationId:string): Promise<StaffUniquelyYouRecord> {
  const {data,error} = await requireSupabase().rpc("current_staff_uniquely_you",{p_application_id:applicationId});
  if(error) throw error;
  return data as StaffUniquelyYouRecord;
}
