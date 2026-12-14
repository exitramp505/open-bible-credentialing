/** Normalize submitted answers for internal, text-only rendering. Keep the
 * original field order and distinct question IDs. Never execute input HTML. */
const TYPES=new Set(["control_fullname","control_email","control_dropdown","control_textbox","control_radio","control_textarea","control_widget","control_phone","control_datetime","control_checkbox","control_number","control_address","control_calculation","control_scale","control_matrix","control_rating","control_time","control_slider"]);
const privateField=/(?:social security|social insurance|passport number|driver.?s licen[cs]e number|bank account|routing number|credit card number|card security|password|api[\s_-]*key|access token)/i;
function safeValue(value,depth=0){
 if(depth>4||value==null)return null;
 if(typeof value==="string")return value.trim().slice(0,50000);
 if(typeof value==="number"||typeof value==="boolean")return value;
 if(Array.isArray(value))return value.slice(0,300).map(v=>safeValue(v,depth+1)).filter(v=>v!==null&&v!=="");
 if(typeof value==="object")return Object.fromEntries(Object.entries(value).slice(0,100).filter(([k])=>!privateField.test(k)).map(([k,v])=>[k,safeValue(v,depth+1)]).filter(([,v])=>v!==null&&v!==""));
 return null;
}
export function nativeAnswers(answers){
 return Object.entries(answers||{}).filter(([,field])=>field&&TYPES.has(field.type)&&typeof field.text==="string"&&field.text.trim()&&!privateField.test(field.text)&&!privateField.test(field.name||"")&&field.answer!==undefined&&field.answer!==null)
 .sort((a,b)=>(Number(a[1].order)||0)-(Number(b[1].order)||0))
 .map(([id,field])=>({id:String(id),question:field.text.trim().slice(0,5000),answer:safeValue(field.answer)}))
 .filter(item=>item.answer!==null&&item.answer!==""&&(!Array.isArray(item.answer)||item.answer.length>0)&&(!(typeof item.answer==="object"&&!Array.isArray(item.answer))||Object.keys(item.answer).length>0));
}
export function answerText(v){
 if(v==null)return "";
 if(Array.isArray(v))return v.map(answerText).filter(Boolean).join("\n");
 if(typeof v==="object"){
  if("first" in v||"last" in v)return [v.prefix,v.first,v.middle,v.last,v.suffix].filter(Boolean).join(" ");
  if("full" in v)return String(v.full);
  return Object.entries(v).map(([key,value])=>key.replace(/_/g," ")+": "+answerText(value)).join("\n");
 }
 return String(v);
}
export const sourceSection=kind=>String(kind||"").startsWith("reference_")?"references":({intake:"getting_acquainted",application:"application",uploads:"uploads",background_report:"background_check",doctrine:"doctrine",interview:"interview_date",beneficiary:"beneficiary",sit_waiver:"sit_waiver"})[kind]||"other_submissions";

/** The original Jotform submission ID is authoritative for split/imported
 * records. Never turn an internal record ID, arbitrary URL or numeric value
 * that may have lost precision into a submission link. */
export function jotformSubmissionUrl(source){
 if(source?.source_system!=="jotform")return null;
 const id=source.metadata?.original_jotform_submission_id??source.external_record_id;
 if(typeof id!=="string"||!id.length||id.length>30||/[^0-9]/.test(id))return null;
 return "https://www.jotform.com/submission/"+id;
}
