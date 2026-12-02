import {useEffect,useState,type FormEvent} from "react";
import {requireSupabase} from "../lib/supabase";
import {safeCallback} from "../../../../packages/shared/command-center-mcp.js";
type Config={clientId:string;redirectUri:string};
type RequestDetails={authorization_id:string;client:{id:string;name:string};redirect_uri:string;scope:string};
export default function McpConsent(){
 const id=new URLSearchParams(window.location.search).get("authorization_id")||"";
 const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[needsLogin,setNeedsLogin]=useState(false),[busy,setBusy]=useState(true),[error,setError]=useState("");
 const [config,setConfig]=useState<Config|null>(null),[details,setDetails]=useState<RequestDetails|null>(null);
 function redirect(value:string,c:Config){if(!safeCallback(value,c.redirectUri,true))throw new Error("Invalid authorization callback.");window.location.assign(value);}
 async function load(){
  setBusy(true);setError("");setDetails(null);
  try{
   if(!id||id.length>200)throw new Error("Missing or invalid authorization request. Return to ChatGPT.");
   const client=requireSupabase(),{data:session}=await client.auth.getSession();
   if(!session.session){setNeedsLogin(true);return;}
   setNeedsLogin(false);
   const {data:fresh,error:refreshError}=await client.auth.refreshSession();
   if(refreshError||!fresh.session)throw new Error("Please sign in again to authorize the plugin.");
   const response=await fetch("/api/cc-mcp-consent-config",{headers:{Authorization:"Bearer "+fresh.session.access_token},cache:"no-store"});
   if(!response.ok)throw new Error(response.status===403?"Staff access is required.":response.status===409?"Secure plugin authorization is not activated yet.":"The plugin connection is not configured yet.");
   const c=await response.json() as Config;setConfig(c);
   const {data,error:authError}=await client.auth.oauth.getAuthorizationDetails(id);
   if(authError||!data)throw new Error("Authorization request is unavailable.");
   if(!("authorization_id" in data)){
    redirect(data.redirect_url,c);return;
   }
   const d=data as RequestDetails;
   if(d.client?.id!==c.clientId||!safeCallback(d.redirect_uri,c.redirectUri))throw new Error("This OAuth client is not authorized for the Command Center.");
   setDetails(d);
  }catch(e){setError(e instanceof Error?e.message:"Authorization unavailable.");}
  finally{setBusy(false);}
 }
 useEffect(()=>{void load();},[id]);
 async function login(e:FormEvent){e.preventDefault();setBusy(true);setError("");try{const {error}=await requireSupabase().auth.signInWithPassword({email:email.trim(),password});if(error)throw new Error("Could not sign in with that staff account.");setPassword("");await load();}catch(e){setError(e instanceof Error?e.message:"Sign-in failed.");setBusy(false);}}
 async function decide(approve:boolean){
  if(!config||!details||busy)return;
  setBusy(true);setError("");
  try{
   const client=requireSupabase();
   const {data,error}=approve?await client.auth.oauth.approveAuthorization(id,{skipBrowserRedirect:true}):await client.auth.oauth.denyAuthorization(id,{skipBrowserRedirect:true});
   if(error||!data?.redirect_url)throw new Error("Could not complete authorization.");
   redirect(data.redirect_url,config);
  }catch(e){setError(e instanceof Error?e.message:"Authorization failed.");setBusy(false);}
 }
 return <main className="wrap page-shell page-auth"><div className="card auth-card"><h1>Connect Credentialing Command Center</h1><p className="muted">Private Open Bible East staff integration.</p>{error&&<p role="alert" className="errors">{error}</p>}{needsLogin?<form onSubmit={login}><label>Staff email<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label><button type="submit" className="btn btn-primary" disabled={busy}>Sign in</button></form>:details?<><p>Allow the approved ChatGPT plugin to find active applicants and attach original documents to their private credentialing files?</p><p className="muted">Requested OAuth scope: {details.scope||"email"}. The plugin cannot approve credentials or delete files.</p><div className="actions"><button className="btn btn-secondary" disabled={busy} onClick={()=>void decide(false)}>Deny</button><button className="btn btn-primary" disabled={busy} onClick={()=>void decide(true)}>Authorize</button></div></>:busy?<p>Checking authorization…</p>:null}</div></main>;
}
