import { EMPTY_CERTIFICATE, EMPTY_SCHOOL, educationEntryIsFilled } from "@shared/education-entries.js";

type EducationEntry = { id:string; schoolName?:string; location?:string; program?:string; dates?:string; outcome?:string; provider?:string; completed?:string; notes?:string };
type Props = {
  schools: EducationEntry[];
  certificates: EducationEntry[];
  onChange: (kind:"schools"|"certificates",entries:EducationEntry[])=>void;
  readOnly?:boolean;
};

const SCHOOL_FIELDS: Array<{key:keyof EducationEntry;label:string;placeholder:string}> = [
  {key:"schoolName",label:"School or college",placeholder:"Name of the school"},
  {key:"location",label:"Location",placeholder:"City and state (optional)"},
  {key:"program",label:"Degree, major, or course of study",placeholder:"e.g., Associate degree in ministry"},
  {key:"dates",label:"Dates attended",placeholder:"e.g., 2021–2024"},
  {key:"outcome",label:"Completion",placeholder:"e.g., Graduated, in progress"}
];
const CERT_FIELDS: Array<{key:keyof EducationEntry;label:string;placeholder:string}> = [
  {key:"provider",label:"Organization or training provider",placeholder:"e.g., INSTE Global Bible College"},
  {key:"program",label:"Certificate or program",placeholder:"Name of the training"},
  {key:"completed",label:"Completion / dates",placeholder:"e.g., 2025, in progress"}
];

export default function EducationEntries({schools,certificates,onChange,readOnly=false}:Props) {
  function patch(kind:"schools"|"certificates",id:string,key:keyof EducationEntry,value:string) {
    onChange(kind,(kind==="schools"?schools:certificates).map((entry)=>entry.id===id?{...entry,[key]:value}:entry));
  }
  function remove(kind:"schools"|"certificates",id:string) {
    onChange(kind,(kind==="schools"?schools:certificates).filter((entry)=>entry.id!==id));
  }
  function group(kind:"schools"|"certificates",rows:EducationEntry[],fields:typeof SCHOOL_FIELDS) {
    const school=kind==="schools";
    return <section className="education-entry-group" aria-label={school?"Schools and colleges":"Certificates and training programs"}>
      <div className="education-entry-group-head">
        <div>
          <h2>{school?"Colleges and schools":"Certificates and ministry programs"}</h2>
          <p className="muted">{school?"Add each school separately. You can include degrees or classes still in progress.":"List Bible institutes, INSTE programs, certificates, and other non-degree training."}</p>
        </div>
      </div>
      {rows.length===0&&<p className="education-entry-empty">No {school?"schools":"programs"} added yet. That's okay if you have none to report.</p>}
      {rows.map((entry,index)=><div className="education-entry-card" key={entry.id}>
        <div className="education-entry-card-head">
          <h3>{school?"School":"Program"} {index+1}</h3>
          {!readOnly&&<button type="button" className="btn btn-secondary" onClick={()=>remove(kind,entry.id)}>Remove</button>}
        </div>
        <div className="education-entry-grid">
          {fields.map((field)=><label key={field.key} className="education-entry-field">
            <span>{field.label}</span>
            <input type="text" placeholder={field.placeholder} value={String(entry[field.key]||"")} readOnly={readOnly} onChange={(event)=>patch(kind,entry.id,field.key,event.target.value)}/>
          </label>)}
        </div>
        <label className="education-entry-field">
          <span>Additional details {entry.notes?"(including information from your previous application)":""}</span>
          <textarea rows={3} value={entry.notes||""} readOnly={readOnly} onChange={(event)=>patch(kind,entry.id,"notes",event.target.value)} placeholder="Anything else you would like us to know (optional)"/>
        </label>
      </div>)}
      {!readOnly&&<button className="btn btn-secondary education-entry-add" type="button"
        disabled={rows.length>=30}
        onClick={()=>onChange(kind,[...rows,school?EMPTY_SCHOOL():EMPTY_CERTIFICATE()])}>
        + Add {school?"a school":"a certificate or program"}
      </button>}
      {rows.some((row)=>!educationEntryIsFilled(row))&&<p className="form-help">Blank entries can be removed before submitting.</p>}
    </section>;
  }

  return <div className="education-entries">
    <p className="muted">Add only the schools and programs that apply to you. Your work saves as you go; you do not need to fill in empty slots.</p>
    {group("schools",schools,SCHOOL_FIELDS)}
    {group("certificates",certificates,CERT_FIELDS)}
  </div>;
}
