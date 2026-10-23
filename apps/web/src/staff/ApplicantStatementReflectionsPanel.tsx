import {useEffect,useState} from "react";
import {getStaffStatementReflections,type StaffStatementReflection} from "../lib/statementReflections";

/** Responses are shown only after the region-scoped RPC authorizes this staff user. */
export default function ApplicantStatementReflectionsPanel({applicationId}:{applicationId:string}){
  const [items,setItems]=useState<StaffStatementReflection[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{
    let live=true;setLoading(true);setError("");
    void getStaffStatementReflections(applicationId)
      .then(data=>{if(live)setItems(data);})
      .catch(err=>{if(live)setError(err instanceof Error?err.message:"Could not load statement responses.");})
      .finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;};
  },[applicationId]);
  if(loading)return <p className="muted">Loading responses…</p>;
  if(error)return <p className="errors" role="alert">{error}</p>;
  const answered=items.filter(item=>item.reflection.trim()).length;
  return <div className="staff-statement-reflections">
    <p className="muted">{answered} of {items.length} readings have written responses. Formal policy affirmations remain in the application.</p>
    {items.map(item=><details key={item.stepKey} className="staff-statement-reflection">
      <summary><strong>{item.title}</strong><span>{item.reflection.trim()?"Response saved":"No response yet"}</span></summary>
      {item.reflection.trim()?<>
        <div className="file-block submitted-answer"><p className="label">Applicant reflection</p><p>{item.reflection}</p></div>
        {item.questions.trim()&&<div className="file-block submitted-answer">
          <p className="label">Questions or concerns for the credentialing team</p><p>{item.questions}</p>
        </div>}
      </>:<p className="muted">The applicant has not submitted a response for this reading.</p>}
    </details>)}
  </div>;
}
