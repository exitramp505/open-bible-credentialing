import {useEffect,useMemo,useState} from "react";
import {Link} from "react-router-dom";
import {
  getMasterDistrictSettings,
  saveMasterDistrictName,
  type MasterDistrictSetting
} from "../lib/organizationSettings";

function DistrictRow({
  row,
  onSaved
}:{
  row:MasterDistrictSetting;
  onSaved:()=>Promise<void>;
}){
  const [name,setName]=useState(row.districtName);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");

  useEffect(()=>setName(row.districtName),[row.districtName]);

  async function save(){
    setSaving(true);setError("");
    try{
      await saveMasterDistrictName(row.districtId,name);
      await onSaved();
    }catch(err){
      setError(err instanceof Error?err.message:"Could not save district name.");
    }finally{setSaving(false);}
  }

  return <div className="organization-district-row">
    <div>
      <label>District name<input value={name} onChange={(e)=>setName(e.target.value)}/></label>
      <p className="supporting-meta">Code: {row.districtCode}</p>
      {error&&<div className="errors">{error}</div>}
    </div>
    <div className="organization-district-assignment">
      <p className="label">District Director</p>
      {row.directors.length===0
        ? <span className="organization-unassigned">Unassigned</span>
        : row.directors.map((director)=><div key={director.userId}>
            <strong>{director.name}</strong>
            <span>{director.email}{director.status==="invited"?" · Invitation pending":""}</span>
          </div>)}
    </div>
    <div className="pathway-builder-actions">
      <button className="btn btn-secondary" type="button" disabled={saving||!name.trim()||name.trim()===row.districtName} onClick={()=>void save()}>{saving?"Saving…":"Save name"}</button>
      <Link className="btn btn-secondary" to={"/settings?section=users&region="+encodeURIComponent(row.regionCode)}>Manage user access</Link>
    </div>
  </div>;
}

export default function OrganizationSettings(){
  const [rows,setRows]=useState<MasterDistrictSetting[]|null>(null);
  const [error,setError]=useState("");

  async function refresh(){
    setError("");
    try{setRows(await getMasterDistrictSettings());}
    catch(err){setError(err instanceof Error?err.message:"Could not load district setup.");setRows([]);}
  }

  useEffect(()=>{void refresh();},[]);

  const grouped=useMemo(()=>{
    const map=new Map<string,{regionName:string;items:MasterDistrictSetting[]}>();
    for(const row of rows||[]){
      const current=map.get(row.regionId)||{regionName:row.regionName,items:[]};
      current.items.push(row);
      map.set(row.regionId,current);
    }
    return Array.from(map.entries()).map(([regionId,value])=>({regionId,...value}));
  },[rows]);

  if(rows===null)return <p className="muted">Loading organization setup…</p>;

  return <div className="settings-panel-stack">
    <div className="settings-section-heading">
      <div>
        <p className="label">Organization</p>
        <h2>District setup</h2>
        <p className="muted">Manage district names and see whether an active District Director account is assigned. User assignments stay in User access and do not change pathway versions.</p>
      </div>
    </div>
    {error&&<div className="errors">{error}</div>}
    <div className="organization-district-groups">
      {grouped.map((group)=><section className="organization-district-group" key={group.regionId}>
        <header className="organization-district-group-head"><h3>{group.regionName}</h3></header>
        {group.items.map((row)=><DistrictRow key={row.districtId} row={row} onSaved={refresh}/>)}
      </section>)}
    </div>
  </div>;
}
