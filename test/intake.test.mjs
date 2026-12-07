import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server.mjs';
import {demoDataset} from '../lib/demo.mjs';

const password = 'Kelvin Intake Demo 2026!';
const draft = {
  families: {name:'Kelvin intake test family', riskProfile:'Balanced', reportingCurrency:'GBP', objectives:'Preserve purchasing power', notes:'Fictional £94.03m net worth'},
  members: [{name:'Alexander Kelvin',relationship:'Principal'}, {name:'Eleanor Kelvin',relationship:'Spouse'}],
  goals: [{name:'Education',kind:'One-off spending',currency:'GBP',targetAmount:2000000,targetDate:'2030-11-11',priority:'Important'}],
  tasks: [{name:'Confirm education budget',owner:'Office manager',status:'Open'}]
};

test('three fictional Kelvin intake routes, invitation lifecycle, extraction and approval', async t => {
  const dir = await mkdtemp(join(tmpdir(),'kelvin-intake-'));
  const oldKey = process.env.GEMINI_API_KEY;
  const live = process.env.LIVE_KELVIN_INTAKE === '1';
  if (!live) process.env.GEMINI_API_KEY = 'mock';
  const calls = [];
  const app = await createApp({dataDir:dir,seedFactory:demoDataset,fetchImpl:live ? fetch : async (_url,options) => {
    calls.push(JSON.parse(options.body));
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({draft,evidence:['Fictional Kelvin source confirms the education goal']})}]}}]});
  }});
  t.after(async () => {
    app.server.close();
    await rm(dir,{recursive:true,force:true});
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
  });
  app.server.listen(0,'127.0.0.1');
  await once(app.server,'listening');
  const url = 'http://127.0.0.1:' + app.server.address().port;
  async function request(path, {body, session, status = 200, method} = {}) {
    const response = await fetch(url + path,{method:method || (body ? 'POST' : 'GET'),headers:{
      'Content-Type':'application/json', ...(session ? {Cookie:session.cookie,'X-CSRF-Token':session.csrf} : {})
    },body:body && JSON.stringify(body)});
    const result = await response.json();
    assert.equal(response.status,status,JSON.stringify(result).slice(0,450));
    return {...result,cookie:response.headers.get('set-cookie')?.split(';')[0]};
  }
  const admin = await request('/api/setup',{body:{name:'Kelvin demo administrator',email:'intake-admin@kelvin.example',password}});
  const invite = (route,email = route + '@kelvin.example') => request('/api/intake',{session:admin,status:201,body:{route,email,name:'Alexander Kelvin'}});
  const redeem = (token,status=200) => request('/api/intake/redeem',{status,body:{token,password}});
  let expired = await invite('manual','expired@kelvin.example');
  await app.store.mutate(db => {db.intakes.find(item => item.id===expired.id).expiresAt='2000-01-01T00:00:00Z'});
  await redeem(expired.token,410);
  const cancelled = await invite('manual','cancelled@kelvin.example');
  await request('/api/intake/'+cancelled.id+'/revoke',{session:admin,body:{}});
  await redeem(cancelled.token,410);
  const replacement = await request('/api/intake/'+cancelled.id+'/reissue',{session:admin,body:{}});
  assert.notEqual(replacement.token,cancelled.token);
  await redeem(cancelled.token,410);
  await redeem(replacement.token);
  const doc = await invite('documents');
  for (const invitation of [doc,await invite('meeting'),await invite('manual')]) {
    const root = '/api/intake/'+invitation.id;
    const session = await redeem(invitation.token);
    await redeem(invitation.token,410);
    await request('/api/state',{session,status:403});
    if (invitation.id !== doc.id) await request('/api/intake/'+doc.id,{session,status:404});
    await request(root+'/basic',{session:{...session,csrf:'wrong'},body:{revision:0,relationships:['Spouse']},status:403});
    let item = await request(root,{session});
    assert.equal(item.tokenHash,undefined);
    const change = async (action, body={}, as=session, status=200) => {
      const result = await request(root+'/'+action,{session:as,body:{revision:item.revision,...body},status});
      if (status===200) item=result;
      return result;
    };
    await change('basic',{relationships:['Spouse']});
    if (item.route === 'documents') {
      const {samplePdf} = await import('../scripts/intake-sample.mjs');
      await change('document',{name:'fake.pdf',member:0,content:Buffer.from('fake').toString('base64')},session,400);
      await change('document',{name:'Kelvin profile.pdf',member:0,content:samplePdf(['Alexander Kelvin is the principal.','Eleanor Kelvin is his spouse.','Kelvin intake test family. Balanced risk. GBP reporting.','Goal: Education, one-off spending, GBP 2000000 on 2030-11-11, Important.'])});
      await change('document',{name:'Eleanor Kelvin.pdf',member:1,content:samplePdf(['Eleanor Kelvin is Alexander Kelvin’s spouse. She lives in London.'])});
      await change('extract',{},session,400);
      await change('extract',{consent:true});
      assert.equal(item.suggestion.members[0].name,'Alexander Kelvin');
      await change('apply');
    }
    if (item.route === 'meeting') {
      await change('submit');
      const adminView = await request(root,{session:admin});
      await change('transcript',{meetingId:adminView.meetings[0].id,transcript:'Alexander Kelvin: I am the principal of the Kelvin intake test family. Eleanor Kelvin is my spouse. Our risk profile is Balanced and reporting currency is GBP. Our goal is Education, a one-off spend of GBP 2000000 on 2030-11-11. It is Important. Office manager: Assign me the open task Confirm education budget.'},admin);
      await change('extract',{consent:true},admin);
      assert.equal(item.suggestion.members[0].name,'Alexander Kelvin');
      assert.ok(item.suggestion.tasks.some(task => /education/i.test(task.name)));
      const clientView = await request(root,{session});
      assert.equal(clientView.transcript,undefined);
      assert.equal(clientView.suggestion,undefined);
      await change('apply',{},admin);
    }
    const route = item.route;
    await change('draft',{draft:{...draft,tasks:route==='meeting'?draft.tasks:[]}},route==='meeting'?admin:session);
    if (route !== 'meeting') await change('submit');
    await change('approve',{},session,403);
    if (route === 'manual') {
      await change('return',{note:'Please check the family details'},admin);
      await change('submit');
    }
    if (route === 'meeting') {
      await change('approve',{},admin,400);
      assert.ok(!app.store.db.families.some(row => row.sourceIntakeId === invitation.id));
      await change('draft',{draft:{...draft,tasks:[{...draft.tasks[0],owner:admin.user.id}]}},admin);
    }
    await change('approve',{},admin);
    assert.equal(item.status,'Approved');
    assert.equal(app.store.db.members.filter(row => row.familyId===item.familyId).length,2);
    assert.equal(app.store.db.goals.filter(row => row.familyId===item.familyId).length,1);
    await change('approve',{},admin,403);
    await request('/api/state',{session,status:403});
    if (route==='meeting') assert.equal(app.store.db.tasks.find(row=>row.sourceIntakeId===invitation.id).assignedTo,admin.user.id);
  }
  if (!live) {
    assert.equal(calls.length,2);
    assert.equal(calls[0].contents[0].parts.filter(part=>part.inlineData).length,2);
    assert.match(calls[1].contents[0].parts[1].text,/Meeting transcript/);
  }
});
