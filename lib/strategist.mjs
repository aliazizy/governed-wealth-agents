import {createHash,randomUUID} from 'node:crypto';
import {can,rowsFor,summary} from './schema.mjs';
import {audit} from './store.mjs';
export const ENGINE_VERSION='1.0.0';
export const CLASSES=['Equities','Private equity','Real estate','Fixed income','Cash'];
export const SCENARIOS=['Base case','Market shock','High inflation','Property vacancy','Extra spending','Capital call'];
export const DEFAULTS={horizonYears:10,paths:500,seed:20261106,inflation:2.5,annualSpending:1200000,annualContributions:0,fees:0.5,taxDrag:0.3,debtInterest:5,correlation:0.35,cashReserveMonths:24,returns:{Equities:{mean:6,volatility:18},'Private equity':{mean:8,volatility:24},'Real estate':{mean:4.5,volatility:12},'Fixed income':{mean:3.5,volatility:7},Cash:{mean:2.5,volatility:0.5}}};
const bad=message=>Object.assign(new Error(message),{status:400});
export const canStrategise=user=>['holdings','accounts','liabilities','goals'].every(k=>can(user.role,k,'read'));
function number(value,key,min,max,integer=false){if(!['string','number'].includes(typeof value)||typeof value==='string'&&!value.trim())throw bad(`Invalid ${key}`);const n=Number(value);if(!Number.isFinite(n)||n<min||n>max||integer&&!Number.isInteger(n))throw bad(`${key} must be ${integer?'an integer ':''}between ${min} and ${max}`);return n}
export function validateInputs(input={}){
 if(!input||typeof input!=='object'||Array.isArray(input))throw bad('Forecast inputs must be an object');
 const bounds={horizonYears:[1,30,true],paths:[100,1000,true],seed:[0,4294967295,true],inflation:[0,15],annualSpending:[0,1e9],annualContributions:[0,1e9],fees:[0,5],taxDrag:[0,5],debtInterest:[0,20],correlation:[0,0.95],cashReserveMonths:[0,120]};
 const out={};for(const [key,range]of Object.entries(bounds))out[key]=number(input[key]??DEFAULTS[key],key,...range);
 out.returns={};for(const asset of CLASSES){const r=input.returns?.[asset]||DEFAULTS.returns[asset];out.returns[asset]={mean:number(r.mean,asset+' return',-20,25),volatility:number(r.volatility,asset+' volatility',0,60)}}
 out.customAllocation=null;
 if(input.customAllocation!==undefined&&input.customAllocation!==null){const allocation=input.customAllocation;if(typeof allocation!=='object'||Array.isArray(allocation)||Object.keys(allocation).some(k=>!CLASSES.includes(k)))throw bad('Custom allocation must contain the five asset classes');out.customAllocation=Object.fromEntries(CLASSES.map(k=>[k,number(allocation[k],k+' weight',0,100)]));if(Math.abs(Object.values(out.customAllocation).reduce((s,v)=>s+v,0)-100)>1e-6)throw bad('Custom allocation must total 100%')}
 out.customName=typeof input.customName==='string'?input.customName.trim().slice(0,80):'Custom strategy';if(!out.customName)out.customName='Custom strategy';if(['Current mix','Stability','Balanced','Growth','Debt-first'].includes(out.customName))out.customName+=' (custom)';return out;
}
export function normaliseAllocation(input){if(!input||typeof input!=='object'||Array.isArray(input))throw bad('Allocation must be an object');const canonical={};for(const [key,value]of Object.entries(input)){const asset=CLASSES.find(k=>k.toLowerCase().replaceAll(' ','')===key.toLowerCase().replace(/[_ ]/g,''));if(!asset||Object.hasOwn(canonical,asset))throw bad('Unknown or duplicate allocation class');canonical[asset]=value}return validateInputs({customAllocation:canonical}).customAllocation}
export function seededRandom(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
function normal(rng){const u=Math.max(rng(),Number.EPSILON),v=rng();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)}
export function quantile(values,q){const a=[...values].sort((x,y)=>x-y),position=(a.length-1)*q,lo=Math.floor(position),f=position-lo;return a[lo]+(a[Math.min(lo+1,a.length-1)]-a[lo])*f}
function yearFor(date,asOf){if(!date)return Infinity;const target=new Date(date),start=new Date(asOf);let year=target.getUTCFullYear()-start.getUTCFullYear();const anniversary=new Date(start);anniversary.setUTCFullYear(start.getUTCFullYear()+Math.max(0,year));if(target>anniversary)year++;return Math.max(1,year)}
function policyFlags(weights,policies){return policies.filter(p=>Object.hasOwn(weights,p.assetClass)&&(weights[p.assetClass]*100<p.min-1e-8||weights[p.assetClass]*100>p.max+1e-8)).map(p=>`${p.assetClass}: ${(weights[p.assetClass]*100).toFixed(1)}% outside ${p.min}–${p.max}% (${p.id})`)}
function simulate(strategy,scenario,input,source){
 const {horizonYears:years,paths}=input;const inflation=(input.inflation+(scenario==='High inflation'?3:0))/100;
 const annual=Array.from({length:years+1},()=>({nominal:[],real:[],spending:[],debtService:[],goalSpending:[],cashNeed:[],assets:[],debt:[]}));const goalSuccess=source.goals.map(()=>0);let jointSuccess=0,spendingFailures=0,liquidityFailures=0,ruinCount=0;const drawdowns=[];
 for(let path=0;path<paths;path++){
  const rng=seededRandom((input.seed+Math.imul(path+1,2654435761))>>>0);
  let assets=source.summary.grossAssets;const loans=source.loans.map(l=>({...l}));
  if(strategy.repayDebtNow){let remaining=assets;for(const loan of loans){const paid=Math.min(remaining,loan.balance);remaining-=paid;loan.balance-=paid}assets=remaining}
  let peak=Math.max(1,assets-loans.reduce((s,l)=>s+l.balance,0)),drawdown=0,spendingFailed=false,liquidityFailed=false,ruined=false;const met=source.goals.map(()=>null);
  const initial=assets-loans.reduce((s,l)=>s+l.balance,0);annual[0].nominal.push(initial);annual[0].real.push(initial);annual[0].spending.push(0);annual[0].debtService.push(0);annual[0].goalSpending.push(0);annual[0].cashNeed.push(0);annual[0].assets.push(assets);annual[0].debt.push(loans.reduce((s,l)=>s+l.balance,0));
  for(let year=1;year<=years;year++){
   const common=normal(rng);let portfolioReturn=0;
   for(let i=0;i<CLASSES.length;i++){
    const asset=CLASSES[i],r=input.returns[asset],z=Math.sqrt(input.correlation)*common+Math.sqrt(1-input.correlation)*normal(rng);
    let value=r.mean/100+r.volatility/100*z;
    if(scenario==='Market shock'&&year===1)value+=([-0.30,-0.35,-0.20,-0.08,0][i]);
    if(scenario==='Property vacancy'&&year<=3&&asset==='Real estate')value-=0.05;
    portfolioReturn+=strategy.weights[asset]*Math.max(-0.99,value);
   }
   assets=Math.max(0,assets*(1+portfolioReturn-(input.fees+input.taxDrag)/100));
   const purchasingFactor=(1+inflation)**year,spending=input.annualSpending*(1+inflation)**(year-1),extra=scenario==='Extra spending'&&year===2?2000000*purchasingFactor:0;
   const interest=loans.reduce((s,l)=>s+l.balance*input.debtInterest/100,0),principal=loans.filter(l=>l.year<=year).reduce((s,l)=>s+l.balance,0);
   const dueGoals=source.goals.map((g,i)=>({...g,index:i})).filter(g=>g.year===year&&g.kind==='One-off spending').sort((a,b)=>a.priorityRank-b.priorityRank);
   const goalNeed=dueGoals.reduce((s,g)=>s+g.amount*purchasingFactor,0);
   // A capital call is a transfer into an investment, not an expense. It stresses liquidity only.
   const capitalCall=scenario==='Capital call'&&year===1?1000000:0;
   const liquidShare=strategy.weights.Cash+strategy.weights.Equities+strategy.weights['Fixed income'];
   if(assets*liquidShare+input.annualContributions<spending+extra+interest+principal+goalNeed+capitalCall)liquidityFailed=true;
   const openingDebt=loans.reduce((s,l)=>s+l.balance,0);let available=assets+input.annualContributions,goalPaid=0;
   // Pay interest and mature principal before household spending and one-off goals. Unpaid interest capitalises.
   for(const loan of loans){const cost=loan.balance*input.debtInterest/100,paid=Math.min(available,cost);available-=paid;loan.balance+=cost-paid}
   for(const loan of loans.filter(l=>l.year<=year)){const paid=Math.min(available,loan.balance);available-=paid;loan.balance-=paid}
   const consumed=Math.min(available,spending+extra);available-=consumed;if(consumed+1e-6<spending+extra)spendingFailed=true;
   for(const goal of dueGoals){const amount=goal.amount*purchasingFactor,paid=Math.min(available,amount);available-=paid;goalPaid+=paid;met[goal.index]=paid+1e-6>=amount}
   assets=Math.max(0,available);const debt=loans.reduce((s,l)=>s+l.balance,0),net=assets-debt,real=net/purchasingFactor;
   if(assets<=1e-6)ruined=true;peak=Math.max(peak,net);drawdown=Math.max(drawdown,(peak-Math.max(0,net))/peak);
   for(const [i,g]of source.goals.entries())if(g.year===year&&g.kind==='Wealth floor')met[i]=real+1e-6>=g.amount;
   annual[year].nominal.push(net);annual[year].real.push(real);annual[year].spending.push(consumed);annual[year].debtService.push(openingDebt+interest-debt);annual[year].goalSpending.push(goalPaid);annual[year].cashNeed.push(spending+extra+interest+principal+goalNeed+capitalCall);annual[year].assets.push(assets);annual[year].debt.push(debt);
  }
  const inScope=source.goals.map((g,i)=>g.year<=years?i:-1).filter(i=>i>=0);
  if(inScope.length&&inScope.every(i=>met[i]===true)&&!spendingFailed)jointSuccess++;
  for(const i of inScope)if(met[i])goalSuccess[i]++;
  if(spendingFailed)spendingFailures++;if(liquidityFailed)liquidityFailures++;if(ruined)ruinCount++;drawdowns.push(drawdown);
 }
 const projections=annual.map((values,year)=>({year,nominal:{p10:quantile(values.nominal,0.1),p50:quantile(values.nominal,0.5),p90:quantile(values.nominal,0.9)},real:{p10:quantile(values.real,0.1),p50:quantile(values.real,0.5),p90:quantile(values.real,0.9)},cashFlow:{spendingPaid:quantile(values.spending,0.5),debtServicePaid:quantile(values.debtService,0.5),goalSpendingPaid:quantile(values.goalSpending,0.5),cashRequirement:quantile(values.cashNeed,0.5),assetsMedian:quantile(values.assets,0.5),debtMedian:quantile(values.debt,0.5)}}));
 const hasGoals=source.goals.some(g=>g.year<=years);
 return {scenario,terminal:projections.at(-1),projections,goalAndSpendingSuccessProbability:hasGoals?jointSuccess/paths:null,spendingShortfallProbability:spendingFailures/paths,liquidityShortfallProbability:liquidityFailures/paths,assetDepletionProbability:ruinCount/paths,medianMaxDrawdown:quantile(drawdowns,0.5),goals:source.goals.map((g,i)=>({id:g.id,name:g.name,kind:g.kind,year:g.year,targetInTodaysGBP:g.amount,status:g.year<=years?'Modelled':'Outside horizon',successProbability:g.year<=years?goalSuccess[i]/paths:null}))};
}
export function analyseStrategies(db,user,input={},asOf=new Date().toISOString().slice(0,10)){
 if(!canStrategise(user))throw Object.assign(new Error('Your role cannot access complete financial and goal records for strategy modelling'),{status:403});
 const options=validateInputs(input),wealth=summary(db,user);if(wealth.grossAssets<=0)throw bad('Add positive holdings or cash balances before forecasting');
 const holdings=rowsFor(db,user,'holdings'),accounts=rowsFor(db,user,'accounts'),liabilities=rowsFor(db,user,'liabilities'),goals=rowsFor(db,user,'goals'),policies=rowsFor(db,user,'policies');
 const source={summary:wealth,loans:liabilities.map(l=>({id:l.id,balance:l.amount*wealth.fx[l.currency],year:yearFor(l.due,asOf)})),goals:goals.map(g=>({...g,amount:g.targetAmount*wealth.fx[g.currency],year:yearFor(g.targetDate,asOf),priorityRank:{Essential:0,Important:1,Aspirational:2}[g.priority]}))};
 const from=values=>Object.fromEntries(CLASSES.map((k,i)=>[k,values[i]/100]));
 const current=Object.fromEntries(CLASSES.map(k=>[k,(wealth.allocation[k]||0)/wealth.grossAssets]));
 const strategies=[{name:'Current mix',weights:current,repayDebtNow:false},{name:'Stability',weights:from([20,15,15,30,20]),repayDebtNow:false},{name:'Balanced',weights:from([35,20,20,15,10]),repayDebtNow:false},{name:'Growth',weights:from([50,25,15,5,5]),repayDebtNow:false},{name:'Debt-first',weights:from([35,20,20,15,10]),repayDebtNow:true}];
 if(options.customAllocation)strategies.push({name:options.customName,weights:Object.fromEntries(CLASSES.map(k=>[k,options.customAllocation[k]/100])),repayDebtNow:false});
 const warnings=['Illustrative assumptions, not market predictions or investment instructions. Probabilities are conditional model frequencies, not calibrated odds.','Returns are nominal total returns including investment income. Recurring spending excludes separate one-off goals; external contributions exclude portfolio income. Property rents are not added again.','Payments and grants are not automatically deducted from wealth: recurring distributions may already be in annual spending, and acquisitions/capital calls transfer assets. Classify consumption in spending or one-off goals to avoid double counting.','Cash-flow dates are bucketed to annual periods; within-year timing, monthly forecasts and loan amortisation contracts are not modelled.','All strategies assume annual rebalancing, including illiquid property/private equity, with no transaction-cost, lock-up or redemption model. Liquidity gaps are flagged separately.','Model uses common-factor correlated normal annual returns, floored at -99%; constant manual FX, fixed debt-rate assumptions and a simplified annual tax drag. Fat tails, changing correlations and legal/tax detail are not modelled.'];
 if(liabilities.some(l=>!l.due))warnings.push('Liabilities without maturity dates remain outstanding throughout the horizon.');
 if(goals.some(g=>new Date(g.targetDate)<=new Date(asOf)))warnings.push('Overdue goals are modelled in year one.');
 if(!goals.length)warnings.push('No structured goals are available; goal probabilities are not calculated.');
 const family=rowsFor(db,user,'families')[0];if(!family)warnings.push('Family profile is unavailable to this role; no risk-profile suitability conclusion can be made.');
 const familyProfile=family?{id:family.id,name:family.name,riskProfile:family.riskProfile,objectives:family.objectives}:null;const payments=rowsFor(db,user,'payments');const sourceSnapshot=structuredClone({holdings,accounts,liabilities,goals,policies,payments,families:familyProfile?[{...familyProfile,visibility:'family'}]:[],settings:{fx:{...wealth.fx},fxAsOf:wealth.fxAsOf}});const payload={sourceSnapshot,asOf,options};
 return {engineVersion:ENGINE_VERSION,asOf,currency:'GBP',family:familyProfile,inputs:options,sourceSnapshot,sourceFingerprint:createHash('sha256').update(JSON.stringify({sourceSnapshot,asOf})).digest('hex'),starting:wealth,dataFingerprint:createHash('sha256').update(JSON.stringify(payload)).digest('hex'),sourceIds:{holdings:holdings.map(r=>r.id),accounts:accounts.map(r=>r.id),liabilities:liabilities.map(r=>r.id),goals:goals.map(r=>r.id)},analytics:{cashAfterPaymentCommitments:wealth.cashAfterCommitments,cashCoverageMonths:options.annualSpending?wealth.cashAfterCommitments/options.annualSpending*12:null,targetCashReserve:options.annualSpending*options.cashReserveMonths/12,illiquidShare:((wealth.allocation['Private equity']||0)+(wealth.allocation['Real estate']||0))/wealth.grossAssets,debtToAssets:wealth.liabilities/wealth.grossAssets,unrealisedReturnOnCostPct:wealth.returnPct},scenarioDefinitions:{'Base case':'User-entered returns, inflation, spending and debt assumptions.','Market shock':'Additional first-year asset-return shocks: equities -30pp, private equity -35pp, property -20pp, bonds -8pp, cash 0pp.','High inflation':'Inflation increases by 3 percentage points throughout the horizon; nominal return assumptions stay unchanged.','Property vacancy':'Property total return is 5 percentage points lower in the first three years.','Extra spending':'Additional GBP 2 million in today’s money is spent in year two.','Capital call':'Additional GBP 1 million year-one cash requirement, treated as an investment transfer; affects liquidity diagnostics, not net wealth.'},warnings,strategies:strategies.map(strategy=>({...strategy,policyFlags:policyFlags(strategy.weights,policies),scenarios:SCENARIOS.map(scenario=>simulate(strategy,scenario,options,source))}))};
}
export function strategyRecords(db,user){if(!canStrategise(user))return [];return(db.strategyAnalyses||[]).filter(r=>user.admin||r.userId===user.id&&r.role===user.role)}
export function strategySnapshot(db,user,id){const record=strategyRecords(db,user).find(r=>r.id===id);if(!record)throw Object.assign(new Error('Strategy analysis not found'),{status:404});return record}
export async function saveStrategyAnalysis(store,user,input={},extra={}){const result=analyseStrategies(store.db,user,input);const snapshot={id:randomUUID(),userId:user.id,role:user.role,createdAt:new Date().toISOString(),name:`${result.inputs.horizonYears}-year family strategy test`,...extra,result};await store.mutate(db=>{db.strategyAnalyses.push(snapshot);audit(db,user,'strategy.analysed','strategyAnalyses',snapshot.id)});return snapshot}
export function agentStrategySummary(snapshot){const r=snapshot.result;return {analysisId:snapshot.id,engineVersion:r.engineVersion,asOf:r.asOf,dataFingerprint:r.dataFingerprint,sourceFingerprint:r.sourceFingerprint,family:r.family,inputs:r.inputs,starting:r.starting,analytics:r.analytics,warnings:r.warnings,scenarioDefinitions:r.scenarioDefinitions,strategies:r.strategies.map(s=>({name:s.name,weights:s.weights,repayDebtNow:s.repayDebtNow,policyFlags:s.policyFlags,baseCase:s.scenarios[0],stressTests:s.scenarios.slice(1).map(c=>({scenario:c.scenario,realTerminal:c.terminal.real,goalAndSpendingSuccessProbability:c.goalAndSpendingSuccessProbability,liquidityShortfallProbability:c.liquidityShortfallProbability,spendingShortfallProbability:c.spendingShortfallProbability}))})).map(s=>({...s,baseCase:{terminal:s.baseCase.terminal,goalAndSpendingSuccessProbability:s.baseCase.goalAndSpendingSuccessProbability,liquidityShortfallProbability:s.baseCase.liquidityShortfallProbability,spendingShortfallProbability:s.baseCase.spendingShortfallProbability,goals:s.baseCase.goals}}))}}
