const ops=['heartbeat','telemetry','coil','servo']
export const demo={
 primary:'A',backup:'B',
 events:[18,21,22,17,19,410,390,63,61,55,60,58,42,19,20,21].map((latency_ms,i)=>({
 timestamp:new Date(Date.UTC(2026,0,1,0,0,i*3)).toISOString(),
 operation:'telemetry',outcome:i===5||i===6?'timeout':'acknowledged',
 latency_ms,queue_ms:i%4,endpoint:i===5||i===6?null:i>=7&&i<=12?'B':'A'
 })).reverse()
}
export function study(g,filter='all'){
 if(!Array.isArray(g?.events))throw Error('Invalid snapshot')
 const events=g.events.slice(0,30).reverse().map((e,i)=>{
  if(!ops.includes(e.operation)||!e.timestamp||!Number.isFinite(Date.parse(e.timestamp))||
    ![e.latency_ms,e.queue_ms].every(x=>Number.isFinite(x)&&x>=0)||typeof e.outcome!=='string')throw Error('Invalid event')
  const path=!e.endpoint?'Unknown':e.endpoint===g.primary?'Primary':e.endpoint===g.backup?'Backup':'Other'
  return {order:i+1,time:new Date(e.timestamp).toISOString(),op:e.operation,path,
    ok:e.outcome==='acknowledged',ms:e.latency_ms,queue:e.queue_ms}
 }).filter(e=>filter==='all'||filter===e.op)
 const ack=events.filter(e=>e.ok)
 function stats(rows){
  const a=rows.map(e=>e.ms).sort((a,b)=>a-b),n=a.length
  return {n,median:n?(a[Math.floor((n-1)/2)]+a[Math.floor(n/2)])/2:null,p95:n?a[Math.ceil(.95*n)-1]:null}
 }
 let last=null,switches=0,start=null
 const gaps=[]
 for(const e of events){
  if(!e.ok){start??=Date.parse(e.time);continue}
  if(start!==null){
   const gap=Date.parse(e.time)-start
   if(gap>=0)gaps.push(gap/1000)
   start=null
  }
  const path=['Primary','Backup'].includes(e.path)?e.path:null
  if(path&&last&&path!==last)switches++
  last=path
 }
 return {events,ack:stats(ack),switches,gaps,pending:start!==null,
  paths:['Primary','Backup','Other','Unknown'].map(path=>({path,...stats(ack.filter(e=>e.path===path))}))}
}
export function exportStudy(events,synthetic){
 return ['source,order,utc,operation,endpoint_role,acknowledged,execution_ms,queue_ms',
 ...events.map(e=>[synthetic?'synthetic':'gateway',e.order,e.time,e.op,e.path,e.ok,e.ms,e.queue].join(','))].join('\r\n')
}
