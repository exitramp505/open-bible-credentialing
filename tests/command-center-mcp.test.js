import test from "node:test";
import assert from "node:assert/strict";
import {CC_MCP_RESOURCE,CC_MCP_ISSUER,validMcpClaims,safeCallback,permittedFileUrl,safeDocumentName,MCP_TOOLS,isDirectWebClaims,resolveAttachmentName,normalizeAttachment,DEFAULT_ATTACHMENT_HOSTS} from "../packages/shared/command-center-mcp.js";
const id="12345678-1234-1234-1234-123456789abc";
test("MCP requires exact dedicated client, issuer, audience, expiry, and staff user token claims",()=>{
 const base={sub:id,session_id:id,iss:CC_MCP_ISSUER,aud:CC_MCP_RESOURCE,client_id:id,role:"cc_mcp_client",cc_mcp_hook_version:1,is_anonymous:false,exp:2000};
 assert.equal(validMcpClaims(base,id,1000),true);
 for(const patch of [{aud:"authenticated"},{client_id:"other"},{iss:"https://example.com"},{exp:999},{is_anonymous:true},{role:"service_role"},{role:"authenticated"},{cc_mcp_hook_version:0},{session_id:null}])assert.equal(validMcpClaims({...base,...patch},id,1000),false);
});
test("Consent callback is exact and file URLs fail closed",()=>{
 const cb="https://chatgpt.com/connector_platform_oauth_redirect";
 assert.equal(safeCallback(cb,cb),true);
 assert.equal(safeCallback(cb+"?code=abc",cb,true),true);
 assert.equal(safeCallback(cb+"?code=abc",cb),false);
 assert.equal(safeCallback("https://chatgpt.com.evil.test/connector_platform_oauth_redirect",cb,true),false);
 assert.equal(safeCallback("https://example.com/", "https://example.com/"),false);
 const hosts=["files.oaiusercontent.com"];
 assert.ok(permittedFileUrl("https://files.oaiusercontent.com/a?sig=abc",hosts));
 for(const u of ["http://files.oaiusercontent.com/a","https://127.0.0.1/x","https://files.oaiusercontent.com.evil.test/x","https://files.oaiusercontent.com@evil.test/x","https://files.oaiusercontent.com:8443/x"])assert.equal(permittedFileUrl(u,hosts),null);
 assert.equal(permittedFileUrl("https://files.oaiusercontent.com/x",[]),null);
 assert.equal(safeDocumentName("résumé.docx"),"résumé.docx");
 assert.equal(safeDocumentName("../secret.pdf"),null);
});
test("File attachment metadata describes all four supported properties and requires only ID and URL",()=>{
 const t=MCP_TOOLS.find(x=>x.name==="attach_document");
 assert.deepEqual(t._meta["openai/fileParams"],["file"]);
 assert.deepEqual(Object.keys(t.inputSchema.properties.file.properties).sort(),["download_url","file_id","file_name","mime_type"]);
 assert.deepEqual(t.inputSchema.properties.file.required,["download_url","file_id"]);
 assert.equal(t.annotations.destructiveHint,false);
});

test("ordinary website access does not accept OAuth or resource-specific tokens",()=>{
 assert.equal(isDirectWebClaims({role:"authenticated",aud:"authenticated"}),true);
 assert.equal(isDirectWebClaims({role:"authenticated",aud:"authenticated",client_id:id}),false);
 assert.equal(isDirectWebClaims({role:"cc_mcp_client",aud:CC_MCP_RESOURCE,client_id:id}),false);
 assert.equal(isDirectWebClaims(null),false);
});
test("optional file_name metadata has a safe fallback with no conflicting rename",()=>{
 assert.equal(resolveAttachmentName({file_id:"file_abc123"},"resume.docx"),"resume.docx");
 assert.equal(resolveAttachmentName({file_name:"resume.docx"},"resume.docx"),"resume.docx");
 assert.equal(resolveAttachmentName({file_name:"photo.jpg"},"resume.docx"),null);
 assert.equal(resolveAttachmentName({},"../resume.docx"),null);
 assert.ok(permittedFileUrl("https://files.oaiusercontent.com/file",DEFAULT_ATTACHMENT_HOSTS));
});

