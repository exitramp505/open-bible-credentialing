
import {extractUploadDocuments,matchUploadApplicant} from "./command-center-documents.js";

/** Explicit allowlist: verified current numbered forms, not legacy unnumbered versions. */
export const JOTFORM_FORMS=Object.freeze([
 {id:"90424467685163",title:"1.0 Getting Acquainted",kind:"intake",name:"Name",email:"Email",region:"Please select your region according to the image above:"},
 {id:"233254583657161",title:"2. Application for Ministerial Credentials",kind:"application",name:"Full Name",email:"Email",region:"Open Bible Region"},
 {id:"240225334020135",title:"2.1 Upload Documents Form",kind:"uploads",name:"Name",region:"Open Bible Region"},
 {id:"240047815765157",title:"3.0 Request Reference Form",kind:"reference_request",name:"Your Name",email:"Your Email",region:"Open Bible Region"},
 {id:"240047922053045",title:"3.1 Reference Form - Lead Pastor",kind:"reference_pastor",name:"Name of Applicant",region:"Region of Applicant"},
 {id:"240047901138046",title:"3.2 Reference Form - Employer",kind:"reference_employer",name:"Name of Applicant",region:"Region of Applicant"},
 {id:"240047739466059",title:"3.3 Reference Form - Individual 1",kind:"reference_individual_1",name:"Name of Applicant",region:"Region of Applicant"},
 {id:"240047114167044",title:"3.4 Reference Form - Individual 2",kind:"reference_individual_2",name:"Name of Applicant",region:"Region of Applicant"},
 {id:"240047155881052",title:"3.5 Reference Form - Denomination",kind:"reference_denomination",name:"Name of Applicant",region:"Region of Applicant"},
 {id:"240046330217140",title:"4.0 Doctrine Assessment",kind:"doctrine",name:"Name",email:"Email",region:"Open Bible Region"},
 {id:"240046031179145",title:"5.0 Beneficiary",kind:"beneficiary",name:"Your Name",email:"Your Email",region:"Open Bible Region"},
 {id:"240046291623147",title:"6.0 New Application Secular Income Tithe Waiver",kind:"sit_waiver",name:"Name",email:"Email",region:"Open Bible Region"},
 {id:"92053701401140",title:"7.0 Credential Applicant Interview Report",kind:"interview",name:"Applicant Name",region:"Send to Region:"}
]);
const normalized=v=>String(v??"").normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
const text=v=>typeof v==="string"?v.trim():"";
function answerValue(a){
  if(typeof a?.answer==="string")return a.answer.trim();
  if(a?.answer&&typeof a.answer==="object"&&!Array.isArray(a.answer)){
    const {first,middle,last,suffix}=a.answer;
    if(typeof first==="string"||typeof last==="string")return [first,middle,last,suffix].filter(v=>typeof v==="string"&&v.trim()).join(" ").trim();
  }
  return "";
}
function findAnswer(answers,label){
  if(!label)return "";
  const found=Object.values(answers||{}).filter(a=>normalized(a?.text)===normalized(label)).map(answerValue).filter(Boolean);
  return new Set(found.map(normalized)).size===1?found[0]:"";
}
export function regionClass(value){
  const v=normalized(value);
  if(["east","east region","open bible east","open bible east region","eastern region"].includes(v))return "east";
  if(["central","central region","open bible central","pacific","pacific region","open bible pacific","southeast","southeast region","open bible southeast","mountain plains","mountain plains region","open bible mountain plains","national"].includes(v))return "other";
  return "unclassified";
}
export function extractSubmission(form,submission){
  if(!form||!JOTFORM_FORMS.some(f=>f.id===form.id)||String(submission?.form_id)!==form.id||!/^\d+$/.test(String(submission?.id||"")))return null;
  if(String(submission.status||"").toUpperCase()!=="ACTIVE")return null;
  const region=regionClass(findAnswer(submission.answers,form.region));
  if(region!=="east")return {region};
  const email=findAnswer(submission.answers,form.email).toLowerCase();
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return null;
  return {region,external_form_id:form.id,external_record_id:String(submission.id),source_created_at:null,
    metadata:{form_title:form.title,kind:form.kind,applicant_name:findAnswer(submission.answers,form.name),applicant_email:/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:"",source_date:text(submission.created_at).slice(0,19),region:"East",...(form.kind==="uploads"?{documents:extractUploadDocuments(submission.answers,String(submission.id))}:{})}};
}

/** Match current applicants only. Unknown historical submissions are discarded.
 * A verified East intake after the recorded launch date may be reviewed for admission. */
export function matchApplicant(metadata,applicants){
  const email=normalized(metadata.applicant_email),name=normalized(metadata.applicant_name);
  if(!name)return null;
  const named=applicants.filter(a=>normalized(a.full_name)===name);
  if(named.length!==1||named[0].status!=="active")return null;
  const candidate=named[0],knownEmail=normalized(candidate.email);
  if(email){
    if(!knownEmail||email!==knownEmail||applicants.filter(a=>normalized(a.email)===email).length!==1)return null;
    return {applicant_id:candidate.id,match_status:"matched"};
  }
  return {applicant_id:candidate.id,match_status:"needs_review"};
}
export function eligibleNewIntake(form,row,applicants,intakeStartDate){
  if(form.kind!=="intake"||row.region!=="east"||!intakeStartDate)return false;
  const m=row.metadata,name=normalized(m.applicant_name),email=normalized(m.applicant_email);
  const date=String(m.source_date||"").slice(0,10);
  if(!name||!email||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<intakeStartDate)return false;
  const d=new Date(date+"T00:00:00Z");
  if(Number.isNaN(+d)||d.toISOString().slice(0,10)!==date)return false;
  // Never create a duplicate for a paused, completed, archived or conflicting identity.
  return !applicants.some(a=>normalized(a.full_name)===name||normalized(a.email)===email);
}
export function selectEligibleSubmissions(form,submissions,applicants,intakeStartDate=null){
  const records=[];
  let unclassified=0;
  for(const submission of submissions){
    const row=extractSubmission(form,submission);
    if(!row)continue;
    if(row.region==="unclassified"){unclassified++;continue;}
    if(row.region!=="east")continue;
    const match=(form.kind==="uploads"?matchUploadApplicant(row.metadata,applicants):matchApplicant(row.metadata,applicants))||(eligibleNewIntake(form,row,applicants,intakeStartDate)?{applicant_id:null,match_status:"new_intake"}:null);
    if(!match)continue;
    if(form.kind==="uploads"&&!row.metadata.documents?.length)continue;
    const {region,...record}=row;
    records.push({...record,source_system:"jotform",...match});
  }
  return {records,unclassified};
}
