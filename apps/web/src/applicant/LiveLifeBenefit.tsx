import {useEffect,useState,type FormEvent} from "react";
import {Link,Navigate} from "react-router-dom";
import ApplicantPageHeader from "../components/ApplicantPageHeader";
import ApplicantFeedback from "../components/ApplicantFeedback";
import {getLiveApplicantContext,getLiveAuthSession,type LiveApplicantContext} from "../lib/liveApplicant";
import {emptyBeneficiary,getApplicantLifeBenefit,saveApplicantLifeBenefit,type LifeBeneficiary,type LifeBenefitRecord} from "../lib/lifeBenefit";

export default function LiveLifeBenefit(){
  const [signedIn,setSignedIn]=useState(true);
  const [loading,setLoading]=useState(true);
  const [applicant,setApplicant]=useState<LiveApplicantContext|null>(null);
  const [record,setRecord]=useState<LifeBenefitRecord|null>(null);
  const [beneficiaries,setBeneficiaries]=useState<LifeBeneficiary[]>([emptyBeneficiary()]);
  const [signature,setSignature]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [showIds,setShowIds]=useState<Record<number,boolean>>({});

  useEffect(()=>{
    let active=true;
    void (async()=>{
      try{
        if(!await getLiveAuthSession()){if(active)setSignedIn(false);return;}
        const context=await getLiveApplicantContext();
        if(!active)return;
        setApplicant(context);
        const next=await getApplicantLifeBenefit();
        if(!active)return;
        setRecord(next);
        setBeneficiaries(next?.beneficiaries?.length?next.beneficiaries:[emptyBeneficiary()]);
        setSignature(next?.signatureName||"");
      }catch(err){if(active)setError(err instanceof Error?err.message:"Could not load this National form.");}
      finally{if(active)setLoading(false);}
    })();
    return()=>{active=false;};
  },[]);
  function update(index:number,key:keyof LifeBeneficiary,value:string){
    setBeneficiaries(current=>current.map((row,i)=>i===index?{...row,[key]:value}:row));
    setNotice("");setError("");
  }
  function add(priority:"primary"|"secondary"){
    if(beneficiaries.length>=6)return;
    setBeneficiaries(current=>[...current,emptyBeneficiary(priority)]);
  }
  async function save(submit:boolean){
    if(busy)return;
    if(submit&&(!beneficiaries.some(b=>b.priority==="primary"&&b.name.trim()&&b.address.trim())||!signature.trim())){
      setError("Enter a primary beneficiary with mailing address and sign the designation before submitting.");
      return;
    }
    setBusy(true);setError("");setNotice("");
    try{
      const next=await saveApplicantLifeBenefit(beneficiaries,signature,submit);
      setRecord(next);
      setNotice(submit?"Beneficiary designation securely submitted to the National Office.":"Your private draft has been saved.");
    }catch(err){setError(err instanceof Error?err.message:"Unable to save this designation. Please try again.");}
    finally{setBusy(false);}
  }
  function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();void save(true);}
  if(!signedIn)return <Navigate to="/login" replace/>;
  if(loading)return <div className="wrap page-shell page-form"><p className="muted">Loading your National form…</p></div>;
  if(!applicant)return <div className="wrap page-shell page-form"><h1>Life Benefit Plan</h1><div className="errors">{error||"Your credentialing file is unavailable."}</div></div>;
  if(applicant.applicationFormStatus!=="submitted")return <div className="wrap page-shell page-form">
    <h1>Life Benefit Plan</h1><p>Submit your ministerial application before completing the beneficiary designation.</p>
    <Link to="/me/application">Open ministerial application</Link>
  </div>;
  return <div className="wrap page-shell page-form">
    <ApplicantPageHeader eyebrow={<>National Office · Confidential</>} title={<>Life Benefit Plan Beneficiary Designation</>}>
      <p className="lede">Open Bible's Life Benefit Plan provides a $1,500 death benefit to designated beneficiaries. A beneficiary may be a person, church, organization or department. If no designated beneficiary survives, the benefit is payable to the estate as described in the plan.</p>
    </ApplicantPageHeader>
    <p className="muted">This form stays in the National Office record. It is not included in your regional credentialing packet or shared with regional reviewers. Distributions may be taxable depending on the beneficiary.</p>
    {record?.status==="submitted"&&<div className="ok" role="status">
      Submitted to National on {new Date(record.submittedAt||"").toLocaleDateString()}. You can update beneficiaries and resubmit at any time.
    </div>}
    {error&&<ApplicantFeedback error>{error}</ApplicantFeedback>}
    {notice&&<ApplicantFeedback>{notice}</ApplicantFeedback>}
    <form onSubmit={submit} className="page-section-stack">
      <section className="card">
        <h2>Beneficiaries</h2>
        <p className="muted">Add at least one primary beneficiary. Secondary beneficiaries receive the benefit if none of the primary beneficiaries can receive it.</p>
        {beneficiaries.map((b,i)=><fieldset key={i} className="national-beneficiary-entry">
          <legend>{b.priority==="primary"?"Primary":"Secondary"} beneficiary {i+1}</legend>
          <label>Beneficiary type<select value={b.type}
            onChange={e=>update(i,"type",e.target.value)} disabled={busy}>
            <option value="person">Person</option><option value="organization">Church or organization</option>
          </select></label>
          <label>{b.type==="organization"?"Organization name":"Full legal name"}
            <input value={b.name} maxLength={200} onChange={e=>update(i,"name",e.target.value)} disabled={busy}
              required aria-label={"Beneficiary "+(i+1)+" name"}/>
          </label>
          <label>Mailing address
            <textarea rows={2} maxLength={500} value={b.address} onChange={e=>update(i,"address",e.target.value)}
              disabled={busy} required/>
          </label>
          <label>{b.type==="person"?"Social Security number":"Tax identification number (TIN)"}
            <input type={showIds[i]?"text":"password"} value={b.taxId||""}
              autoComplete="off" maxLength={25} disabled={busy}
              onChange={e=>update(i,"taxId",e.target.value)}
              placeholder="National Office use only"/>
          </label>
          <button type="button" className="link" onClick={()=>setShowIds(current=>({...current,[i]:!current[i]}))}>
            {showIds[i]?"Hide identification number":"Show identification number"}
          </button>
          {beneficiaries.length>1&&<div className="actions">
            <button type="button" className="btn btn-secondary" disabled={busy}
              onClick={()=>setBeneficiaries(current=>current.filter((_,j)=>j!==i))}>Remove beneficiary</button>
          </div>}
        </fieldset>)}
        <div className="actions">
          <button className="btn btn-secondary" type="button" onClick={()=>add("primary")} disabled={busy||beneficiaries.length>=6}>Add primary</button>
          <button className="btn btn-secondary" type="button" onClick={()=>add("secondary")} disabled={busy||beneficiaries.length>=6}>Add secondary</button>
        </div>
      </section>
      <section className="card">
        <h2>Confirm your designation</h2>
        <p><strong>Open Bible minister:</strong> {record?.applicantName||applicant.name}</p>
        <p><strong>Email:</strong> {record?.applicantEmail||""}</p>
        <label>Type your name as your signature
          <input maxLength={200} value={signature} disabled={busy} onChange={e=>setSignature(e.target.value)} required/>
        </label>
        <p className="muted">Submission date is recorded when you submit this form.</p>
      </section>
      <div className="actions">
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={()=>void save(false)}>Save draft</button>
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy?"Saving…":record?.status==="submitted"?"Update designation":"Submit to National Office"}</button>
        <Link className="btn btn-secondary" to="/me">Back to pathway</Link>
      </div>
    </form>
  </div>;
}
