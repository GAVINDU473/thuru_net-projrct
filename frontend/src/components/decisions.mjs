import { simulate } from './twin.mjs'

// Fixed controls for the whole interval. The temperature constraint is at the endpoint.
export function compare(p,h,minLight,rate=null){
  if(![5,15,30].includes(h)||!Number.isFinite(minLight)||minLight<0||
    (rate!==null&&(!Number.isFinite(rate)||rate<0))) throw Error('Invalid comparison settings')
  function score(fan,shade){
    const points=simulate({...p,fan,shade}).slice(1,h+1)
    const {scenario:temp,transmitted:light,kwh}=points.at(-1)
    const hot=points.filter(r=>r.scenario>=p.limit).length
    const price=rate===null?null:kwh*rate
    const eligible=temp<p.limit&&light+1e-9>=minLight
    return {fan,shade,temp,light,kwh,hot,price,eligible}
  }
  const current=score(p.fan,p.shade)
  const rows=[]
  const shades=new Set([...Array.from({length:11},(_,i)=>10*i),p.shade])
  for(const fan of [false,true])for(const shade of shades)rows.push(score(fan,shade))
  rows.sort((a,b)=>Number(b.eligible)-Number(a.eligible)||a.kwh-b.kwh||
    a.hot-b.hot||a.shade-b.shade||a.temp-b.temp)
  return {rows,current,best:p.power>0?rows.find(r=>r.eligible):undefined}
}
