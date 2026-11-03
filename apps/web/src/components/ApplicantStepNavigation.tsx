import { useEffect, useId, useRef, useState } from "react";

/** Responsive navigation shared by applicant reading and assessment flows. */
export default function ApplicantStepNavigation({ label, items, current, onSelect, scrollCue = false }: {
  label: string;
  items: { key: string; title: string; complete?: boolean; status?: string; locked?: boolean }[];
  current: number;
  onSelect: (index: number) => void;
  scrollCue?: boolean;
}) {
  const selectId = useId();
  const listRef = useRef<HTMLOListElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);
  const [moreAbove, setMoreAbove] = useState(false);
  function measureScroll() {
    const list = listRef.current;
    if (!list) return;
    setMoreBelow(list.scrollHeight - list.scrollTop - list.clientHeight > 8);
    setMoreAbove(list.scrollTop > 8);
  }
  useEffect(() => {
    if (!scrollCue) return;
    measureScroll();
    window.addEventListener("resize", measureScroll);
    return () => window.removeEventListener("resize", measureScroll);
  }, [scrollCue, items.length]);
  useEffect(() => {
    if (!scrollCue) return;
    const currentItem = listRef.current?.querySelector('[aria-current="step"]');
    if (currentItem) currentItem.scrollIntoView({ block: "nearest" });
    measureScroll();
  }, [current, scrollCue]);
  return <nav className="applicant-step-nav" aria-label={label}>
    <label htmlFor={selectId}>{label}</label>
    <select id={selectId} value={current} onChange={(event) => onSelect(Number(event.target.value))}>
      {items.map((item, index) => <option key={item.key} value={index} disabled={item.locked}>{item.title}{item.locked?" · Locked":item.status ? " · " + item.status : item.complete ? " · Complete" : ""}</option>)}
    </select>
    <ol ref={listRef} onScroll={scrollCue ? measureScroll : undefined}>{items.map((item, index) => <li key={item.key}>
      <button type="button" className={item.complete ? "complete" : ""} disabled={item.locked} aria-current={current === index ? "step" : undefined} onClick={() => onSelect(index)}>
        <span aria-hidden="true">{item.complete ? "✓" : index + 1}</span>
        <span>{item.title}{(item.status || item.complete !== undefined) && <small>{item.locked ? "Complete previous lesson" : item.status || (item.complete ? "Complete" : "To complete")}</small>}</span>
      </button>
    </li>)}</ol>
    {scrollCue && <p className="applicant-step-scroll-cue" role="status">
      {moreBelow ? "↓ Scroll to see more topics" : moreAbove ? "↑ More topics above" : "All topics shown"}
    </p>}
  </nav>;
}
