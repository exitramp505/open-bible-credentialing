import ApplicantHome from "./ApplicantHome";
import LiveApplicantHome from "./LiveApplicantHome";
import { getSession } from "../lib/session";

export default function ApplicantPortal() {
  if (!import.meta.env.DEV) return <LiveApplicantHome />;
  const localSession = getSession();
  if (localSession) return <ApplicantHome />;
  return <LiveApplicantHome />;
}