test("file handoff accepts documented objects and serialized objects with opaque IDs",()=>{
 const url="https://files.oaiusercontent.com/signed-object?sig=example";
 const file={file_id:"opaque:platform:attachment:123",download_url:url,file_name:"resume.docx"};
 assert.deepEqual(normalizeAttachment(file).file,{...file,mime_type:undefined});
 assert.deepEqual(normalizeAttachment(JSON.stringify(file)).file,{...file,mime_type:undefined});
 assert.equal(normalizeAttachment({fileId:"platform-123",downloadUrl:url,fileName:"resume.docx"}).file.download_url,url);
 for(const value of ["file_123456","/mnt/data/resume.docx","sandbox:/mnt/data/resume.docx",url,null,[],{file_id:"id"},{download_url:url},{file_id:"x",fileId:"y",download_url:url}])assert.ok(normalizeAttachment(value).error);
 assert.ok(normalizeAttachment("{not-json}").error);
 assert.ok(normalizeAttachment({file_id:"id",download_url:url,file_name:42}).error);
});
test("original document download verifies binary signatures and rejects missing or unapproved file metadata before network calls",async()=>{
 const {downloadFile}=await import("../netlify/lib/cc-mcp.js");
 const bytes=Buffer.from([80,75,3,4,1,2,3,4]),url="https://files.oaiusercontent.com/example?sig=test";
 let calls=0;
 const fetcher=async(u,options)=>{calls++;assert.equal(u.href,url);assert.equal(options.redirect,"error");return new Response(bytes,{headers:{"content-length":String(bytes.length)}});};
 const file={file_id:"opaque-123",download_url:url,file_name:"resume.docx"};
 const r=await downloadFile(JSON.stringify(file),"resume.docx",DEFAULT_ATTACHMENT_HOSTS,fetcher);
 assert.deepEqual(r.bytes,bytes);
 assert.equal(r.filename,"resume.docx");
 assert.equal(r.mediaType,"application/octet-stream");
 assert.equal(calls,1);
 await assert.rejects(downloadFile("file_123456","resume.docx",DEFAULT_ATTACHMENT_HOSTS,fetcher),/downloadable file object/);
 await assert.rejects(downloadFile({...file,download_url:"https://example.com/private"},"resume.docx",DEFAULT_ATTACHMENT_HOSTS,fetcher),/host is not authorized/);
 await assert.rejects(downloadFile({...file,file_name:"different.docx"},"resume.docx",DEFAULT_ATTACHMENT_HOSTS,fetcher),/safe original filename/);
 assert.equal(calls,1);
 await assert.rejects(downloadFile({...file,file_name:"resume.pdf"},"resume.pdf",DEFAULT_ATTACHMENT_HOSTS,fetcher),/does not match/);
});

test("Only the observed ChatGPT Azure storage account is allowed",()=>{
 const host="oaisdmntpreastus3.blob.core.windows.net";
 assert.ok(permittedFileUrl("https://"+host+"/attachments/example.pdf?sig=test",DEFAULT_ATTACHMENT_HOSTS));
 for(const url of ["https://other-account.blob.core.windows.net/x","https://"+host+".evil.test/x","https://"+host+"@evil.test/x","http://"+host+"/x","https://"+host+":8443/x","https://"+host+"/x#fragment"]){
  assert.equal(permittedFileUrl(url,[...DEFAULT_ATTACHMENT_HOSTS,"other-account.blob.core.windows.net"]),null);
 }
 assert.equal(permittedFileUrl("https://"+host+"/x",["files.oaiusercontent.com"]),null);
});

test("background reports have an explicit attachment category",()=>{
 const t=MCP_TOOLS.find(x=>x.name==="attach_document");
 assert.ok(t.inputSchema.properties.category.enum.includes("background_report"));
});
