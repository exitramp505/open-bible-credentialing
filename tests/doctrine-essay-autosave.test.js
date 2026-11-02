import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createDoctrineEssayAutosaver} from "../packages/shared/doctrine-essay-autosave.js";

const blank={score:null,graderNote:"",doctrinalConcern:false,concernNote:""};

test("essay drafts wait for a selected score, then save the full note",async()=>{
  const saved=[];
  const queue=createDoctrineEssayAutosaver({save:async(_id,draft)=>saved.push({...draft}),delayMs:60000});
  queue.initialize("essay",blank);
  queue.update("essay",{...blank,graderNote:"Needs clarification"});
  await queue.flushAll();
  assert.equal(saved.length,0);
  assert.equal(queue.hasUnsavedChanges(),true);
  queue.update("essay",{...blank,score:4,graderNote:"Needs clarification"});
  await queue.flushAll();
  assert.equal(saved.length,1);
  assert.equal(saved[0].graderNote,"Needs clarification");
  assert.equal(queue.hasUnsavedChanges(),false);
});

test("autosave serializes writes and preserves edits made during an in-flight save",async()=>{
  const saved=[];
  let releaseFirst;
  let count=0;
  const queue=createDoctrineEssayAutosaver({save:async(_id,draft)=>{
    saved.push({...draft});
    count+=1;
    if(count===1)await new Promise(resolve=>{releaseFirst=resolve;});
  },delayMs:60000});
  queue.initialize("essay",blank);
  queue.update("essay",{...blank,score:5},true);
  queue.update("essay",{...blank,score:6,graderNote:"More accurate note",doctrinalConcern:true});
  const done=queue.flushAll();
  releaseFirst();
  await done;
  assert.equal(saved.length,2);
  assert.equal(saved[0].score,5);
  assert.deepEqual(saved[1],{...blank,score:6,graderNote:"More accurate note",doctrinalConcern:true});
  assert.equal(queue.hasUnsavedChanges(),false);
});

test("failed saves remain dirty and can be retried",async()=>{
  let attempts=0;
  const states=[];
  const queue=createDoctrineEssayAutosaver({save:async()=>{
    attempts++;
    if(attempts===1)throw new Error("Network unavailable");
  },onStatus:(_id,status)=>states.push(status),delayMs:60000});
  queue.initialize("essay",blank);
  queue.update("essay",{...blank,score:1});
  await assert.rejects(queue.flushAll(),/Network unavailable/);
  assert.equal(queue.hasUnsavedChanges(),true);
  assert.ok(states.includes("error"));
  await queue.flush("essay");
  assert.equal(attempts,2);
  assert.equal(queue.hasUnsavedChanges(),false);
});

test("applicant essay grading uses clickable scores, one note, autosave and explicit finalization",()=>{
  const code=fs.readFileSync(new URL("../apps/web/src/staff/ApplicantDoctrineStep.tsx",import.meta.url),"utf8");
  assert.match(code,/doctrine-score-picker/);
  assert.match(code,/aria-pressed/);
  assert.match(code,/createDoctrineEssayAutosaver/);
  assert.match(code,/flushAll\(\)/);
  assert.match(code,/Finalize doctrine grading/);
  assert.doesNotMatch(code,/Save essay score|Concern note<textarea/);
});
