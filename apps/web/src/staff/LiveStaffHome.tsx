import {useEffect,useMemo,useState} from "react";
import {Navigate} from "react-router-dom";
import {getLiveAuthSession} from "../lib/liveApplicant";
import {getLiveStaffContext,type LiveStaffContext} from "../lib/references";
import {getStaffApplicantQueue,type LiveStaffApplicantRow} from "../lib/staffApplicants";
import ApplicantSummaryCard from "./ApplicantSummaryCard";

type Bucket="in_process"|"on_hold"|"completed"|"archived";
const TABS:Array<{id:Bucket;label:string}>=[
  {id:"in_process",label:"In process"},
  {id:"on_hold",label:"On hold"},
  {id:"completed",label:"Completed"},
  {id:"archived",label:"Archived"}
];

function bucketFor(state:string):Bucket{
  if(state==="on_hold")return "on_hold";
  if(state==="credentialed")return "completed";
  if(["archived","declined","withdrawn"].includes(state))return "archived";
  return "in_process";
}

function staffLabel(staff:LiveStaffContext){
  const roles=staff.roles.map((item)=>item.role);
  if(roles.includes("national_administrator"))return "National · all regions";
  if(roles.includes("national_credentialing_committee_admin"))return "National Credentialing Committee";
  if(roles.includes("credentialing_manager"))return "Credentialing Manager";
  if(roles.includes("red"))return "Regional Executive Director";
  if(roles.includes("regional_administrator"))return "Regional Administrator";
  if(roles.includes("district_director"))return "District Director";
  return "Credentialing staff";
}

export default function LiveStaffHome(){
  const [staff,setStaff]=useState<LiveStaffContext|null>(null);
  const [rows,setRows]=useState<LiveStaffApplicantRow[]>([]);
  const [loading,setLoading]=useState(true);
  const [signedIn,setSignedIn]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [refreshing,setRefreshing]=useState(false);
  const [tab,setTab]=useState<Bucket>("in_process");
  const [query,setQuery]=useState("");
  const [regionFilter,setRegionFilter]=useState("all");

  async function refresh(){
    setError("");
    setRefreshing(true);
    try{setRows(await getStaffApplicantQueue());}
    catch(err){setError(err instanceof Error?err.message:"Could not load applicants.");}
    finally{setRefreshing(false);}
  }

  async function afterFileAction(state:string){
    await refresh();
    setTab(bucketFor(state));
    setNotice(state==="on_hold"?"Applicant placed on hold."
      :state==="archived"?"Applicant archived; progress preserved."
      :"Applicant restored to "+(state==="active_pathway"?"Active Pathway":state.replaceAll("_"," "))+ ".");
  }

  useEffect(()=>{
    let current=true;
    void (async()=>{
      try{
        const auth=await getLiveAuthSession();
        if(!current)return;
        if(!auth){setSignedIn(false);return;}
        const nextStaff=await getLiveStaffContext();
        if(!current)return;
        setStaff(nextStaff);
        if(nextStaff)setRows(await getStaffApplicantQueue());
      }catch(err){
        if(current)setError(err instanceof Error?err.message:"Could not load the staff workspace.");
      }finally{if(current)setLoading(false);}
    })();
    return()=>{current=false;};
  },[]);


  const counts=useMemo(()=>{
    const next:Record<Bucket,number>={in_process:0,on_hold:0,completed:0,archived:0};
    for(const row of rows)next[bucketFor(row.workflowState)]+=1;
    return next;
  },[rows]);

  const regions=useMemo(
    ()=>Array.from(new Map(rows.filter((row)=>row.regionCode).map((row)=>[row.regionCode!,row.regionName||row.regionCode!])).entries()),
    [rows]
  );
  const isNational=Boolean(staff?.roles.some((item)=>item.role==="national_administrator"));

  const visible=useMemo(()=>rows.filter((row)=>{
    if(bucketFor(row.workflowState)!==tab)return false;
    if(isNational&&regionFilter!=="all"&&row.regionCode!==regionFilter)return false;
    if(!query.trim())return true;
    const haystack=(row.applicantName+" "+(row.regionName||"")+" "+(row.districtName||"")).toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  }),[rows,tab,isNational,regionFilter,query]);

  if(!signedIn)return <Navigate to="/login" replace/>;
  if(loading)return <div className="wrap page-shell page-workspace"><p className="muted" role="status">Loading applicants…</p></div>;
  if(error&&!staff)return <div className="wrap page-shell page-workspace"><h1>Applicants unavailable</h1><p className="errors" role="alert">{error}</p><button className="btn btn-secondary" onClick={()=>window.location.reload()}>Try again</button></div>;
  if(!staff)return <div className="wrap page-shell page-workspace"><header className="page-header"><h1>Applicants</h1></header><div className="errors">This account does not have credentialing staff access.</div></div>;

  return <div className="wrap page-shell page-workspace staff-wrap applicant-management-list">
    <div className="dash-head staff-list-head">
      <div>
        <p className="eyebrow">{staffLabel(staff)}</p>
        <h1>Applicants</h1>
        <p className="muted">Review progress and help each applicant take their next step.</p>
      </div>
      <input type="search" aria-label="Search applicants by name, region, or district" className="search" placeholder="Search name, region, or district" value={query} onChange={(event)=>setQuery(event.target.value)}/>
    </div>

    <div className="dash-controls">
      <div className="seg" role="group" aria-label="Applicant status">{TABS.map((item)=><button type="button" aria-pressed={tab===item.id} key={item.id} className={tab===item.id?"on":""} onClick={()=>setTab(item.id)}>{item.label} <strong>{counts[item.id]}</strong></button>)}</div>
      {isNational&&<select aria-label="Filter by region" value={regionFilter} onChange={(event)=>setRegionFilter(event.target.value)}><option value="all">All regions</option>{regions.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select>}
      <button className="btn btn-secondary" type="button" disabled={refreshing} onClick={()=>void refresh()}>{refreshing?"Refreshing…":"Refresh"}</button>
    </div>

    {error&&<div className="errors" role="alert">{error}</div>}
    {notice&&<p className="ok" role="status">{notice}</p>}

    <p className="staff-list-results" role="status">{visible.length} {visible.length===1?"applicant":"applicants"} · {TABS.find(item=>item.id===tab)?.label}{refreshing?" · Updating…":""}</p>
    {visible.length===0?<section className="card staff-empty-state">
      <h2>{query.trim()||regionFilter!=="all"?"No matching applicants":"No applicants in this view"}</h2>
      <p className="muted">{query.trim()||regionFilter!=="all"?"Try another name or clear your filters.":"Choose another status above to see other credentialing files."}</p>
      {(query.trim()||regionFilter!=="all")&&<button type="button" className="btn btn-secondary" onClick={()=>{setQuery("");setRegionFilter("all");}}>Clear filters</button>}
    </section>:
      <div className="applicant-list">
        {visible.map((row)=><ApplicantSummaryCard key={row.applicationId} row={row} staff={staff} onChanged={afterFileAction}/>)}
      </div>}
  </div>;
}
