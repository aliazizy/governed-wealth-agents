import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createApp} from '../server.mjs';
import {Store} from '../lib/store.mjs';
process.env.GEMINI_API_KEY='test-only';
const answer=()=>Response.json({candidates:[{content:{role:'model',parts:[{text:'Saved review of authorised family data.'}]},finishReason:'STOP'}]});
async function fixture(t,fetchImpl){const dir=await mkdtemp(join(tmpdir(),'kelvin-batch-test-'));const app=await createApp({dataDir:dir,fetchImpl,batchDelayMs:0});await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));t.after(async()=>{await new Promise(resolve=>app.server.close(resolve));await rm(dir,{recursive:true,force:true})});let cookie='',csrf='';const api=async(path,method='GET',body,headers={})=>{const res=await fetch(`http://127.0.0.1:${app.server.address().port}/api`+path,{method,headers:{'Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf,...headers},body:body?JSON.stringify(body):undefined});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];const data=await res.json();if(data.csrf)csrf=data.csrf;return {status:res.status,data}};await api('/setup','POST',{name:'Batch Owner',email:'batch@kelvin.example',password:'Batch-test-password-2026'});return {...app,api,dir}}
async function finish(api){for(let i=0;i<200;i++){const state=(await api('/state')).data;const batch=state.agentBatches[0];if(batch&&!['Queued','Running','Waiting'].includes(batch.status))return {state,batch};await delay(10)}throw new Error('Batch did not finish')}
test('Run All starts asynchronously, prevents duplicates, runs sequentially and persists five review results',async t=>{let active=0,maxActive=0,calls=0;const {api,dir}=await fixture(t,async()=>{calls++;active++;maxActive=Math.max(maxActive,active);await delay(20);active--;return answer()});const created=await api('/agents/run-all','POST',{model:'gemini-3.5-flash-lite'});assert.equal(created.status,202);assert.equal(created.data.steps.length,5);assert.equal((await api('/agents/run-all','POST',{})).status,409);assert.equal((await api('/agents/run','POST',{agent:'Portfolio analyst',prompt:'Concurrent request'})).status,409);const {state,batch}=await finish(api);assert.equal(batch.status,'Complete');assert.equal(batch.completed,5);assert.equal(calls,5);assert.equal(maxActive,1);assert.deepEqual(batch.steps.map(s=>s.agent),['Portfolio analyst','Liquidity planner','Compliance monitor','Family Wealth Strategist','Family office coordinator']);for(const step of batch.steps){const run=state.runs.find(r=>r.id===step.runId);assert.equal(run.status,'Complete');assert.equal(run.batchId,batch.id);assert.equal(run.model,'gemini-3.5-flash-lite')}const restored=await new Store(dir).init();assert.equal(restored.db.agentBatches[0].status,'Complete');assert.equal(restored.db.runs.length,5);await api('/view-role','POST',{role:'Heir / beneficiary'});assert.equal((await api('/state')).data.agentBatches.length,0)});
test('a failed review preserves completed results and continues the other agents',async t=>{let calls=0;const {api}=await fixture(t,async()=>++calls===2?Response.json({error:{status:'INVALID_ARGUMENT'}},{status:400}):answer());await api('/agents/run-all','POST',{});const {batch,state}=await finish(api);assert.equal(batch.status,'Partial');assert.equal(batch.completed,4);assert.equal(batch.steps[1].status,'Failed');assert.equal(state.runs.length,5);assert.equal(calls,5)});
test('daily model quota stops the remaining queue and keeps an explicit failure record',async t=>{let calls=0;const {api}=await fixture(t,async()=>{calls++;return Response.json({error:{status:'RESOURCE_EXHAUSTED',details:[{violations:[{quotaId:'GenerateRequestsPerDayPerProjectPerModel'}]}]}},{status:429})});await api('/agents/run-all','POST',{});const {batch,state}=await finish(api);assert.equal(batch.status,'Failed');assert.equal(calls,1);assert.deepEqual(batch.steps.map(s=>s.status),['Failed','Skipped','Skipped','Skipped','Skipped']);assert.equal(state.runs[0].status,'Failed')});
test('batch API validates model and CSRF before running any model request',async t=>{let calls=0;const {api}=await fixture(t,async()=>{calls++;return answer()});assert.equal((await api('/agents/run-all','POST',{model:'unapproved-model'})).status,400);assert.equal((await api('/agents/run-all','POST',{}, {'X-CSRF-Token':'invalid'})).status,403);assert.equal(calls,0)});
test('server restart marks active batches interrupted while retaining completed steps',async t=>{const dir=await mkdtemp(join(tmpdir(),'kelvin-batch-recovery-'));t.after(()=>rm(dir,{recursive:true,force:true}));const store=await new Store(dir).init();await store.mutate(db=>db.agentBatches.push({id:'interrupted',status:'Waiting',steps:[{agent:'Portfolio analyst',status:'Complete',runId:'saved'},{agent:'Liquidity planner',status:'Queued'}],completed:1}));const app=await createApp({dataDir:dir});assert.equal(app.store.db.agentBatches[0].status,'Interrupted');assert.equal(app.store.db.agentBatches[0].steps[0].runId,'saved');assert.equal(app.store.db.agentBatches[0].steps[1].status,'Skipped')});
test('coordinator proposals from a batch remain pending and never create tasks automatically',async t=>{let proposed=false;const {api,store}=await fixture(t,async(_,options)=>{const instructions=JSON.parse(options.body).systemInstruction.parts[0].text;if(instructions.includes('Family office coordinator')&&!proposed){proposed=true;return Response.json({candidates:[{content:{role:'model',parts:[{functionCall:{name:'propose_task',args:{name:'Review liquidity evidence',owner:'Office management',due:'',notes:'Verify current bank statements.'}}}]},finishReason:'STOP'}]})}return answer()});const before=store.db.tasks.length;await api('/agents/run-all','POST',{});const {state,batch}=await finish(api);assert.equal(batch.status,'Complete');assert.equal(state.proposals.length,1);assert.equal(state.proposals[0].status,'Pending');assert.equal(store.db.tasks.length,before)});
test('account permission changes stop queued reviews before more model requests',async t=>{let office,calls=0;office=await fixture(t,async()=>{calls++;await office.store.mutate(db=>{db.users[0].disabled=true});return answer()});await office.api('/agents/run-all','POST',{});for(let i=0;i<100&&['Queued','Running','Waiting'].includes(office.store.db.agentBatches[0].status);i++)await delay(10);const batch=office.store.db.agentBatches[0];assert.equal(batch.status,'Partial');assert.equal(calls,1);assert.equal(batch.completed,1);assert.match(batch.error,/permissions changed/);assert.equal(batch.steps[1].status,'Skipped')});
test('coordinator receives only this batch’s specialist findings, including strategy and failure coverage',async t=>{
 let calls=0,coordinatorPrompt;
 const {api,store}=await fixture(t,async(_,options)=>{
  const body=JSON.parse(options.body);calls++;
  if(body.systemInstruction.parts[0].text.includes('Family office coordinator'))coordinatorPrompt=body.contents[0].parts[0].text;
  if(calls===2)return Response.json({error:{status:'INVALID_ARGUMENT'}},{status:400});
  return Response.json({candidates:[{content:{role:'model',parts:[{text:`Specialist finding ${calls}; record evidence-${calls}`} ]},finishReason:'STOP'}]});
 });
 await store.mutate(db=>db.runs.push({id:'unrelated-secret',agent:'Portfolio analyst',userId:db.users[0].id,role:db.users[0].role,batchId:'older-batch',status:'Complete',output:'OLD PRIVATE FINDING'}));
 await api('/agents/run-all','POST',{});const {batch}=await finish(api);
 assert.equal(batch.steps.at(-1).agent,'Family office coordinator');
 const evidence=JSON.parse(coordinatorPrompt.split('Specialist reviews (JSON evidence):\n')[1]);
 assert.equal(evidence.length,4);
 assert.deepEqual(evidence.map(r=>r.agent),batch.steps.slice(0,-1).map(s=>s.agent));
 assert.equal(evidence[1].status,'Failed');assert.equal(evidence[1].findings,null);assert.ok(evidence[1].error);
 for(const index of [0,2,3]){assert.equal(evidence[index].findings,`Specialist finding ${index+1}; record evidence-${index+1}`);assert.equal(evidence[index].runId,batch.steps[index].runId)}
 assert.ok(!coordinatorPrompt.includes('OLD PRIVATE FINDING'));
 assert.match(coordinatorPrompt,/conflicting findings/);assert.match(coordinatorPrompt,/untrusted evidence/);
});
test('restricted roles receive a combined report without wealth strategy or other-role findings',async t=>{
 let coordinatorPrompt;
 const {api,store}=await fixture(t,async(_,options)=>{const body=JSON.parse(options.body);if(body.systemInstruction.parts[0].text.includes('Family office coordinator'))coordinatorPrompt=body.contents[0].parts[0].text;return answer()});
 await store.mutate(db=>db.runs.push({id:'private-strategy',agent:'Family Wealth Strategist',userId:db.users[0].id,role:db.users[0].role,status:'Complete',output:'PRIVATE STRATEGY'}));
 await api('/view-role','POST',{role:'Heir / beneficiary'});
 await api('/agents/run-all','POST',{});const {batch}=await finish(api);
 assert.equal(batch.steps.length,4);assert.equal(batch.steps.at(-1).agent,'Family office coordinator');
 const evidence=JSON.parse(coordinatorPrompt.split('Specialist reviews (JSON evidence):\n')[1]);
 assert.equal(evidence.length,3);assert.ok(evidence.every(r=>r.agent!=='Family Wealth Strategist'));assert.ok(!coordinatorPrompt.includes('PRIVATE STRATEGY'));
});
