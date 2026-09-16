import { HOLD_STATES, PIPELINE_COLUMNS, columnForState } from "@shared/pathway.js";

export default function PipelineBar({ state }: { state: string }) {
  if (HOLD_STATES.includes(state)) {
    return <div className="pipeline-bar hold">{state.replaceAll("_", " ")}</div>;
  }
  const current = columnForState(state);
  const idx = PIPELINE_COLUMNS.findIndex((col) => col.id === current);
  return (
    <ol className="pipeline-bar" aria-label="Pipeline position">
      {PIPELINE_COLUMNS.map((col, i) => (
        <li
          key={col.id}
          className={i < idx ? "done" : i === idx ? "now" : "todo"}
          title={col.label}
        >
          <span className="dot" />
          <span className="plabel">{col.label}</span>
        </li>
      ))}
    </ol>
  );
}
