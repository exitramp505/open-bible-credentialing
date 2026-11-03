import {formatStamp} from "../lib/format";
import {useEffect,useState} from "react";
import {getNationalLifeBenefit,type LifeBenefitRecord} from "../lib/lifeBenefit";

/** National Office-only viewer. Kept out of regional applicant workspaces. */
export default function NationalBeneficiaryPanel({applicationId}:{applicationId:string}){
  const [record,setRecord]=useState<LifeBenefitRecord|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [revealed,setRevealed]=useState<Record<number,boolean>>({});
  async function refresh(){
    try{setRecord(await getNationalLifeBenefit(applicationId));setError("");}
    catch(err){setError(err instanceof Error?err.message:"Unable to open this National record.");}
    finally{setLoading(false);}
  }
  useEffect(()=>{let mounted=true;void getNationalLifeBenefit(applicationId)
    .then(value=>{if(mounted)setRecord(value);})
    .catch(err=>{if(mounted)setError(err instanceof Error?err.message:"Cannot access this National record.");})
    .finally(()=>{if(mounted)setLoading(false);});
    return()=>{mounted=false;};
  },[applicationId]);
  if(loading)return <p className="muted">Loading National beneficiary record…</p>;
  if(error)return <div className="errors" role="alert">{error}</div>;
  if(!record)return null;
  return <div className="national-private-form">
    <div className="req-row"><span>Life Benefit Plan</span>
      <strong>{record.status==="submitted"?"Received by National":record.status==="draft"?"Applicant draft":"Not submitted"}</strong>
    </div>
    {record.status==="submitted"&&<>
      <p className="muted">Submitted {record.submittedAt?formatStamp(record.submittedAt):""} · Revision {record.revision}</p>
      <p><strong>Applicant signature:</strong> {record.signatureName}</p>
      {record.beneficiaries.map((beneficiary,index)=><div className="national-beneficiary-entry" key={index}>
        <strong>{beneficiary.priority==="primary"?"Primary":"Secondary"} beneficiary {index+1}</strong>
        <p>{beneficiary.name} · {beneficiary.type==="person"?"Person":"Organization"}</p>
        <p className="prewrap">{beneficiary.address}</p>
        <div className="national-beneficiary-private-id">
          <span>SSN/TIN: {revealed[index]?beneficiary.taxId||"Not provided":"••••••••"}</span>
          <button className="link" type="button"
            onClick={()=>setRevealed(current=>({...current,[index]:!current[index]}))}>
            {revealed[index]?"Hide":"Show"}
          </button>
        </div>
      </div>)}
    </>}
    {record.status!=="submitted"&&<p className="muted">The applicant completes this confidential designation in their own pathway. It does not appear in regional packets.</p>}
    <button type="button" className="link" onClick={()=>void refresh()}>Refresh National record</button>
  </div>;
}
