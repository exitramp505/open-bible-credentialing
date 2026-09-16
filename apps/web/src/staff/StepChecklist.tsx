import { Fragment, ReactNode, useEffect, useMemo, useState } from "react";
import {
  HOLD_STATES,
  JOURNEY_STAGES,
  STATE_LABELS,
  itemsForJourneyStage,
  stageColumnFor,
  stageForHistoryAction
} from "@shared/pathway.js";

const LABELS = STATE_LABELS as Record<string, string>;
import type { HistoryEvent, LocalApplication, Requirement } from "../lib/store";
import { formatStamp } from "../lib/format";

function bandLabel(phase: string) {
  if (phase === "staff_pre") return "Intake";
  if (phase === "pathway") return "Pathway";
  return "Review";
}

const DONE = new Set(["complete", "waived", "not_applicable"]);

function statusWord(item: Requirement) {
  if (item.status === "complete") return "Complete";
  if (item.status === "waived") return "Waived";
  if (item.status === "not_applicable") return "N/A";
  if (item.status === "submitted") return "Submitted";
  if (item.status === "waiting_on_third_party") return "Waiting on them";
  if (item.status === "in_progress") return "In progress";
  return "Not started";
}

function ownerWord(item: Requirement) {
  if (item.owner === "staff") return "Staff";
  if (item.owner === "third_party") return "Waiting on them";
  return "Applicant";
}

function notesForStage(history: HistoryEvent[], columnId: string) {
  return history.filter((event) => event.note && stageForHistoryAction(event.action) === columnId);
}

