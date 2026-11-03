import {requireSupabase} from "./supabase";

export type LessonQuizQuestion={
  id:string;
  type:"multi_select"|"single_select"|"open_response";
  prompt:string;
  options?:Array<{id:string;label:string}>;
};
export type LessonQuizAnswers=Record<string,string|string[]>;
export type LessonQuiz={
  questions:LessonQuizQuestion[];
  answers:LessonQuizAnswers;
  passed:boolean;
};
export type LessonQuizResult={
  passed:boolean;
  alreadyComplete?:boolean;
  incorrect?:string[];
  missing?:string[];
};

/** Only sanitized questions and this applicant's own saved answers are returned. */
export async function getApplicantLessonQuiz(sectionKey:string,stepKey:string){
  const {data,error}=await requireSupabase().rpc("current_applicant_lesson_quiz",{
    p_section_key:sectionKey,p_step_key:stepKey
  });
  if(error)throw error;
  return (data||null) as LessonQuiz|null;
}

/** The server compares all objective answers to private keys and records
 * completion in the same transaction only after all answers pass. */
export async function submitApplicantLessonQuiz(sectionKey:string,stepKey:string,answers:LessonQuizAnswers){
  const {data,error}=await requireSupabase().rpc("submit_applicant_lesson_quiz",{
    p_section_key:sectionKey,p_step_key:stepKey,p_answers:answers
  });
  if(error)throw error;
  return data as LessonQuizResult;
}
