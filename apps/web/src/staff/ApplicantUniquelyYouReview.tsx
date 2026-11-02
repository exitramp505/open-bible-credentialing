import {useEffect,useState} from "react";
import {getStaffUniquelyYou,type StaffUniquelyYouRecord} from "../lib/uniquelyYou";
import {ResponseField,ResponseSection,StaffResponseView} from "../components/StaffResponseView";

export default function ApplicantUniquelyYouReview({applicationId}:{applicationId:string}){
  const [record,setRecord]=useState<StaffUniquelyYouRecord|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");

  useEffect(()=>{
    let active=true;
    setLoading(true);setError("");
    void getStaffUniquelyYou(applicationId)
      .then(result=>{if(active)setRecord(result);})
      .catch(err=>{if(active)setError(err instanceof Error?err.message:"Unable to load profile reflection.");})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[applicationId]);

  if(loading)return <p className="muted">Loading profile reflection…</p>;
  if(error)return <p className="errors" role="alert">{error}</p>;
  if(!record||record.status!=="submitted")return <p className="muted">Reflection not submitted yet.</p>;

  return <StaffResponseView title="Profiler reflection" meta="Submitted">
    <ResponseSection title="DISC results">
      <ResponseField label="This is expected of me" value={record.discExpected}/>
      <ResponseField label="This is me" value={record.discSelf}/>
    </ResponseSection>
    <ResponseSection title="Spiritual gifts and reflection">
      <ResponseField label="Top four spiritual gifts" value={record.primaryGifts}/>
      <ResponseField label="What they learned" value={record.learned}/>
    </ResponseSection>
  </StaffResponseView>;
}
