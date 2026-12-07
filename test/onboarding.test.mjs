import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store,seed} from '../lib/store.mjs';
import {runAgent} from '../lib/agents.mjs';
import {prepareOnboardingProposal,acceptOnboardingProposal,onboardingAgent} from '../lib/onboarding.mjs';
const user={id:'owner',name:'Owner',role:'Family principal',admin:true};
function office(){const db=seed();db.families.push({id:'family',name:'Test family',location:'',address:'',email:'',phone:'',sourceOfWealth:'',objectives:'',riskProfile:'Balanced',reportingCurrency:'GBP',notes:'',createdBy:'owner',visibility:'family'});return db}
const goal={name:'Education',familyId:'',kind:'One-off spending',targetAmount:500000,currency:'GBP',targetDate:'2030-09-01',priority:'Essential',notes:''};
test('onboarding drafts do not save records; approval creates validated goals and updates profiles',()=>{
 const db=office();const proposal={...prepareOnboardingProposal(db,user,{collection:'goals',changes:goal}),id:'proposal'};assert.equal(db.goals.length,0);
 acceptOnboardingProposal(db,user,proposal);assert.equal(db.goals.length,1);assert.equal(db.goals[0].sourceProposal,'proposal');assert.equal(db.goals[0].targetAmount,500000);
 const family=db.families[0];const update={...prepareOnboardingProposal(db,user,{collection:'families',recordId:family.id,changes:{objectives:'Preserve purchasing power'}}),id:'update'};
 assert.notEqual(family.objectives,'Preserve purchasing power');acceptOnboardingProposal(db,user,update);assert.equal(db.families[0].objectives,'Preserve purchasing power');assert.equal(db.families[0].name,family.name);
});
test('onboarding rejects invalid fields, hidden records, invalid goals, stale changes and lost permissions',()=>{
 const db=office();assert.throws(()=>prepareOnboardingProposal(db,user,{collection:'users',changes:{name:'test'}}),/cannot propose/);
 assert.throws(()=>prepareOnboardingProposal(db,user,{collection:'families',recordId:db.families[0].id,changes:{admin:true}}),/valid profile/);
 assert.throws(()=>prepareOnboardingProposal(db,user,{collection:'goals',changes:{...goal,targetAmount:-1}}),/Invalid/);
 assert.throws(()=>prepareOnboardingProposal(db,user,{collection:'goals',changes:{...goal,targetDate:''}}),/target date/);
 assert.throws(()=>prepareOnboardingProposal(db,user,{collection:'goals',changes:{...goal,familyId:'missing'}}),/Unknown family/);
 const p={...prepareOnboardingProposal(db,user,{collection:'families',recordId:db.families[0].id,changes:{location:'London'}}),id:'p'};
 db.families[0].objectives='Changed by someone else';assert.throws(()=>acceptOnboardingProposal(db,user,p),/changed after/);
 assert.throws(()=>acceptOnboardingProposal(db,{...user,role:'Heir / beneficiary'},p),/cannot save/);
 db.families[0].visibility='private';db.families[0].roles=[];db.families[0].createdBy='other';
 assert.throws(()=>prepareOnboardingProposal(db,{...user,admin:false},{collection:'families',recordId:db.families[0].id,changes:{location:'London'}}),/not found/);
});
test('mocked Gemini onboarding stages changes, continues conversations and isolates other users',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'onboarding-'));t.after(()=>rm(dir,{recursive:true,force:true}));const store=await new Store(dir).init();let calls=0;
 const reply=text=>Response.json({candidates:[{content:{role:'model',parts:[{text}]},finishReason:'STOP'}]});
 const first=await runAgent({store,user,agent:onboardingAgent,prompt:'Help me set education goals',key:'test',fetchImpl:async()=>reply('What amount and target date?')});
 const next=await runAgent({store,user,agent:onboardingAgent,prompt:'£500000 by September 2030, essential',previousRunId:first.id,key:'test',fetchImpl:async(_,options)=>{
  const body=JSON.parse(options.body);assert.equal(body.contents[0].parts[0].text,first.prompt);assert.equal(body.contents[1].parts[0].text,first.output);
  assert.ok(body.tools[0].functionDeclarations.some(t=>t.name==='propose_onboarding_change'));
  if(calls++===0)return Response.json({candidates:[{content:{role:'model',parts:[{functionCall:{name:'propose_onboarding_change',args:{collection:'goals',recordId:'',changes:goal}}}]},finishReason:'STOP'}]});return reply('Goal proposal awaits your approval.');
 }});
 assert.equal(next.status,'Complete');assert.equal(next.proposals.length,1);assert.equal(store.db.goals.length,0);assert.equal(store.db.proposals[0].status,'Pending');
 await assert.rejects(runAgent({store,user:{...user,id:'other'},agent:onboardingAgent,prompt:'Continue',previousRunId:first.id,key:'test'}),/conversation not found/);
 await assert.rejects(runAgent({store,user:{...user,role:'Heir / beneficiary'},agent:onboardingAgent,prompt:'Onboard',key:'test'}),/cannot use onboarding/);
});
