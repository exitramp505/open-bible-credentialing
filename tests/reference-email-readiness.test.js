import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {referenceEmailReady, referenceSendingError} from "../netlify/functions/_reference-server.js";
import referenceSend from "../netlify/functions/reference-send.js";

const file=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const production={deploy:{context:"production"}};
const preview={deploy:{context:"deploy-preview"}};

async function mockNetlify(values,callback){
  const original=globalThis.Netlify;
  globalThis.Netlify={env:{get:(key)=>values[key]}};
  try{return await callback();}
  finally{if(original===undefined)delete globalThis.Netlify;else globalThis.Netlify=original;}
}

const configured={
  RESEND_API_KEY:"test-api-key",
  RESEND_FROM:"Open Bible Credentials <credentialing@credentials.openbibleeast.org>",
  SUPABASE_URL:"https://example.supabase.co",
  SUPABASE_SECRET_KEY:"test-backend-secret"
};

test("production reference sending works without the obsolete missing enable flag", async()=>{
  await mockNetlify(configured,async()=>{
    assert.equal(referenceEmailReady(),true);
    assert.equal(referenceSendingError(production),null);
    // No network calls or real emails: the handler must get past configuration
    // and reach the standard authentication check.
    const request=new Request("https://open-bible-credentialing.netlify.app/api/reference-send",{
      method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({applicationId:"not-authorized"})
    });
    const response=await referenceSend(request,production);
    assert.equal(response.status,401);
    assert.match((await response.json()).error,/Sign in again/);
  });
});

test("preview and branch deployments cannot send reference emails even if keys are accidentally present",async()=>{
  await mockNetlify(configured,async()=>{
    for(const ctx of [preview,{deploy:{context:"branch-deploy"}},{}]){
      const reason=referenceSendingError(ctx);
      assert.match(reason,/live Credentialing website/);
      const request=new Request("https://deploy-preview-71--open-bible-credentialing.netlify.app/api/reference-send",{
        method:"POST",headers:{"content-type":"application/json"},body:"{}"
      });
      const response=await referenceSend(request,ctx);
      assert.equal(response.status,409);
      assert.match((await response.json()).error,/live Credentialing website/);
    }
  });
});

test("backend credentials and configured sender are prerequisites; a deliberate disabled switch still blocks email",async()=>{
  await mockNetlify({...configured,SUPABASE_SECRET_KEY:undefined},async()=>{
    assert.equal(referenceEmailReady(),false);
    assert.match(referenceSendingError(production),/temporarily unavailable/);
  });
  await mockNetlify({...configured,RESEND_API_KEY:undefined},async()=>{
    assert.equal(referenceEmailReady(),false);
  });
  await mockNetlify({...configured,REFERENCE_EMAIL_MODE:"disabled"},async()=>{
    assert.equal(referenceEmailReady(),false);
  });
  await mockNetlify({...configured,REFERENCE_EMAIL_MODE:"live"},async()=>{
    assert.equal(referenceEmailReady(),true);
  });
});

test("applicant previews have a clear live-site link and cannot trigger production sends",()=>{
 const page=file("apps/web/src/applicant/LiveReferences.tsx");
 assert.match(page,/onPreview/);
 assert.match(page,/live Credentialing website/);
 assert.match(page,/https:\/\/open-bible-credentialing\.netlify\.app\/me\/references/);
 assert.match(page,/disabled=\{busy \|\| onPreview\}/);
 const handler=file("netlify/functions/reference-send.js");
 assert.match(handler,/referenceSendingError\(context\)/);
 assert.match(handler,/if \(unavailable\) return json\(409/);
});

test("replacement, reminder and background batch sending share the same safe production contract",()=>{
 for(const path of ["netlify/functions/reference-remind.js","netlify/functions/reference-replace.js"]){
  const body=file(path);
  assert.match(body,/referenceSendingError\(context\)/);
  assert.match(body,/if \(unavailable\) return json\(409/);
 }
 const batch=file("netlify/functions/jobs-reference-reminders.js");
 assert.match(batch,/REFERENCE_AUTO_REMINDERS/);
 assert.match(batch,/!== "live"/);
});
