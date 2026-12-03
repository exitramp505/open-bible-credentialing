import {json} from "../lib/cc-server.js";
import {configuration,mcpStaff,findApplicant,attachDocument} from "../lib/cc-mcp.js";
import {managementTool,manageAction} from "../lib/cc-management.js";
import {CC_MCP_RESOURCE,CC_MCP_METADATA,CC_MCP_ISSUER,MCP_TOOLS,MANAGEMENT_TOOLS} from "../../packages/shared/command-center-mcp.js";
const protocols=["2025-11-25","2025-06-18","2025-03-26"];
const reply=(id,result)=>json(200,{jsonrpc:"2.0",id,result});
const rpcError=(id,code,message)=>json(200,{jsonrpc:"2.0",id,error:{code,message}});
const toolError=(id,message)=>reply(id,{isError:true,content:[{type:"text",text:message}]});
const challenge=()=>({statusCode:401,headers:{"Content-Type":"application/json","Cache-Control":"no-store","WWW-Authenticate":'Bearer resource_metadata="'+CC_MCP_METADATA+'", scope="email"'},body:JSON.stringify({error:"authorization_required"})});
export async function handler(event){
 const method=event.httpMethod,path=event.path||"";
 if(method==="GET"&&path.includes("oauth-protected-resource"))return json(200,{resource:CC_MCP_RESOURCE,authorization_servers:[CC_MCP_ISSUER],scopes_supported:["email"],bearer_methods_supported:["header"]});
 if(method!=="POST")return json(405,{error:"Use MCP Streamable HTTP POST."});
 const origin=event.headers?.origin||event.headers?.Origin;
 if(origin&&origin!=="https://chatgpt.com")return json(403,{error:"Origin not permitted."});
 if(event.isBase64Encoded||typeof event.body!=="string"||event.body.length>65536)return json(413,{error:"Invalid request size."});
 let req;try{req=JSON.parse(event.body);}catch{return rpcError(null,-32700,"Parse error");}
 if(!req||Array.isArray(req)||req.jsonrpc!=="2.0"||typeof req.method!=="string")return rpcError(null,-32600,"Invalid request");
 const id=req.id??null;
 // Capability discovery contains no applicant data. All actual tool calls require OAuth.
 if(req.method==="initialize"){const requested=req.params?.protocolVersion;return reply(id,{protocolVersion:protocols.includes(requested)?requested:protocols[0],capabilities:{tools:{listChanged:false}},serverInfo:{name:"Credentialing Command Center",version:"1.0.0"}});}
 if(req.method.startsWith("notifications/")&&req.id===undefined)return {statusCode:202,body:""};
 if(req.method==="ping")return reply(id,{});
 if(req.method==="tools/list")return reply(id,{tools:[...MCP_TOOLS,...MANAGEMENT_TOOLS]});
 if(req.method!=="tools/call")return rpcError(id,-32601,"Method not found");
 let config;try{config=configuration();}catch{return toolError(id,"Plugin authorization setup is incomplete.");}
 let auth;try{auth=await mcpStaff(event,config);}catch(e){if(e.status===401)return challenge();return toolError(id,e.status===403?"Staff access required.":"Staff authorization unavailable.");}
 try{
  const args=req.params?.arguments;
  if(!args||typeof args!=="object"||Array.isArray(args))return toolError(id,"Invalid tool arguments.");
  let result;
  if(req.params.name==="find_applicant")result=await findApplicant(auth.db,args.name);
  else if(req.params.name==="attach_document")result=await attachDocument(auth.db,auth.staffId,args,config);
  else result=await managementTool(req.params.name,auth.db,auth.staffId,args);
  return reply(id,{content:[{type:"text",text:JSON.stringify(result)}]});
 }catch(e){return toolError(id,e.status?e.message:"The requested operation could not be completed.");}
}
