import type { ReactNode } from "react";
import "../staff/staff-form-review.css";

export function readableLabel(key: string) {
  return key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/\b\w/g, (part) => part.toUpperCase());
}
export function responseText(value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value === null || value === undefined || value === "") return "Not provided";
  if (typeof value === "string" && /^[a-z]+(?:_[a-z]+)+$/.test(value)) return readableLabel(value);
  return String(value);
}
export function hasResponse(value: unknown): boolean {
  return value !== null && value !== undefined && value !== "" && !(Array.isArray(value) && value.length === 0);
}
function Value({value,label=""}: {value: unknown;label?:string}): ReactNode {
  if (Array.isArray(value)) return <div className="staff-response-entries">
    {value.map((item,index)=><div className="staff-response-entry" key={index}>
      {typeof item === "object" && item !== null
        ? Object.entries(item).filter(([,v])=>hasResponse(v)).map(([key,v])=><div key={key}><strong>{readableLabel(key)}</strong><Value value={v} label={readableLabel(key)}/></div>)
        : <Value value={item} label={label}/>}
    </div>)}
  </div>;
  if (value && typeof value === "object") return <div className="staff-response-entries">
    {Object.entries(value).filter(([,v])=>hasResponse(v)).map(([key,v])=><div className="staff-response-entry" key={key}>
      <strong>{readableLabel(key)}</strong><Value value={v} label={readableLabel(key)}/>
    </div>)}
  </div>;
  const text = responseText(value);
  if (typeof value === "string" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return <a href={"mailto:"+value}>{text}</a>;
  if (/\b(phone|mobile|telephone|fax)\b/i.test(label) && typeof value === "string" && /^(?:\+?\d[\d\s\-().]{7,})$/.test(value)) return <a href={"tel:"+value.replace(/[^\d+]/g,"")}>{text}</a>;
  return <span>{text}</span>;
}
export function ResponseField({label,value}: {label:string;value:unknown}) {
  if (!hasResponse(value)) return null;
  const wide=typeof value === "object" || String(value).length > 95;
  return <div className={"staff-response-field"+(wide?" wide":"")}>
    <dt>{label}</dt><dd><Value value={value} label={label}/></dd>
  </div>;
}
export function ResponseSection({title,children}: {title:string;children:ReactNode}) {
  return <section className="staff-response-section">
    <h3>{title}</h3><dl className="staff-response-grid">{children}</dl>
  </section>;
}
export function StaffResponseView({title,meta,children}: {title:string;meta?:string|null;children:ReactNode}) {
  return <div className="staff-form-review">
    <header className="staff-form-review-head"><strong>{title}</strong>{meta&&<span>{meta}</span>}</header>
    {children}
  </div>;
}
