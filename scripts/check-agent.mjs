import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Store} from '../lib/store.mjs';
import {runAgent} from '../lib/agents.mjs';
const dir=await mkdtemp(join(tmpdir(),'kelvin-live-'));
try{const store=await new Store(dir).init();const run=await runAgent({store,user:{id:'connection-check',name:'Connection check',role:'Family principal',admin:true},agent:'Liquidity planner',prompt:'Use wealth_summary to calculate available cash and proposed payment commitments in GBP. Answer in three short sentences. Do not propose tasks.'});console.log(JSON.stringify({status:run.status,model:run.model,tools:run.trace.map(t=>t.tool),tokens:run.tokens,error:run.error,output:run.output}));if(run.status!=='Complete')process.exitCode=1;}finally{await rm(dir,{recursive:true,force:true})}
