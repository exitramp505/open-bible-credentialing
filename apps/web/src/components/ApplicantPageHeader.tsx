import type { ReactNode } from "react";
import { Link } from "react-router-dom";

/** One quiet identity and return path across applicant tasks. */
export default function ApplicantPageHeader({ title, eyebrow, children, back = true }: {
  title: ReactNode; eyebrow?: ReactNode; children?: ReactNode; back?: boolean;
}) {
  return <header className="page-header applicant-page-header">
    {back && <Link className="back-link" to="/me">← My pathway</Link>}
    {eyebrow && <p className="eyebrow">{eyebrow}</p>}
    <h1>{title}</h1>
    {children && <div className="applicant-page-intro">{children}</div>}
  </header>;
}
