import {useParams,Link} from "react-router-dom";
import DRReviewPanel from "./DRReviewPanel";
export default function DRAssignedPage(){
  const {caseId}=useParams();
  if(!caseId)return <p className="errors">D&R assignment not found.</p>;
  return <div className="wrap">
    <p className="eyebrow">Open Bible · Confidential credentialing</p>
    <h1>Assigned D&R interview</h1>
    <p className="muted">Only the assigned interviewer and authorized credentialing staff can view or complete this form.</p>
    <DRReviewPanel applicationId={null} caseId={caseId} mode="interview"/>
    <p className="muted"><Link to="/staff">Return to credentialing</Link></p>
  </div>;
}
