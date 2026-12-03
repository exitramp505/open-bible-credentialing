import {database,scanJotform,json} from "../lib/cc-server.js";
import {manageAction} from "../lib/cc-management.js";
import {JOTFORM_FORMS} from "../../packages/shared/command-center-jotform.js";

/** A scheduled function is not a public HTTP endpoint. One allowlisted form
 * per invocation keeps work bounded. All 13 forms are scanned every 3 hours and 15 minutes.
 * No API key is exposed or logged. */
export async function handler(){
 if(!process.env.JOTFORM_API_KEY)return json(200,{ok:false,reason:"Jotform connection not configured"});
 const index=Math.floor(Date.now()/900000)%JOTFORM_FORMS.length;
 const form=JOTFORM_FORMS[index];
 const db=database();
 try{
  const result=await scanJotform(db,form);
  await manageAction(db,null,"integration_check",{source:"jotform",status:"partial",detail:"Latest numbered form checked: "+form.title+". "+result.inserted+" new records. Rotating scans do not establish full-source coverage."});
  console.log("Command Center scheduled reconciliation:",form.kind,"new records:",result.inserted);
  return json(200,{ok:true,form:form.kind,inserted:result.inserted});
 }catch{
  await manageAction(db,null,"integration_check",{source:"jotform",status:"blocked",detail:"Numbered form check failed: "+form.title+". Existing records preserved."}).catch(()=>{});
  console.error("Command Center scheduled reconciliation failed:",form.kind);
  return json(503,{ok:false,form:form.kind,error:"Source check did not complete"});
 }
}
