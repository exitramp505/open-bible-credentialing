import { requireSupabase } from "./supabase";

export type PathwayVersionSummary = {
  id: string;
  label: string;
  status: "draft" | "published" | "retired";
  changeNotes: string | null;
  publishedAt: string | null;
  createdAt: string;
};

export type PathwayStep = {
  id: string;
  key: string;
  title: string;
  description: string | null;
  ownerKind: string;
  stepType: string;
  requirementMode: string;
  sortOrder: number;
  enabled: boolean;
  completionRule: Record<string, unknown>;
  visibilityRule: Record<string, unknown>;
  config: Record<string, unknown>;
};

export type PathwaySection = {
  id: string;
  key: string;
  title: string;
  description: string | null;
  staffPhaseKey: string;
  sortOrder: number;
  enabled: boolean;
  steps: PathwayStep[];
};

export type PathwayBuilderData = {
  pathwayId: string;
  pathwayKey: string;
  pathwayName: string;
  versions: PathwayVersionSummary[];
  selectedVersion: PathwayVersionSummary & { sections: PathwaySection[] };
};

async function rpc<T>(name: string, args: Record<string, unknown> = {}) {
  const client = requireSupabase();
  const { data, error } = await client.rpc(name, args);
  if (error) throw error;
  return data as T;
}

export function getPathwayBuilder(versionId?: string | null) {
  return rpc<PathwayBuilderData>("current_pathway_builder", { p_version_id: versionId || null });
}

export function createPathwayDraft(input: { label: string; changeNotes?: string; sourceVersionId?: string | null }) {
  return rpc<string>("create_pathway_draft", {
    p_version_label: input.label,
    p_change_notes: input.changeNotes || null,
    p_source_version_id: input.sourceVersionId || null
  });
}

export function savePathwaySection(input: {
  versionId: string;
  sectionId?: string | null;
  title: string;
  description?: string;
  staffPhaseKey: string;
}) {
  return rpc<string>("save_pathway_section", {
    p_version_id: input.versionId,
    p_section_id: input.sectionId || null,
    p_title: input.title,
    p_description: input.description || null,
    p_staff_phase_key: input.staffPhaseKey
  });
}

export function savePathwayStep(input: {
  sectionId: string;
  stepId?: string | null;
  title: string;
  description?: string;
  ownerKind: string;
  stepType: string;
  requirementMode: string;
}) {
  return rpc<string>("save_pathway_step", {
    p_section_id: input.sectionId,
    p_step_id: input.stepId || null,
    p_title: input.title,
    p_description: input.description || null,
    p_owner_kind: input.ownerKind,
    p_step_type: input.stepType,
    p_requirement_mode: input.requirementMode
  });
}

export function movePathwayItem(kind: "section" | "step", id: string, direction: "up" | "down") {
  return rpc<null>("move_pathway_item", { p_kind: kind, p_id: id, p_direction: direction });
}

export function setPathwayItemEnabled(kind: "section" | "step", id: string, enabled: boolean) {
  return rpc<null>("set_pathway_item_enabled", { p_kind: kind, p_id: id, p_enabled: enabled });
}

export function publishPathwayVersion(versionId: string) {
  return rpc<null>("publish_pathway_version", { p_version_id: versionId });
}
