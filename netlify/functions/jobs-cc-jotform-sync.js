import {database,scanJotform,json} from "../lib/cc-server.js";
import {JOTFORM_FORMS} from "../../packages/shared/command-center-jotform.js";

/** A scheduled function is not a public HTTP endpoint. One allowlisted form
 * per invocation keeps work bounded. All 13 forms are scanned every 13 hours.
 * No API key is exposed or logged. */
export async function handler(){
 if(!process.env.JOTFORM_API_KEY)return json(200,{ok:false,reason:"Jotform connection not configured"});
 const index=Math.floor(Date.now()/3600000)%JOTFORM_FORMS.length;
 const form=JOTFORM_FORMS[index];
 try{
  const result=await scanJotform(database(),form);
  console.log("Command Center scheduled reconciliation:",form.kind,"new records:",result.inserted);
  return json(200,{ok:true,form:form.kind,inserted:result.inserted});
 }catch{
  console.error("Command Center scheduled reconciliation failed:",form.kind);
  return json(503,{ok:false,form:form.kind,error:"Source check did not complete"});
 }
}
