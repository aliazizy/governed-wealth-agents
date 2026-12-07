import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {seed} from '../lib/store.mjs';
import {schemas,roles,rowsFor,summary} from '../lib/schema.mjs';
const readApp = () => readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
 .replace(/^import .*intake\.js.*$/m,'')
 .replace(/^const intakeUI=.*$/m,'');
test('every stakeholder dashboard and permitted record screen renders with scoped server data',()=>{const db=seed();const nodes=new Map();const node=s=>{if(!nodes.has(s))nodes.set(s,{innerHTML:'',style:{},addEventListener(){},showModal(){},close(){}});return nodes.get(s)};const context=vm.createContext({document:{querySelector:node,querySelectorAll:()=>[]},fetch:async()=>({ok:true,json:async()=>[]}),window:{scrollTo(){}},console,clearTimeout,setTimeout,URLSearchParams,Intl,Date});const source=readApp().replace("$('#detail .close').onclick=close;boot();","$('#detail .close').onclick=close;");vm.runInContext(source,context);let count=0;for(const role of roles){const user={id:'test',name:'Test User',email:'test@example.test',role,admin:false};context.payload={user,effectiveRole:role,preview:false,schemas,roles,records:Object.fromEntries(Object.keys(schemas).map(k=>[k,rowsFor(db,user,k)])),summary:summary(db,user),settings:{...db.settings,aiConfigured:false},history:db.history,agents:['Portfolio analyst'],runs:[],proposals:[],audit:[]};const pages=['Overview','AI workspace','Reports',...Object.keys(schemas).filter(k=>schemas[k].read.includes(role))];for(const page of pages){context.currentPage=page;vm.runInContext('data=payload;page=currentPage;render()',context);assert.ok(node('#app').innerHTML.includes('Kelvin'));assert.ok(!node('#app').innerHTML.includes('NaN'));count++}}assert.ok(count>100)});
test('agent report formatting keeps headings and tables readable while escaping unsafe HTML',()=>{const node={innerHTML:'',style:{},addEventListener(){},close(){}};const context=vm.createContext({document:{querySelector:()=>node,querySelectorAll:()=>[]},window:{},console,setTimeout,clearTimeout,URLSearchParams,Intl,Date});const source=readApp().replace("$('#detail .close').onclick=close;boot();","$('#detail .close').onclick=close;");vm.runInContext(source,context);context.report='### Strategy\n**Balanced**\n| Strategy | Value |\n| --- | --- |\n| Base | 100 |\n<script>alert(1)</script>\n<img src=x onerror=alert(1)>';const html=vm.runInContext('renderAgentText(report)',context);assert.ok(html.includes('<h3>Strategy</h3>'));assert.ok(html.includes('<table'));assert.ok(html.includes('<strong>Balanced</strong>'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img'))});
test('combined report leads with findings and keeps source payload and tool activity collapsed',()=>{
 const nodes=new Map();const classes=new Set();const node=s=>{if(!nodes.has(s))nodes.set(s,{innerHTML:'',classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)},showModal(){}});return nodes.get(s)};
 const context=vm.createContext({document:{querySelector:node},window:{},console,Date,Intl});
 const source=readApp().replace("$('#detail .close').onclick=close;boot();",'');vm.runInContext(source,context);
 vm.runInContext(`data={runs:[{id:'combined',batchId:'batch',agent:'Family office coordinator',status:'Complete',startedAt:'2026-11-08T12:00:00Z',prompt:'Specialist reviews: <script>raw evidence</script>',output:'### Summary\\n- Cash available\\n- Review commitments\\n\\n### Actions\\n1. Verify balances',trace:[],model:'test'}]};viewRun('combined')`,context);
 const html=node('#detail-body').innerHTML;
 assert.ok(html.indexOf('Cash available')<html.indexOf('Specialist reviews:'));
 assert.ok(html.includes('<ul><li>Cash available</li><li>Review commitments</li></ul>'));
 assert.ok(html.includes('report-actions'));assert.ok(html.includes('Verify balances'));
 assert.equal((html.match(/<details /g)||[]).length,2);assert.ok(!/<details[^>]*\bopen\b/.test(html));
 assert.ok(html.includes('&lt;script&gt;raw evidence&lt;/script&gt;'));assert.ok(classes.has('report-dialog'));
 vm.runInContext("dialog('Other view','Content')",context);assert.ok(!classes.has('report-dialog'));
});
test('saved combined report has financial cards, action tables and collapsed source IDs',()=>{
 const context=vm.createContext({document:{querySelector:()=>({})},window:{},Date,Intl});
 vm.runInContext(readApp().replace("$('#detail .close').onclick=close;boot();",''),context);
 context.report='### Executive Summary\nGross assets stand at **£97,626,500 GBP**, with total liabilities of **£3,600,000 GBP**, resulting in a Net Worth of **£94,026,500 GBP**. Total cash reserves are **£12,426,500 GBP**. After accounting for £1,658,500 GBP in commitments, remaining liquid cash is **£10,768,000 GBP** (`account-id`).\n### Prioritised Actions, Upcoming Decisions & Owners\n1. **Review acquisition (`abc12345-1234-1234-1234-123456789abc`):** £1,250,000 GBP due 2026-11-13. Owner: Office management.\n### Coverage\nAll reviews completed. <script>alert(1)</script>';
 const html=vm.runInContext('renderReportOverview(report)',context);const visible=html.split('<details')[0];
 assert.equal((html.match(/class="report-number"/g)||[]).length,6);
 assert.ok(html.includes('<th scope="col">Owner</th>'));assert.ok(html.includes('13 Nov 2026'));assert.ok(html.includes('Office management'));
 assert.ok(!visible.includes('abc12345-1234'));assert.ok(!visible.includes('account-id'));
 assert.ok(html.includes('<summary>Source details · 2 references</summary>'));assert.ok(html.includes('abc12345-1234'));
 assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(!/<details[^>]*\bopen\b/.test(html));
});
test('onboarding displays profile differences and approval controls, and joins the communication chart',()=>{
 const context=vm.createContext({document:{querySelector:()=>({})},window:{},Date,Intl});vm.runInContext(readApp().replace("$('#detail .close').onclick=close;boot();",''),context);
 vm.runInContext(`data={agents:['Family onboarding assistant'],strategist:{available:true},effectiveRole:'Family principal',schemas:{families:{write:['Family principal']}}}`,context);
 context.proposal={id:'proposal',collection:'families',operation:'update',record:{name:'Family',location:'London <script>'},before:{name:'Family',location:'Paris'}};
 const html=vm.runInContext('proposalCard(proposal)',context);assert.ok(html.includes('Approve & save'));assert.ok(html.includes('Paris'));assert.ok(html.includes('London &lt;script&gt;'));assert.ok(html.includes('Current'));assert.ok(!html.includes('<script>'));
 const chart=vm.runInContext('agentWorkflowGuide()',context);for(const name of ['Family onboarding assistant','Portfolio analyst','Liquidity planner','Compliance monitor','Family Wealth Strategist','Family office coordinator'])assert.ok(chart.includes(name));assert.ok(chart.includes('Human approval'));
});
