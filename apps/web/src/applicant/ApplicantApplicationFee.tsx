import {useEffect,useState} from "react";
import {Link} from "react-router-dom";
import {
  getApplicantApplicationFeeStatus,reportApplicantApplicationFeePayment,
  type ApplicationFeeStatus
} from "../lib/applicationFee";

export default function ApplicantApplicationFee({paymentUrl}:{paymentUrl:string|null}){
  const [fee,setFee]=useState<ApplicationFeeStatus|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [paid,setPaid]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    let current=true;
    void getApplicantApplicationFeeStatus()
      .then((data)=>{if(current)setFee(data);})
      .catch((e)=>{if(current)setError(e instanceof Error?e.message:"Could not load your payment status.");})
      .finally(()=>{if(current)setLoading(false);});
    return()=>{current=false;};
  },[]);

  async function report(){
    setBusy(true);setError("");
    try{
      setFee(await reportApplicantApplicationFeePayment());
      setPaid(false);
    }catch(e){setError(e instanceof Error?e.message:"We could not record your payment report.");}
    finally{setBusy(false);}
  }
  return <section className="application-fee-report" aria-label="Credentialing application fee status">
    <h2>Finish the payment step</h2>
    <p>After paying through the regional Open Bible payment page, report it here. Your regional credentialing office will check the payment record before this requirement is marked complete.</p>
    {loading&&<p className="muted">Checking your payment status…</p>}
    {error&&<div className="errors" role="alert">{error}</div>}
    {fee?.status==="verified"&&<div className="ok" role="status">
      <strong>Payment verified.</strong> Your regional credentialing office has confirmed the fee. This requirement is complete.
      <div className="actions"><Link className="btn btn-secondary" to="/me">Continue to my pathway</Link></div>
    </div>}
    {fee?.status==="reported"&&<div className="status-panel" role="status">
      <strong>Payment reported — awaiting confirmation.</strong>
      <p>Thank you. Your regional credentialing office will check the payment record. You do not need to report it again.</p>
    </div>}
    {fee?.status==="needs_follow_up"&&<div className="status-panel" role="status">
      <strong>The credentialing office needs to follow up.</strong>
      <p>{fee.staffNote||"Please contact your regional credentialing office about your application fee."}</p>
    </div>}
    {fee&&fee.status!=="verified"&&fee.status!=="reported"&&<>
      {paymentUrl?<a className="btn btn-secondary" href={paymentUrl} target="_blank" rel="noopener noreferrer">Open regional payment page ↗</a>
        :<p className="errors">The payment page for your Region has not been configured. Please contact credentialing staff.</p>}
      <label className="choice-row application-fee-checkbox">
        <input type="checkbox" checked={paid} onChange={(event)=>setPaid(event.target.checked)}/>
        <span>I have submitted the application fee through the Open Bible payment page.</span>
      </label>
      <button type="button" className="btn btn-primary" disabled={!paid||busy} onClick={()=>void report()}>
        {busy?"Reporting…":"I've paid — notify my credentialing office"}
      </button>
      <p className="muted">Reporting payment does not automatically mark it paid. Staff must verify the transaction.</p>
    </>}
  </section>;
}
