import type { ReactNode } from "react";

export default function ApplicantFeedback({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={error ? "errors" : "ok"} role={error ? "alert" : "status"}>{children}</div>;
}
