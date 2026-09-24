import { requireSupabase } from "./supabase";

export type PathwayVersionSummary = {
  id: string;
  label: string;
  revisionNumber: number;
  status: "draft" | "published" | "retired";
  draftKind: "new_version" | "correction";
  sourceVersionId: string | null;
  changeNotes: string | null;
  publishedAt: string | null;
  createdAt: string;
};

export type PathwayBlockType =
  | "heading"
  | "paragraph"
  | "image"
  | "video"
  | "file"
  | "link"
  | "callout"
  | "checklist"
  | "acknowledgement";

export type PathwayContentBlock = {
  id: string;
  blockType: PathwayBlockType;
  content: Record<string, unknown>;
  sortOrder: number;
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
  blocks: PathwayContentBlock[];
  archivedBlocks: PathwayContentBlock[];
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

export type ArchivedPathwaySection = Omit<PathwaySection, "steps">;
export type ArchivedPathwayStep = Omit<PathwayStep, "blocks" | "archivedBlocks"> & {
  sectionId: string;
  sectionTitle: string;
};

export type PathwayBuilderData = {
  pathwayId: string;
  pathwayKey: string;
  pathwayName: string;
  versions: PathwayVersionSummary[];
  selectedVersion: PathwayVersionSummary & {
    sections: PathwaySection[];
    archivedSections: ArchivedPathwaySection[];
    archivedSteps: ArchivedPathwayStep[];
  };
};

export type PathwayHistoryEvent = {
  id: string;
  action: string;
  at: string;
  details: Record<string, unknown>;
  actorUserId: string | null;
  actorName: string;
  actorEmail: string | null;
};

export type PathwayValidationIssue = {
  code: string;
  severity: "blocker" | "warning";
  sectionId?: string;
  sectionTitle?: string;
  stepId?: string;
  stepTitle?: string;
  blockId?: string;
  message: string;
};

export type PathwayValidationResult = {
  versionId: string;
  ready: boolean;
  blockerCount: number;
  warningCount: number;
  blockers: PathwayValidationIssue[];
  warnings: PathwayValidationIssue[];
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

export function getPathwayBuilderHistory(versionId: string, limit = 100) {
  return rpc<PathwayHistoryEvent[]>("current_pathway_builder_history", {
    p_version_id: versionId,
    p_limit: limit
  });
}

export function getPathwayVersionValidation(versionId: string) {
  return rpc<PathwayValidationResult>("current_pathway_version_validation", {
    p_version_id: versionId
  });
}

export function createPathwayDraft(input: { label: string; changeNotes?: string; sourceVersionId?: string | null }) {
  return rpc<string>("create_pathway_draft", {
    p_version_label: input.label,
    p_change_notes: input.changeNotes || null,
    p_source_version_id: input.sourceVersionId || null
  });
}

export function createPathwayCorrectionDraft(sourceVersionId: string, changeNote: string) {
  return rpc<string>("create_pathway_correction_draft", {
    p_source_version_id: sourceVersionId,
    p_change_note: changeNote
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

export function savePathwayStepVisibilityRule(stepId: string, rule: Record<string, unknown>) {
  return rpc<null>("save_pathway_step_visibility_rule", {
    p_step_id: stepId,
    p_rule: rule
  });
}

export function savePathwayStepAction(stepId: string, input: { nativeRoute?: string | null; externalUrl?: string | null }) {
  return rpc<null>("save_pathway_step_action", {
    p_step_id: stepId,
    p_native_route: input.nativeRoute || null,
    p_external_url: input.externalUrl || null
  });
}

export function savePathwayStepSpecialAction(stepId: string, actionKind?: string | null) {
  return rpc<null>("save_pathway_step_special_action", {
    p_step_id: stepId,
    p_action_kind: actionKind || null
  });
}

export function movePathwayItem(kind: "section" | "step", id: string, direction: "up" | "down") {
  return rpc<null>("move_pathway_item", { p_kind: kind, p_id: id, p_direction: direction });
}

export function reorderPathwaySections(versionId: string, sectionIds: string[]) {
  return rpc<null>("reorder_pathway_sections", {
    p_version_id: versionId,
    p_section_ids: sectionIds
  });
}

export function reorderPathwaySteps(sectionId: string, stepIds: string[]) {
  return rpc<null>("reorder_pathway_steps", {
    p_section_id: sectionId,
    p_step_ids: stepIds
  });
}

export function setPathwayItemEnabled(kind: "section" | "step", id: string, enabled: boolean) {
  return rpc<null>("set_pathway_item_enabled", { p_kind: kind, p_id: id, p_enabled: enabled });
}

export function archivePathwayItem(kind: "section" | "step", id: string) {
  return rpc<null>("archive_pathway_item", { p_kind: kind, p_id: id });
}

export function restorePathwayItem(kind: "section" | "step", id: string) {
  return rpc<null>("restore_pathway_item", { p_kind: kind, p_id: id });
}

export function deleteArchivedPathwayItem(kind: "section" | "step", id: string) {
  return rpc<null>("delete_archived_pathway_item", { p_kind: kind, p_id: id });
}

export function savePathwayBlock(input: {
  stepId: string;
  blockId?: string | null;
  blockType: PathwayBlockType;
  content: Record<string, unknown>;
}) {
  return rpc<string>("save_pathway_block", {
    p_step_id: input.stepId,
    p_block_id: input.blockId || null,
    p_block_type: input.blockType,
    p_content: input.content
  });
}

export function movePathwayBlock(blockId: string, direction: "up" | "down") {
  return rpc<null>("move_pathway_block", { p_block_id: blockId, p_direction: direction });
}

export function archivePathwayBlock(blockId: string) {
  return rpc<null>("archive_pathway_block", { p_block_id: blockId });
}

export function restorePathwayBlock(blockId: string) {
  return rpc<null>("restore_pathway_block", { p_block_id: blockId });
}

export function deleteArchivedPathwayBlock(blockId: string) {
  return rpc<null>("delete_archived_pathway_block", { p_block_id: blockId });
}

export function publishPathwayVersion(versionId: string) {
  return rpc<null>("publish_pathway_version", { p_version_id: versionId });
}
