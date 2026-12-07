// Explicit opt-in: creates an isolated office and sends only its generated sample records to Gemini.
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createApp} from '../server.mjs';
import {installDemo,demoPassword} from '../lib/demo.mjs';
const dir=await mkdtemp(join(tmpdir(),'kelvin-gemini-e2e-'));
const {server,store}=await createApp({dataDir:dir});
await installDemo(store);
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
let cookie='',csrf='';
async function api(path,method='GET',body){const response=await fetch(base+'/api'+path,{method,headers:{'Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf},body:body?JSON.stringify(body):undefined});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const data=await response.json();if(data.csrf)csrf=data.csrf;assert.ok(response.ok,`${path}: ${response.status} ${data.error||''}`);return data}
const results=[];const selected=process.argv[2];
try{
 await api('/login','POST',{email:'principal@kelvin.example',password:demoPassword});
 const cases=[
 ['Portfolio analyst','Use list_records for holdings and policies and wealth_summary. Check the equity policy using the data. Explain the current allocation in at most 150 words. Do not propose tasks.',['list_records','wealth_summary']],
 ['Liquidity planner','Use wealth_summary and list_records for payments. State available GBP cash, payment commitments and cash after commitments in at most 120 words. Do not propose tasks.',['wealth_summary','list_records']],
 ['Compliance monitor','Use list_records for deadlines and succession. Summarise internal review dates in at most 120 words. Do not invent statutory filing dates. Do not propose tasks.',['list_records']],
 ['Family office coordinator','Use list_records for families, members and tasks, name the Kelvin family members you found, then propose exactly one new review task using propose_task, titled "E2E verify sample balances" with owner "Office management", empty due date and a note to verify sample bank balances. Do not claim the task is created yet.',['list_records','propose_task']]
 ];
 let completed=0;for(const [agent,prompt,required]of cases.filter(c=>!selected||c[0]===selected)){if(completed++){const pause=Number(process.env.GEMINI_E2E_PAUSE_MS||62000);for(let remaining=pause;remaining>0;remaining-=30000)await delay(Math.min(remaining,30000))}const before=store.db.tasks.length;const run=await api('/agents/run','POST',{agent,prompt});results.push({agent,status:run.status,tools:run.trace.map(t=>t.tool),trace:run.trace,tokens:run.tokens,output:run.output,error:run.error});await mkdir('artifacts',{recursive:true});await writeFile('artifacts/demo-gemini-progress.json',JSON.stringify({at:new Date().toISOString(),dataset:'Complete Kelvin demo family',agents:results},null,2));if(run.status!=='Complete')console.log(JSON.stringify({agent,status:run.status,retries:run.retries,error:run.error,details:run.providerDetails}));assert.equal(run.status,'Complete',run.error);assert.ok(run.output.trim());if(agent==='Family office coordinator')for(const name of ['Alexander','Eleanor','Charlotte','James','Victoria'])assert.ok(run.output.includes(name),`Coordinator omitted ${name} from the requested family list`);for(const tool of required)assert.ok(run.trace.some(t=>t.tool===tool&&!t.error),`${agent} did not use ${tool}`);assert.equal(store.db.tasks.length,before,'Agent must not directly create tasks');console.log(`${agent}: PASS (${run.trace.map(t=>t.tool).join(', ')})`)}
 const state=await api('/state');const proposal=state.proposals.find(p=>p.record.name==='E2E verify sample balances'&&p.status==='Pending');if(!selected||selected==='Family office coordinator'){assert.ok(proposal,'Coordinator proposal missing');const accepted=await api(`/proposals/${proposal.id}/decision`,'POST',{decision:'Accept'});assert.ok(store.db.tasks.some(t=>t.id===accepted.recordId&&t.sourceProposal===proposal.id));}
 const report={dataset:'Complete Kelvin demo family',recordCounts:Object.fromEntries(Object.keys(store.db).filter(k=>Array.isArray(store.db[k])).map(k=>[k,store.db[k].length])),at:new Date().toISOString(),model:process.env.GEMINI_MODEL,environment:'Isolated complete Kelvin demo family with all sixteen collections and twelve stakeholder accounts',agents:results,proposalAcceptance:'PASS',persistedRuns:(await api('/state')).runs.length};
 await mkdir('artifacts',{recursive:true});await writeFile(selected?'artifacts/demo-gemini-single-e2e.json':'artifacts/demo-gemini-e2e.json',JSON.stringify(report,null,2));console.log(`PASS: ${results.length} live Gemini agent(s), authenticated API, saved runs, human proposal acceptance.`);
}finally{await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true})}
