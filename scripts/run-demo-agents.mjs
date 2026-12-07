// Runs against the app's real HTTP API. Results remain in its persistent AI workspace.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {demoPassword,demoVersion} from '../lib/demo.mjs';
const base='http://127.0.0.1:3000';
let cookie='',csrf='';
async function api(path,method='GET',body){const res=await fetch(base+'/api'+path,{method,headers:{'Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf},body:body?JSON.stringify(body):undefined});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];const data=await res.json();if(data.csrf)csrf=data.csrf;assert.ok(res.ok,`${path}: ${res.status} ${data.error||''}`);return data}
async function pause(ms){for(let left=ms;left>0;left-=30000)await delay(Math.min(left,30000))}
await api('/login','POST',{email:'principal@kelvin.example',password:demoPassword});
const state=await api('/state');
assert.equal(state.settings.demoVersion,demoVersion,'The app must contain the Kelvin demo');
for(const [collection,rows]of Object.entries(state.records))assert.ok(rows.every(r=>r.demo===demoVersion),`Non-demo records in ${collection}; refusing to send them to Gemini`);
const requests=[
 ['Portfolio analyst','Prepare a review of the fictional Kelvin family portfolio for the AI workspace. Use current holdings, saved cash accounts, investment policies and wealth_summary. Compare each asset allocation with its recorded range, identify valuation and diversification questions, and distinguish unrealised return on cost from annualised performance. Cite record names and IDs. Give a concise executive summary followed by findings and items for human review. Do not propose tasks.'],
 ['Liquidity planner','Prepare a liquidity review of the fictional Kelvin family for the AI workspace. Read saved cash accounts, payment requests, liabilities and wealth_summary. State available cash, pending plus approved payment commitments, and cash remaining after those commitments in GBP. Explain the manual FX assumptions, account-level currency needs, private-market capital call and upcoming distributions. Do not double count a grant and its corresponding payment request. Cite source records and distinguish stored balances from live verified cash. Do not propose tasks.'],
 ['Compliance monitor','Prepare an internal compliance and succession review of the fictional Kelvin family for the AI workspace. Read deadlines, succession tasks, meetings and document metadata. Prioritise open reviews by due date and owner, separate completed items, and identify evidence that advisers should verify. Internal dates must not be presented as statutory deadlines; document metadata must not be presented as proof that you read file contents. Cite names and IDs. Do not propose tasks.'],
 ['Family office coordinator','Prepare a family-office briefing for the fictional Kelvin family in the AI workspace. Read the family profile, all five members, existing tasks, meetings, payment requests and grants. Name the family members and explain the top cross-functional priorities, responsible stakeholders and upcoming decisions. Cite records. Propose at most two useful new review tasks with propose_task only if they are not already covered by an existing task; proposals must remain pending human approval. Do not create tasks, approve requests, move funds or claim any external action occurred.']
];
let report={startedAt:new Date().toISOString(),workspace:'Kelvin Family Office — persisted app at localhost:3000',account:'principal@kelvin.example',data:'Fictional Kelvin demo records only',runs:[]};
await mkdir('artifacts',{recursive:true});
const path='artifacts/saved-demo-agent-reviews.json';try{report=JSON.parse(await readFile(path,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}const pendingRequests=requests.filter(([agent,prompt])=>!state.runs.some(r=>r.agent===agent&&r.prompt===prompt&&r.status==='Complete'));
for(const [index,[agent,prompt]]of pendingRequests.entries()){
 if(index){console.log('Waiting for the next Gemini quota window.');await pause(62000)}
 console.log(`Starting ${agent}`);
 let run=await api('/agents/run','POST',{agent,prompt,...(process.env.REVIEW_MODEL?{model:process.env.REVIEW_MODEL}:{})});
 if(run.status==='Failed'&&run.providerDetails?.quotaIds?.some(id=>/perminute/i.test(id))&&!run.proposals?.length){const seconds=Math.max(62,run.providerDetails.retryAfterSeconds||0);if(seconds<=120){console.log(`${agent}: waiting ${seconds}s for provider quota before one retry`);await pause(seconds*1000);run=await api('/agents/run','POST',{agent,prompt})}}
 report.runs.push({id:run.id,agent:run.agent,status:run.status,model:run.model,tokens:run.tokens,proposals:run.proposals,startedAt:run.startedAt,finishedAt:run.finishedAt,error:run.error});
 await writeFile(path,JSON.stringify(report,null,2));
 assert.equal(run.status,'Complete',`${agent}: ${run.error}`);
 assert.ok(run.output?.trim(),`${agent}: no findings saved`);
 console.log(JSON.stringify({agent,status:run.status,id:run.id,proposals:run.proposals.length}));
 const saved=await api('/state');assert.ok(saved.runs.some(r=>r.id===run.id&&r.status==='Complete'&&r.output===run.output),'Completed run missing from workspace');
 for(const id of run.proposals)assert.equal(saved.proposals.find(p=>p.id===id)?.status,'Pending','Agent proposals must remain pending review');
}
report.finishedAt=new Date().toISOString();await writeFile(path,JSON.stringify(report,null,2));console.log('All four completed reviews are saved in the app AI workspace.');
