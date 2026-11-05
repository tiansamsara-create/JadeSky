export function quotaSummary(data={}){
  const buckets=data.rateLimitsByLimitId?Object.values(data.rateLimitsByLimitId):data.rateLimits?[data.rateLimits]:[];
  return buckets.filter(Boolean).map(bucket=>({
    id:bucket.limitId||'codex',name:bucket.limitName||bucket.limitId||'Codex',plan:bucket.planType||'',
    reached:!!bucket.rateLimitReachedType||bucket.spendControlReached===true,
    windows:['primary','secondary'].flatMap(key=>{const w=bucket[key];return w&&typeof w.usedPercent==='number'&&Number.isFinite(w.usedPercent)?[{key,used:Math.max(0,Math.min(100,w.usedPercent)),remaining:Math.max(0,Math.min(100,100-w.usedPercent)),minutes:w.windowDurationMins||null,resetsAt:typeof w.resetsAt==='number'?w.resetsAt:null}]:[];}),
    credits:bucket.credits?{balance:bucket.credits.balance??null,unlimited:bucket.credits.unlimited===true}:null
  }));
}
export function quotaWindowLabel(minutes){if(!minutes)return '套餐窗口';if(minutes>=1440)return minutes/1440+' 天窗口';if(minutes>=60)return minutes/60+' 小时窗口';return minutes+' 分钟窗口';}
