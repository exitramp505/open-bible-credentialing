import ApplicantHome from "./ApplicantHome";
import LiveApplicantHome from "./LiveApplicantHome";
import { getSession } from "../lib/session";

export default function ApplicantPortal() {
  const localSession = getSession();
  if (localSession) return <ApplicantHome />;
  return <LiveApplicantHome />;
}
