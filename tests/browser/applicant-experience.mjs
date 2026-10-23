import { chromium } from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:4173';
const projectRef = process.env.QA_SUPABASE_REF || 'fixture';
const out = new URL('./artifacts/', import.meta.url).pathname; fs.mkdirSync(out,{recursive:true});
const browser = await chromium.launch({headless:true, ...(process.env.QA_BROWSER_EXECUTABLE ? {executablePath:process.env.QA_BROWSER_EXECUTABLE} : {})});
const context = await browser.newContext();
const user={id:'fixture-user',email:'applicant@example.test',aud:'authenticated',role:'authenticated'};
await context.addInitScript(({user,projectRef})=>{ if(window.top!==window)return; if(location.pathname==='/'||location.pathname==='/login'||location.pathname.startsWith('/invite/')) {localStorage.removeItem(`sb-${projectRef}-auth-token`);return;} localStorage.setItem(`sb-${projectRef}-auth-token`,JSON.stringify({access_token:'fixture-token',refresh_token:'fixture-refresh',expires_at:Math.floor(Date.now()/1000)+3600,user})); },{user,projectRef});
let submitted=false;let mode='home'; const saves=[]; const actions=[];const errors=[];
const questions=Array.from({length:6},(_,i)=>({id:`q${i}`,questionKey:`q${i}`,topicKey:i<3?'scripture':'ministry',topicLabel:i<3?'The Scriptures':'The Church',sortOrder:i+1,questionType:i<3?'objective':'essay',prompt:i<3?'Which statement describes the authority of Scripture?':'Describe how this conviction shapes your ministry.',expectedSelectionCount:i<3?1:null,selectionLimit:1,options:[{key:'A',text:i<3?'Scripture is the inspired Word of God.':'Reflect on the role of the church in making disciples.'},{key:'B',text:i<3?'Scripture is only a historical record.':'Describe a practical expression of serving together.'}],response:null}));
let deadline=new Date(Date.now()+10800000).toISOString();
const applicant={applicationId:'a',personId:'p',displayId:'OB-100',name:'Jordan Williams',email:user.email,workflowState:'active_pathway',regionCode:'east',applicationFormStatus:'submitted',applicationFormAnswers:{},gettingAcquaintedAnswers:{},divorceRemarriage:[]};
const blocks=[{id:'b1',blockType:'heading',content:{text:'A shared calling'}},{id:'b2',blockType:'paragraph',content:{text:'Credentialing recognizes your calling to ministry and connects you with a community of Open Bible leaders. Take time to explore these foundations and reflect on your ministry.'}},{id:'b3',blockType:'callout',content:{text:'You can return to this lesson at any time.'}}];
const step=(stepKey,title,route=null)=>({stepKey,title,description:'Discover the foundations of ministry with Open Bible Churches.',stepType:route?'form':'content',ownerKind:'applicant',nativeRoute:route,externalUrl:null,complete:false,blocks:route?[]:blocks});
const pathway={applicationId:'a',sections:[{sectionKey:'welcome',title:'1. Welcome to Open Bible',description:'Get to know the family you are joining.',steps:[step('intro','Welcome to your pathway'),{...step('history','Our story'),complete:true}]},{sectionKey:'application',title:'2. Your application',steps:[step('application','Application for Ministerial Credentials','/me/application'),step('uploads','Supporting documents','/me/uploads'),{...step('application_fee','Application fee'),stepType:'payment',externalUrl:'https://example.test/pay'}]},{sectionKey:'references',title:'3. References',steps:[step('references','Ministerial references','/me/references')]},{sectionKey:'doctrine',title:'4. Doctrine',steps:[step('doctrine','Doctrine assessment','/me/doctrine')]},{sectionKey:'review',title:'5. Final requirements',steps:[step('sit','SIT waiver','/me/sit-waiver')]}]};
const refs={referenceSetId:'r',status:'in_progress',pastorAvailable:true,submittedCoreCount:1,requests:['Taylor Johnson','Alex Martinez','Morgan Smith'].map((name,i)=>({id:`r${i}`,slotNumber:i+1,recipientName:name,recipientEmail:`reference${i}@example.test`,recipientPhone:'5555550123',referenceType:i?'employer':'pastor',status:i?'sent':'submitted',sentAt:new Date().toISOString(),submittedAt:i?null:new Date().toISOString(),reminderCount:i===1?1:0,lastReminderAt:i===1?new Date().toISOString():null}))};
await context.route('**/*',async route=>{
 const url=new URL(route.request().url());
 if(url.hostname.endsWith('.supabase.co')){
  let data=null;const rpc=url.pathname.split('/').pop();
  if(url.pathname.includes('/auth/')) data=user;
  else if(url.pathname.includes('/storage/')) data=['photo','resume','transcripts'].map(kind=>({name:`${kind}__sample.pdf`,id:kind}));
  else if(rpc==='current_staff_context')data=mode==='staff'?{roles:[{role:'regional_administrator',regionCode:'east'}]}:null;
  else if(rpc==='current_staff_applicant_queue')data=[];
  else if(rpc==='current_applicant_context')data={...applicant,applicationFormStatus:mode==='application'?'draft':'submitted'};
  else if(rpc==='current_applicant_pathway')data=pathway;
  else if(rpc==='current_applicant_reference_context')data=mode==='references-initial'?null:refs;
  else if(rpc==='current_applicant_reference_reminder_history')data=[];
  else if(rpc==='current_applicant_doctrine_context')data={canStart:true,attempt:mode==='doctrine-before'?null:{id:'attempt',attemptNumber:1,status:submitted?'awaiting_grading':'in_progress',expiresAt:deadline},assessment:{title:'Doctrine assessment',instructions:'Use only your Bible. Answers save automatically.',questions}};
  else if(rpc==='save_applicant_doctrine_response'){saves.push(route.request().postDataJSON());data=new Date().toISOString();}
  else if(rpc==='current_applicant_fee_status')data={status:'not_reported'};
  else if(rpc==='current_applicant_background_check_context')data={status:'not_requested'};
  else if(rpc==='current_applicant_sit_waiver_context')data={status:'not_started',screening:mode==='waiver-qualifying'?{hasSecularIncome:true,ministryOtherThanLeadPastor:true,attendsAffiliatedOpenBibleChurch:true}:{},answers:{}};
  else if(rpc==='current_account_settings')data={name:'Jordan Williams',email:user.email,isStaff:false};
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
 }
 if(url.pathname==='/api/applicant-invite-details')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({email:user.email})});
 if(url.pathname.startsWith('/api/')) {actions.push(route.request().postDataJSON());if(['submit','expire'].includes(route.request().postDataJSON()?.action))submitted=true;return route.fulfill({status:200,contentType:'application/json',body:'{}'});}
 if(['fonts.googleapis.com','fonts.gstatic.com'].includes(url.hostname))return route.continue();
 if(url.origin===new URL(base).origin)return route.continue();
 // No outbound service calls during fixture QA.
 return route.abort();
});
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
const screens=[['home','/me'],['lesson','/me/pathway/welcome/intro'],['application','/me/application'],['uploads','/me/uploads'],['references-initial','/me/references'],['references-sent','/me/references'],['fee','/me/pathway/application/application_fee'],['waiver','/me/sit-waiver'],['settings','/account/settings'],['doctrine','/me/doctrine'],['doctrine-before','/me/doctrine'],['login','/login'],['waiver-qualifying','/me/sit-waiver'],['password','/account/password'],['invite','/invite/fixture-long-private-token-123456789'],['public','/'],['staff','/staff']];
const results=[];
for(const [name,path] of screens){ mode=name;for(const width of [320,390,430,768,820,1024,1440]){
 await page.setViewportSize({width,height:1000});await page.goto(base+path);await page.waitForTimeout(250);await page.evaluate(()=>document.fonts.ready);
 const title=await page.locator('h1').first().innerText();
 const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
 const unlabelled=await page.locator('input:not([type=hidden]),select,textarea').evaluateAll(nodes=>nodes.filter(n=>!n.labels?.length&&!n.getAttribute('aria-label')&&!n.getAttribute('aria-labelledby')&&!n.getAttribute('placeholder')).map(n=>({tag:n.tagName,type:n.type})));
 results.push({name,width,title,overflow:layout.scroll>width,unlabelled});
 if([390,820,1440].includes(width))await page.screenshot({path:`${out}${name}-${width}.png`,fullPage:true});
}}
mode='doctrine';await page.setViewportSize({width:1440,height:1000});await page.goto(base+'/me/doctrine');await page.waitForTimeout(250);await page.evaluate(()=>document.fonts.ready);
await page.locator('input[type=radio]').first().check();await page.getByRole('button',{name:'Next section →'}).click();await page.locator('textarea').first().fill('My response stays saved when I move between sections.');await page.locator('.applicant-step-nav li button').last().click();await page.waitForTimeout(600);
assert(saves.some(s=>s.p_question_id==='q0'&&s.p_selected_option_keys[0]==='A'));
assert(saves.some(s=>s.p_question_id==='q3'&&s.p_essay_text.includes('stays saved')));
assert(await page.getByRole('button',{name:'Submit doctrine assessment',exact:true}).isDisabled());
await page.screenshot({path:`${out}doctrine-review.png`,fullPage:true});

