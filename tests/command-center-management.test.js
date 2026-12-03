import test from "node:test";
import assert from "node:assert/strict";
import {MANAGEMENT_TOOLS,MCP_TOOLS} from "../packages/shared/command-center-mcp.js";
import {manageAction,operationId,managementTool} from "../netlify/lib/cc-management.js";
test("Management tools advertise distinct read and write capabilities without a separate login",()=>{
 const all=[...MCP_TOOLS,...MANAGEMENT_TOOLS];assert.equal(new Set(all.map(t=>t.name)).size,all.length);
 for(const name of ["list_applicants","get_applicant","get_work_queue","get_submission","get_document"]){assert.equal(all.find(t=>t.name===name).annotations.readOnlyHint,true);}
 for(const name of ["update_applicant","set_requirement","record_evidence","add_note","enroll_intake","resolve_submission","sync_jotform","record_integration_check"]){const t=all.find(t=>t.name===name);assert.equal(t.annotations.readOnlyHint,false);assert.ok(t._meta.securitySchemes.length);}
});
test("Operation IDs are stable across key ordering and scoped by actor and operation",()=>{
 assert.equal(operationId("add_note",{applicant_id:"a",note:"b"},"c"),operationId("add_note",{note:"b",applicant_id:"a"},"c"));
 assert.notEqual(operationId("add_note",{operation_id:"msg",applicant_id:"a"},"c"),operationId("add_note",{operation_id:"msg",applicant_id:"b"},"c"));
 assert.notEqual(operationId("add_note",{operation_id:"msg",applicant_id:"a"},"c"),operationId("add_note",{operation_id:"msg",applicant_id:"a"},"d"));
});
test("Writes go through the transactional audited operation function",async()=>{
 const calls=[];const db={rpc:async(name,args)=>{calls.push({name,args});return {data:{status:"received"}};}};
 const r=await managementTool("record_evidence",db,"staff-1",{applicant_id:"a",provider:"payment",external_id:"receipt",summary:"Receipt received",operation_id:"receipt"});
 assert.equal(r.status,"received");assert.equal(calls[0].name,"cc_management_action");assert.equal(calls[0].args.p_actor_id,"staff-1");assert.equal(calls[0].args.p_action,"record_evidence");assert.ok(!("operation_id" in calls[0].args.p_args));
 await assert.rejects(managementTool("arbitrary_sql",db,"staff-1",{}),/Unknown tool/);
 const broken={rpc:async()=>({error:{message:"Rejected"}})};await assert.rejects(manageAction(broken,"staff-1","add_note",{note:"x"}),/not saved/);
});
