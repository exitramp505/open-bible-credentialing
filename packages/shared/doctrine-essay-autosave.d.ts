export type EssayDraft = {
  score: number | null;
  graderNote: string;
  doctrinalConcern: boolean;
  concernNote?: string;
};
export type EssaySaveStatus = "pending" | "saving" | "saved" | "error" | "needs-score";
export declare function createDoctrineEssayAutosaver(options: {
  save: (questionId: string, draft: EssayDraft) => Promise<unknown>;
  onStatus?: (questionId: string, status: EssaySaveStatus, message?: string) => void;
  delayMs?: number;
}): {
  initialize: (id: string, draft: EssayDraft) => void;
  update: (id: string, draft: EssayDraft, immediate?: boolean) => void;
  flush: (id: string) => Promise<void>;
  flushAll: () => Promise<void>;
  hasUnsavedChanges: () => boolean;
};
