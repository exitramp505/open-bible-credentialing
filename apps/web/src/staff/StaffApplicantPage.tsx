import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { getLiveStaffContext } from "../lib/references";
import InterviewCommitteePanel from "./InterviewCommitteePanel";
import InterviewPacketPanel from "./InterviewPacketPanel";
import InterviewWorkspacePanel from "./InterviewWorkspacePanel";
import LiveStaffApplicant from "./LiveStaffApplicant";
import SitWaiverPanel from "./SitWaiverPanel";

export default function StaffApplicantPage() {
  const { id = "" } = useParams();
  const [canDecide, setCanDecide] = useState(false);

  useEffect(() => {
    let current = true;
    void getLiveStaffContext().then((staff) => {
      if (!current || !staff) return;
      const roles = new Set(staff.roles.map((item) => item.role));
      setCanDecide(roles.has("red"));
    }).catch(() => undefined);
    return () => { current = false; };
  }, []);

  return <>
    <LiveStaffApplicant />
    {id && <div className="wrap wide" style={{ paddingTop: 0 }}>
      <InterviewPacketPanel applicationId={id} />
      <InterviewCommitteePanel applicationId={id} />
      <InterviewWorkspacePanel applicationId={id} />
      <SitWaiverPanel applicationId={id} canDecide={canDecide} />
    </div>}
  </>;
}
