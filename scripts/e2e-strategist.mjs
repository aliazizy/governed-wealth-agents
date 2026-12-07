// Explicit opt-in: real Gemini calls, isolated fictional family only; no cloud or local user records are read.
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server.mjs';
import {installDemo,demoPassword} from '../lib/demo.mjs';
const dir=await mkdtemp(join(tmpdir(),'kelvin-strategist-live-'));
const {server,store}=await createApp({dataDir:dir});await installDemo(store);
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let cookie='',csrf='';
async function api(path,method='GET',body){const res=await fetch(`http://127.0.0.1:${server.address().port}/api`+path,{method,headers:{'Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf},body:body?JSON.stringify(body):undefined});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];const data=await res.json();if(data.csrf)csrf=data.csrf;assert.ok(res.ok,`${path}: ${res.status} ${data.error||''}`);return data}
try{
 await api('/login','POST',{email:'principal@kelvin.example',password:demoPassword});
 const financialBefore=JSON.stringify({holdings:store.db.holdings,accounts:store.db.accounts,payments:store.db.payments});
 const baseline=await api('/strategy/analyse','POST',{paths:200});
 const prompt=`Use get_strategy_analysis for saved analysis ${baseline.id}. Then call test_strategy exactly once with name "Reserve strategy" and allocation percentages Equities 30, Private equity 20, Real estate 20, Fixed income 15, Cash 15. Compare the saved current mix and the newly tested reserve allocation using the tool-calculated real terminal percentiles, goal-and-spending success frequencies and stress results. Give a concise conditional assessment for human review tied to the fictional Kelvin family’s goals and Balanced risk profile. Cite both analysis IDs. Explain assumptions and limitations. Do not invent forecasts or propose tasks.`;
 const run=await api('/agents/run','POST',{agent:'Family Wealth Strategist',prompt,model:'gemini-3.5-flash-lite'});
 await mkdir('artifacts',{recursive:true});await writeFile('artifacts/strategist-live-e2e.json',JSON.stringify({at:new Date().toISOString(),dataset:'Complete fictional Kelvin demo family in an isolated office',baseline,run,analyses:store.db.strategyAnalyses},null,2));
 assert.equal(run.status,'Complete',run.error);assert.ok(run.trace.some(t=>t.tool==='get_strategy_analysis'&&!t.error));assert.ok(run.trace.some(t=>t.tool==='test_strategy'&&!t.error));assert.ok(store.db.strategyAnalyses.some(a=>a.result.strategies.some(s=>s.name==='Reserve strategy')));assert.equal(JSON.stringify({holdings:store.db.holdings,accounts:store.db.accounts,payments:store.db.payments}),financialBefore);assert.ok(run.output.includes(baseline.id));
 console.log(JSON.stringify({status:run.status,model:run.model,analysisCount:store.db.strategyAnalyses.length,tools:run.trace.map(t=>t.tool),tokens:run.tokens,output:run.output}));
}finally{await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true})}