await page.locator('.applicant-step-nav li button').first().click();assert(await page.locator('input[type=radio]').first().isChecked());
assert.equal(actions.length,0);
// Fill every response through the real controls, then submit only to the fixture interceptor.
for(let i=0;i<4;i++) {
 await page.locator('.applicant-step-nav li button').nth(i).click();
 for(const question of await page.locator('.question-card').all()) {
  await question.locator('input[type=radio]').first().check();
  if(await question.locator('textarea').count())await question.locator('textarea').fill('A complete fixture response.');
 }
}
await page.locator('.applicant-step-nav li button').last().click();
assert(await page.getByRole('button',{name:'Submit doctrine assessment',exact:true}).isEnabled());
await page.getByRole('button',{name:'Submit doctrine assessment',exact:true}).click();
await page.getByRole('heading',{name:'Submitted — awaiting doctrinal review'}).waitFor();
assert.equal(actions.filter(a=>a.action==='submit').length,1);
assert.equal(new Set(saves.map(s=>s.p_question_id)).size,6);
// Server deadline still expires automatically after moving to final review.
submitted=false;deadline=new Date(Date.now()+2500).toISOString();
await page.goto(base+'/me/doctrine');
await page.locator('.applicant-step-nav li button').last().click();
await page.getByRole('heading',{name:'Submitted — awaiting doctrinal review'}).waitFor();
assert.equal(actions.filter(a=>a.action==='expire').length,1);
assert.equal(actions.filter(a=>a.action==='start').length,0);
// Keyboard entry and 200% zoom reflow on the production build.
mode='settings';await page.goto(base+'/account/settings');
await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').innerText(),'Skip to main content');
await page.keyboard.press('Enter');assert.equal(await page.locator(':focus').getAttribute('id'),'main-content');
await page.evaluate(()=>{document.body.style.zoom='2';});
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
await page.screenshot({path:`${out}settings-200-percent.png`,fullPage:true});
fs.writeFileSync(`${out}results.json`,JSON.stringify({results,errors,saves,actions},null,2));
assert.deepEqual(errors, []);
assert.equal(results.filter(r=>r.overflow && r.name!=="staff").length,0);
console.log(JSON.stringify({screens:results.length,overflow:results.filter(r=>r.overflow),errors,autosaveRequests:saves.length,actions},null,2));
await browser.close();
