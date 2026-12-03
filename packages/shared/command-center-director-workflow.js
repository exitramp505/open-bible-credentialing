// Isolated, synthetic-only state machine. No live provider, production data, or scheduling.
function createDirectorWorkflow(){
 const DAY=86400000, decisions=["approve","additional_contact","decline"], districts=["Great Lakes","IND-OH","Mid-OH","Allegheny","Atlantic","South"];
 const copy=v=>JSON.parse(JSON.stringify(v));
 const require=(condition,message)=>{if(!condition)throw new Error(message);};
 const time=v=>{const n=Date.parse(v);require(Number.isFinite(n),"Invalid timestamp");return n;};
 const email=v=>typeof v==="string"&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
 const safeId=v=>typeof v==="string"&&v.length>0&&v.length<=160&&!/[\x00-\x1f]/.test(v);
 const hash=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
 const add=(s,at,type,extra={})=>s.audit.push({at,type,...extra});
 const message=(s,id)=>{const m=s.outbox.find(v=>v.id===id);require(m,"Unknown message");return m;};
 const cancel=(s,at)=>{for(const m of s.outbox)if(["queued","failed"].includes(m.status)){m.status="cancelled";m.updatedAt=at;}if(s.review)s.review.revokedAt=at;};
 const validateConfig=c=>{require(c?.mode==="synthetic_test","Workflow is disabled outside isolated synthetic tests");const reminder=c.reminderDays??7, escalation=c.escalationDays??14;require(Number.isInteger(reminder)&&reminder>0&&Number.isInteger(escalation)&&escalation>reminder,"Invalid reminder configuration");return {reminder,escalation};};
 function initialize(input,c){
  validateConfig(c);
  require(input.synthetic===true,"Synthetic fixture required");
  require(safeId(input.sourceId)&&safeId(input.externalRecordId),"Source identifiers required");
  time(input.receivedAt);
  const s={sourceId:input.sourceId,externalRecordId:input.externalRecordId,receivedAt:input.receivedAt,selectedDistrict:String(input.selectedDistrict||""),verifiedDistrict:null,route:null,phase:"routing_review",revision:0,generation:0,legacyHold:!!(input.existingApplicant||input.existingNotice||input.preCutover),review:null,outbox:[],audit:[],operations:{},decision:null,enrollment:null,escalated:false};
  add(s,input.receivedAt,"intake.imported",{legacyHold:s.legacyHold});
  return s;
 }
 function advance(previous,cmd,c){
  const config=validateConfig(c);
  require(safeId(cmd.operationId),"Stable operation ID required");time(cmd.at);
  const s=copy(previous);
  const signature=JSON.stringify(cmd);
  if(Object.prototype.hasOwnProperty.call(s.operations,cmd.operationId)){
   require(s.operations[cmd.operationId]===signature,"Operation ID reused with different arguments");
   return s;
  }
  require(cmd.expectedRevision===s.revision,"Stale workflow revision");
  const staff=()=>require(cmd.actor?.kind==="staff"&&safeId(cmd.actor.id),"Staff authorization required");
  const worker=()=>require(cmd.actor?.kind==="worker"&&safeId(cmd.actor.id),"Worker authorization required");
  const mint=()=>{
   require(hash(cmd.tokenHash),"Valid review token digest required");
   require(time(cmd.expiresAt)>time(cmd.at)&&time(cmd.expiresAt)-time(cmd.at)<=30*DAY,"Invalid token expiration");
   s.review={tokenHash:cmd.tokenHash,expiresAt:cmd.expiresAt,usedAt:null,revokedAt:null,generation:s.generation};
  };
  switch(cmd.type){
   case "confirm_route":{
    staff();require(["routing_review","ready_to_notify","awaiting_director","additional_contact","notification_problem"].includes(s.phase),"Routing is closed");
    require(districts.includes(cmd.district)&&safeId(cmd.directorId)&&email(cmd.directorEmail),"Verified district and director required");
    require(typeof cmd.reason==="string"&&cmd.reason.trim().length>0&&cmd.reason.length<=500,"Routing rationale required");
    require(!s.outbox.some(m=>m.status==="sending"||m.status==="uncertain"),"Resolve uncertain send before reassignment");
    const alreadyNotified=s.outbox.some(m=>m.status==="sent"||m.status==="bounced");
    if(alreadyNotified||s.legacyHold)require(cmd.confirmPriorNotice===true,"Explicit prior-notification reconciliation required");
    cancel(s,cmd.at);s.generation++;s.verifiedDistrict=cmd.district;s.route={directorId:cmd.directorId,email:cmd.directorEmail};s.legacyHold=false;s.phase="ready_to_notify";s.escalated=false;s.decision=null;
    add(s,cmd.at,"route.confirmed",{actor:cmd.actor.id,district:cmd.district,reason:cmd.reason});break;
   }
   case "queue_initial":{
    worker();require(s.phase==="ready_to_notify"&&!s.legacyHold&&s.route,"Workflow not cleared to notify");
    require(!s.outbox.some(m=>m.generation===s.generation&&m.kind==="initial"),"Initial notice already exists");
    mint();s.outbox.push({id:"initial:"+s.generation,kind:"initial",generation:s.generation,to:s.route.email,status:"queued",attempts:0,createdAt:cmd.at,updatedAt:cmd.at});
    add(s,cmd.at,"notice.queued");break;
   }
   case "claim":{
    worker();const m=message(s,cmd.messageId);require(m.generation===s.generation&&["queued","failed"].includes(m.status),"Message cannot be claimed");
    require(!s.review?.revokedAt&&!s.review?.usedAt&&time(s.review.expiresAt)>time(cmd.at),"Review token invalid or expired");
    require(m.attempts<3,"Retry limit reached");require(!m.retryAt||time(m.retryAt)<=time(cmd.at),"Retry not due");
    m.status="sending";m.attempts++;m.updatedAt=cmd.at;add(s,cmd.at,"notice.claimed",{messageId:m.id,attempt:m.attempts});break;
   }
   case "send_result":{
    worker();const m=message(s,cmd.messageId);require(m.status==="sending","Message has no active claim");require(["sent","failed","uncertain"].includes(cmd.result),"Invalid result");
    if(cmd.result==="sent")require(safeId(cmd.providerId),"Provider message ID required");
    m.status=cmd.result;m.updatedAt=cmd.at;
    if(cmd.result==="sent"){m.providerId=cmd.providerId;m.sentAt=cmd.at;if(m.kind==="initial"){s.phase="awaiting_director";s.awaitingSince=cmd.at;}else if(s.phase==="notification_problem")s.phase="awaiting_director";}
    else if(cmd.result==="failed"){m.retryAt=new Date(time(cmd.at)+Math.min(60,5*2**(m.attempts-1))*60000).toISOString();if(m.attempts>=3)s.phase="notification_problem";}
    else{s.phase="notification_problem";}
    add(s,cmd.at,"notice."+cmd.result,{messageId:m.id});break;
   }
   case "reconcile_uncertain":{
    staff();const m=message(s,cmd.messageId);require(["uncertain","sending"].includes(m.status),"No uncertain send to reconcile");
    require(typeof cmd.evidence==="string"&&cmd.evidence.trim().length>0&&cmd.evidence.length<=500,"Verified reconciliation evidence required");
    require(["sent","not_sent"].includes(cmd.result),"Explicit reconciliation outcome required");
    if(cmd.result==="sent"){require(safeId(cmd.providerId),"Verified Gmail message ID required");m.status="sent";m.providerId=cmd.providerId;m.sentAt=cmd.at;s.phase="awaiting_director";if(m.kind==="initial")s.awaitingSince=cmd.at;}
    else{m.status="failed";m.retryAt=cmd.at;s.phase=m.kind==="initial"?"ready_to_notify":"awaiting_director";}m.updatedAt=cmd.at;
    add(s,cmd.at,"notice.reconciled",{actor:cmd.actor.id,messageId:m.id,result:cmd.result,evidence:cmd.evidence});break;
   }
   case "bounce":{
    worker();const m=message(s,cmd.messageId);require(m.status==="sent"&&safeId(cmd.evidenceId),"Verified bounce evidence required");m.status="bounced";m.updatedAt=cmd.at;s.phase="notification_problem";cancel(s,cmd.at);add(s,cmd.at,"notice.bounced",{messageId:m.id,evidenceId:cmd.evidenceId});break;
   }
   case "check_due":{
    worker();if(s.phase!=="awaiting_director")break;const elapsed=time(cmd.at)-time(s.awaitingSince);
    if(elapsed>=config.escalation*DAY){if(!s.escalated){s.escalated=true;add(s,cmd.at,"director.escalation_due");}break;}
    if(elapsed>=config.reminder*DAY&&!s.outbox.some(m=>m.generation===s.generation&&m.kind==="reminder")){
     if(s.review.revokedAt||s.review.usedAt||time(s.review.expiresAt)<=time(cmd.at)){s.phase="notification_problem";add(s,cmd.at,"review.expired");break;}
     s.outbox.push({id:"reminder:"+s.generation,kind:"reminder",generation:s.generation,to:s.route.email,status:"queued",attempts:0,createdAt:cmd.at,updatedAt:cmd.at});add(s,cmd.at,"reminder.queued");
    }break;
   }
   case "director_decision":{
    require(cmd.actor?.kind==="director"&&cmd.actor.id===s.route?.directorId,"Assigned director required");
    require(s.phase==="awaiting_director"&&s.review&&!s.review.usedAt&&!s.review.revokedAt&&s.review.generation===s.generation&&time(s.review.expiresAt)>time(cmd.at)&&hash(cmd.tokenHash)&&cmd.tokenHash===s.review.tokenHash,"Invalid or expired decision authorization");
    require(decisions.includes(cmd.decision),"Invalid director decision");require(cmd.conversationConfirmed===true,"Initial conversation must be confirmed");
    require(!s.outbox.some(m=>m.status==="sending"||m.status==="uncertain"),"Resolve message in flight before accepting decision");
    s.review.usedAt=cmd.at;cancel(s,cmd.at);s.decision={value:cmd.decision,at:cmd.at,directorId:cmd.actor.id};s.phase=cmd.decision==="approve"?"approved":cmd.decision==="decline"?"declined":"additional_contact";
    if(cmd.decision==="additional_contact"){require(cmd.followUpAt&&time(cmd.followUpAt)>time(cmd.at),"Follow-up date required");s.followUpAt=cmd.followUpAt;}
    if(cmd.decision==="approve")s.enrollment={id:"enroll:"+s.sourceId,status:"pending"};
    add(s,cmd.at,"director.decision",{decision:cmd.decision,directorId:cmd.actor.id});break;
   }
   case "enrollment_verified":{
    worker();require(s.phase==="approved"&&s.enrollment?.status==="pending"&&safeId(cmd.applicantId),"No approved intake awaiting enrollment");s.enrollment.status="verified";s.enrollment.applicantId=cmd.applicantId;s.phase="enrolled";add(s,cmd.at,"intake.enrollment_verified");break;
   }
   default:throw new Error("Unsupported workflow operation");
  }
  s.operations[cmd.operationId]=signature;s.revision++;return s;
 }
 function summary(s){return {sourceId:s.sourceId,phase:s.phase,selectedDistrict:s.selectedDistrict,verifiedDistrict:s.verifiedDistrict,recipient:s.route?.email??null,legacyHold:s.legacyHold,revision:s.revision,escalated:s.escalated,followUpAt:s.followUpAt??null,decision:s.decision,enrollment:s.enrollment,messages:s.outbox.map(({id,kind,status,attempts,sentAt,providerId,retryAt})=>({id,kind,status,attempts,sentAt,providerId,retryAt})),audit:s.audit};}
 return {initialize,advance,summary};
}
export {createDirectorWorkflow};
