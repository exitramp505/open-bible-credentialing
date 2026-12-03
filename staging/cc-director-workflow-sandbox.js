// Synthetic-only integration harness. No HTTP requests or production connections.
import {createHash,createHmac,randomBytes,timingSafeEqual} from "node:crypto";
import {readFile,writeFile,rename,mkdir} from "node:fs/promises";
import {dirname} from "node:path";
import {createDirectorWorkflow} from "../packages/shared/command-center-director-workflow.js";
const engine=createDirectorWorkflow(),worker={kind:"worker",id:"sandbox-worker"};
const hash=v=>createHash("sha256").update(v).digest("hex");
const require=(ok,msg)=>{if(!ok)throw Error(msg);};
export function mockProviders(){
 const sent=new Map(),enrolled=new Map(),outcomes=[];
 return {sent,enrolled,outcomes,async send(m){const result=outcomes.shift()||"sent";if(result==="failed")return {result};if(!sent.has(m.id))sent.set(m.id,{...m,providerId:"mock-"+hash(m.id).slice(0,16)});return result==="uncertain"?{result}:{result:"sent",providerId:sent.get(m.id).providerId};},
 async enroll(source,id){if(!enrolled.has(id))enrolled.set(id,"synthetic-"+hash(source).slice(0,16));return enrolled.get(id);}};
}
/** Single-process fixture store, NOT a production database or auth implementation. */
export function createSandbox({file,tokenKey,providers=mockProviders(),clock=()=>new Date().toISOString(),reminderDays=7,escalationDays=14}){
 require(typeof file==="string"&&file.endsWith(".synthetic.json"),"Synthetic-only store required");
 require(Buffer.isBuffer(tokenKey)&&tokenKey.length>=32,"Separate sandbox key required");
 const config={mode:"synthetic_test",reminderDays,escalationDays};
 let tail=Promise.resolve();
 const exclusive=fn=>{const result=tail.then(fn);tail=result.catch(()=>{});return result;};
 async function read(){try{const db=JSON.parse(await readFile(file,"utf8"));require(db.format==="cc-synthetic-v1"&&Array.isArray(db.rows),"Invalid fixture store");return db;}catch(e){if(e.code==="ENOENT")return {format:"cc-synthetic-v1",rows:[]};throw e;}}
 async function save(db){await mkdir(dirname(file),{recursive:true});const tmp=file+"."+randomBytes(12).toString("hex");await writeFile(tmp,JSON.stringify(db),{mode:0o600,flag:"wx"});await rename(tmp,file);}
 const find=(db,id)=>{const s=db.rows.find(w=>w.sourceId===id);require(s,"Unknown workflow");return s;};
 const token=s=>createHmac("sha256",tokenKey).update(JSON.stringify([s.sourceId,s.generation])).digest("base64url");
 const step=(db,s,type,actor,args={})=>{const next=engine.advance(s,{type,actor,at:clock(),expectedRevision:s.revision,operationId:randomBytes(18).toString("hex"),...args},config);db.rows[db.rows.indexOf(s)]=next;return next;};
 const write=(id,type,actor,args)=>exclusive(async()=>{const db=await read(),next=step(db,find(db,id),type,actor,args);await save(db);return engine.summary(next);});
 function authorize(s,value){const digest=typeof value==="string"&&/^[A-Za-z0-9_-]{43}$/.test(value)?hash(value):"";require(s.phase==="awaiting_director"&&s.review&&!s.review.usedAt&&!s.review.revokedAt&&Date.parse(s.review.expiresAt)>Date.parse(clock())&&digest.length===64&&timingSafeEqual(Buffer.from(digest),Buffer.from(s.review.tokenHash)),"Invalid or expired review link");}
 return {
  providers,
  importIntake(input){return exclusive(async()=>{require(input.synthetic===true,"Synthetic fixture required");const db=await read(),prior=db.rows.find(s=>s.sourceId===input.sourceId||s.externalRecordId===input.externalRecordId);if(prior){require(prior.sourceId===input.sourceId&&prior.externalRecordId===input.externalRecordId,"Conflicting identity");return engine.summary(prior);}const s=engine.initialize(input,config);db.rows.push(s);await save(db);return engine.summary(s);});},
  confirmRoute(id,staff,args){require(args.directorEmail.endsWith("@example.test"),"Synthetic recipient required");return write(id,"confirm_route",staff,args);},
  queueInitial(id){return exclusive(async()=>{const db=await read(),s=find(db,id);if(s.outbox.some(m=>m.kind==="initial"&&m.generation===s.generation))return engine.summary(s);const next=step(db,s,"queue_initial",worker,{tokenHash:hash(token(s)),expiresAt:new Date(Date.parse(clock())+30*86400000).toISOString()});await save(db);return engine.summary(next);});},
  checkDue(id){return write(id,"check_due",worker,{});},
  flushOne(id){return exclusive(async()=>{const db=await read();let s=find(db,id);const m=s.outbox.find(m=>m.generation===s.generation&&["queued","failed"].includes(m.status)&&m.attempts<3&&(!m.retryAt||Date.parse(m.retryAt)<=Date.parse(clock())));if(!m)return engine.summary(s);require(m.to.endsWith("@example.test"),"Synthetic recipient required");s=step(db,s,"claim",worker,{messageId:m.id});await save(db);let result;try{result=await providers.send({id:id+":"+m.id,to:m.to,kind:m.kind,reviewToken:token(s)});}catch{result={result:"uncertain"};}if(!["sent","failed","uncertain"].includes(result?.result)||result.result==="sent"&&!result.providerId)result={result:"uncertain"};s=step(db,s,"send_result",worker,{messageId:m.id,...result});await save(db);return engine.summary(s);});},
  reconcile(id,staff,args){return write(id,"reconcile_uncertain",staff,args);},
  getReview(id,value){return exclusive(async()=>{const s=find(await read(),id);authorize(s,value);return {sourceId:s.sourceId,district:s.verifiedDistrict,phase:s.phase};});},
  submitDecision(id,value,{decision,conversationConfirmed,followUpAt}){return exclusive(async()=>{const db=await read(),s=find(db,id);authorize(s,value);const next=step(db,s,"director_decision",{kind:"director",id:s.route.directorId},{decision,conversationConfirmed,followUpAt,tokenHash:hash(value)});await save(db);return engine.summary(next);});},
  processEnrollment(id){return exclusive(async()=>{const db=await read(),s=find(db,id);if(s.phase==="enrolled")return engine.summary(s);require(s.phase==="approved"&&s.enrollment?.status==="pending","No approved intake");const applicantId=await providers.enroll(s.sourceId,s.enrollment.id);const next=step(db,s,"enrollment_verified",worker,{applicantId});await save(db);return engine.summary(next);});},
  getWorkflow(id){return exclusive(async()=>engine.summary(find(await read(),id)));},
  listWorkflows(){return exclusive(async()=>(await read()).rows.map(engine.summary));}
 };
}
