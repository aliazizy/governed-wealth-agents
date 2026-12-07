import {setTimeout as delay} from 'node:timers/promises';
// Retries happen before executing returned tools, so a retry cannot duplicate a proposed task.
export async function requestGemini(url,options,{fetchImpl=fetch,sleepImpl=delay,onRetry=()=>{}}={}){
 for(let attempt=0;;attempt++){
  const response=await fetchImpl(url,options);
  if(response.ok)return response;
  let error={};try{error=await response.json()}catch{}
  const status=error.error?.status||error.error?.code||'REQUEST_FAILED';
  const details=error.error?.details||[];
  const dailyQuota=details.some(d=>(d.violations||[]).some(v=>/perday|daily/i.test(v.quotaId||'')));
  const info=details.find(d=>d['@type']?.endsWith('RetryInfo'));
  const header=response.headers.get('retry-after');
  let seconds=info?.retryDelay?Number.parseFloat(info.retryDelay):header?Number(header):15*(attempt+1);
  if(!Number.isFinite(seconds))seconds=15;
  if(attempt>=2||dailyQuota||![429,503].includes(response.status)||seconds>60)throw Object.assign(new Error(`Gemini: ${status} (HTTP ${response.status})`),{providerDetails:{status,retryAfterSeconds:seconds,quotaIds:details.flatMap(d=>(d.violations||[]).map(v=>v.quotaId).filter(Boolean))}});
  const milliseconds=Math.max(1000,Math.ceil(seconds*1000));onRetry({attempt:attempt+1,status:response.status,delayMs:milliseconds});
  await sleepImpl(milliseconds);
  // Each network attempt gets a fresh timeout; the previous attempt's signal may have expired while waiting.
  options={...options,signal:AbortSignal.timeout(60000)};
 }
}