function RequirementRow({
  item,
  manage,
  onMark
}: {
  item: Requirement;
  manage: boolean;
  onMark: (item: Requirement, status: string) => void;
}) {
  const done = DONE.has(item.status);
  const kind = done ? "complete" : item.status === "not_started" ? "todo" : "current";
  return (
    <div className={`journey-item ${kind}`}>
      <span className="step-check" aria-hidden="true">
        {done ? "✓" : item.status === "not_started" ? "○" : "●"}
      </span>
      <div>
        <strong>{item.label}</strong>
        <span className="muted">
          {statusWord(item)}
          {item.isRequired ? "" : " · optional"}
          {` · ${ownerWord(item)}`}
        </span>
      </div>
      {manage && (
        <div className="req-actions">
          {!done && (
            <button type="button" className="link" onClick={() => onMark(item, "complete")}>
              Mark complete
            </button>
          )}
          {item.status === "complete" && (
            <button type="button" className="link" onClick={() => onMark(item, "not_started")}>
              Reopen
            </button>
          )}
          {!item.isRequired && item.status !== "not_applicable" && (
            <button type="button" className="link" onClick={() => onMark(item, "not_applicable")}>
              N/A
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function StepChecklist({
  row,
  manage,
  onMark,
  stageWork,
  jumpTo,
  intakeForm,
  openIntakeForm
}: {
  row: LocalApplication;
  manage: boolean;
  onMark: (item: Requirement, status: string) => void;
  stageWork?: ReactNode;
  jumpTo?: { stage: string; token: number };
  intakeForm?: ReactNode;
  openIntakeForm?: boolean;
}) {
  const currentId = stageColumnFor(row);
  const visibleStages = useMemo(
    () =>
      JOURNEY_STAGES.filter((col) => {
        if (col.phase !== "pathway") return true;
        return itemsForJourneyStage(row.requirements, col.id).length > 0;
      }),
    [row.requirements]
  );
  const currentIndex = visibleStages.findIndex((col) => col.id === currentId);

  const stages = useMemo(
    () =>
      visibleStages.map((col, index) => {
        const items = itemsForJourneyStage(row.requirements, col.id);
        const unfinished = items.filter((item) => item.isRequired && !DONE.has(item.status)).length;
        const doneCount = items.filter((item) => DONE.has(item.status)).length;
        let kind: "complete" | "current" | "todo" | "attention" = "todo";
        if (row.workflowState === "credentialed" || (index < currentIndex && unfinished === 0)) {
          kind = "complete";
        } else if (index < currentIndex && unfinished > 0) {
          kind = "attention";
        } else if (index === currentIndex && !HOLD_STATES.includes(row.workflowState)) {
          kind = "current";
        } else if (index === currentIndex && HOLD_STATES.includes(row.workflowState)) {
          kind = "attention";
        }
        return { col, items, unfinished, doneCount, kind };
      }),
    [row, visibleStages, currentIndex]
  );

  const defaultOpen = useMemo(() => {
    const next: Record<string, boolean> = {};
    for (const stage of stages) {
      if (stage.kind === "current" || stage.kind === "attention") next[stage.col.id] = true;
    }
    return next;
  }, [stages]);

  const [open, setOpen] = useState<Record<string, boolean>>(defaultOpen);
  const [showAll, setShowAll] = useState(false);
  const [gaOpen, setGaOpen] = useState(false);

  useEffect(() => {
    if (!jumpTo?.token) return;
    const target = jumpTo.stage || currentId;
    setOpen((prev) => ({ ...prev, [target]: true }));
    if (target === "intake" && jumpTo.stage === "intake") setGaOpen(true);
    requestAnimationFrame(() => {
      document.getElementById(`journey-stage-${target}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }, [jumpTo, currentId]);

  useEffect(() => {
    if (openIntakeForm) {
      setOpen((prev) => ({ ...prev, intake: true }));
      setGaOpen(true);
    }
  }, [openIntakeForm]);

  return (
    <div>
      <div className="journey-toolbar">
        <button
          type="button"
          className="link"
          onClick={() => {
            if (showAll) {
              setShowAll(false);
              setOpen(defaultOpen);
            } else {
              setShowAll(true);
              setOpen(Object.fromEntries(visibleStages.map((col) => [col.id, true])));
            }
          }}
        >
          {showAll ? "Collapse finished steps" : "Show every step"}
        </button>
      </div>
      <ol className="journey">
        {stages.map(({ col, items, unfinished, doneCount, kind }, index) => {
          const expanded = open[col.id] ?? (kind === "current" || kind === "attention");
          const prevPhase = index > 0 ? stages[index - 1].col.phase : null;
          const stageLabel =
            kind === "complete"
              ? items.length
                ? `${doneCount}/${items.length} complete`
                : "Complete"
              : kind === "current"
                ? LABELS[row.workflowState]
                : kind === "attention"
                  ? unfinished
                    ? `${unfinished} still open`
                    : LABELS[row.workflowState] || "Needs attention"
                  : items.length
                    ? `${doneCount}/${items.length}`
                    : "Not started";
          const stageNotes = notesForStage(row.history, col.id);
          const copy = col.subtitle || col.copy;

          return (
            <Fragment key={col.id}>
              {col.phase !== prevPhase && (
                <li className="journey-band">
                  <span>{bandLabel(col.phase)}</span>
                  {col.phase === "staff_pre" && <span>Regional office</span>}
                  {col.phase === "pathway" && <span>Applicant work</span>}
                  {col.phase === "staff_post" && <span>Office & boards</span>}
                </li>
              )}
            <li
              id={`journey-stage-${col.id}`}
              className={`journey-stage ${kind} ${expanded ? "open" : ""}`}
            >
              <button
                type="button"
                className="journey-toggle"
                aria-expanded={expanded}
                onClick={() => setOpen((prev) => ({ ...prev, [col.id]: !expanded }))}
              >
                <span className="step-check">
                  {kind === "complete" ? "✓" : kind === "current" || kind === "attention" ? "●" : "○"}
                </span>
                <span className="journey-heading">
                  <span className="journey-title">{col.label}</span>
                  {col.owner ? <span className="journey-owner">{col.owner}</span> : null}
                </span>
                <span className={`step-status ${kind}`}>{stageLabel}</span>
              </button>

              {expanded && (
                <div className="journey-body">
                  {copy && <p className="muted journey-copy">{copy}</p>}
                  {col.id === "intake" && intakeForm && (
                    <details
                      className="ga-in-stage"
                      open={gaOpen}
                      onToggle={(event) => setGaOpen((event.target as HTMLDetailsElement).open)}
                    >
                      <summary>Getting Acquainted form</summary>
                      {intakeForm}
                    </details>
                  )}
                  {items.length === 0 && col.id !== "intake" && (
                    <p className="muted">
                      {col.id === "district"
                        ? "No extra checklist items — the work is the Getting Acquainted decision."
                        : col.id === "red"
                          ? "No extra checklist items — the work is the RED decision."
                          : col.id === "credentialed"
                            ? "Nothing left on the pathway."
                            : "No extra items on this step."}
                    </p>
                  )}
                  {items.map((item) => (
                    <RequirementRow key={item.key} item={item} manage={manage} onMark={onMark} />
                  ))}

                  {stageNotes.length > 0 && (
                    <div className="stage-notes">
                      <p className="label">Notes on this step</p>
                      <ul>
                        {stageNotes
                          .slice()
                          .reverse()
                          .map((event, index) => (
                            <li key={`${event.at}-${index}`}>
                              <div className="note-meta">
                                <span>{event.actor}</span>
                                <time dateTime={event.at}>{formatStamp(event.at)}</time>
                              </div>
                              <p>{event.note}</p>
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}

                  {(kind === "current" || kind === "attention") && stageWork}
                </div>
              )}
            </li>
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}
