import { useId } from "react";

/** Responsive navigation shared by applicant reading and assessment flows. */
export default function ApplicantStepNavigation({ label, items, current, onSelect }: {
  label: string;
  items: { key: string; title: string; complete?: boolean }[];
  current: number;
  onSelect: (index: number) => void;
}) {
  const selectId = useId();
  return <nav className="applicant-step-nav" aria-label={label}>
    <label htmlFor={selectId}>{label}</label>
    <select id={selectId} value={current} onChange={(event) => onSelect(Number(event.target.value))}>
      {items.map((item, index) => <option key={item.key} value={index}>{item.title}{item.complete ? " · Complete" : ""}</option>)}
    </select>
    <ol>{items.map((item, index) => <li key={item.key}>
      <button type="button" className={item.complete ? "complete" : ""} aria-current={current === index ? "step" : undefined} onClick={() => onSelect(index)}>
        <span aria-hidden="true">{item.complete ? "✓" : index + 1}</span>
        <span>{item.title}{item.complete !== undefined && <small>{item.complete ? "Complete" : "To complete"}</small>}</span>
      </button>
    </li>)}</ol>
  </nav>;
}
