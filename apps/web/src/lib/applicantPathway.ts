import { canApplicantCompleteLearningStep } from "@shared/pathway-navigation.js";
import { requireSupabase } from "./supabase";

export type ApplicantPathwayBlock = {
  id: string;
  blockType: "heading" | "paragraph" | "image" | "video" | "file" | "link" | "callout" | "checklist" | "acknowledgement";
  content: Record<string, unknown>;
  sortOrder: number;
};

export type ApplicantPathwayStep = {
  stepKey: string;
  title: string;
  description: string | null;
  stepType: string;
  ownerKind: string;
  nativeRoute: string | null;
  externalUrl: string | null;
  complete: boolean;
  blocks: ApplicantPathwayBlock[];
};

export type ApplicantPathwaySection = {
  sectionKey: string;
  title: string;
  description: string | null;
  steps: ApplicantPathwayStep[];
};

export type ApplicantPathway = {
  applicationId: string;
  sections: ApplicantPathwaySection[];
};

export async function getApplicantPathway() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_applicant_pathway");
  if (error) throw error;
  return (data || null) as ApplicantPathway | null;
}

export async function completeApplicantPathwayStep(sectionKey: string, stepKey: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc("complete_applicant_pathway_step", {
    p_section_key: sectionKey,
    p_step_key: stepKey
  });
  if (error) throw error;
  return data as { applicationId: string; sectionKey: string; stepKey: string; complete: true };
}

export function applicantStepPath(sectionKey: string, stepKey: string) {
  return `/me/pathway/${encodeURIComponent(sectionKey)}/${encodeURIComponent(stepKey)}`;
}

export function isNativeLearningStep(step: ApplicantPathwayStep) {
  return step.blocks.length > 0 || Boolean(step.externalUrl);
}

export function canManuallyCompletePathwayStep(step: ApplicantPathwayStep) {
  return canApplicantCompleteLearningStep(step);
}

export function pathwayStepActionLabel(step: ApplicantPathwayStep) {
  if (step.stepType === "form") return "Open form";
  if (step.stepType === "assessment") return "Open assessment";
  if (step.stepType === "payment") return "Open payment";
  if (step.stepType === "upload") return "Open upload";
  return "Open resource";
}
