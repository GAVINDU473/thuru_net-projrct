const mean = a => a.reduce((x,y)=>x+y,0)/a.length
function trend(a,i){
  let total=0
  for(let j=0;j<6;j++) total+=(j-2.5)*a[i-5+j].value
  return a[i].value+5*total/17.5
}
export function evaluate(csv,limit){
  const [header,...lines]=csv.trim().split(/\r?\n/)
  if(header!=='session,timestamp,temp_c'||!lines.length||lines.length>50000)
    throw Error('Use session,timestamp,temp_c with 1–50,000 rows.')
  if(!Number.isFinite(limit)) throw Error('Enter a temperature limit.')
  const groups=new Map()
  lines.forEach((line,k)=>{
    const fields=line.split(','), [id,time,x]=fields
    const ms=Date.parse(time), a=groups.get(id)||[]
    if(fields.length!==3||!id.trim()||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(Z|[+-]\d\d:\d\d)$/.test(time)
      ||!Number.isFinite(ms)||!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(x.trim())||Math.abs(+x)>1000
      ||(a.length&&ms-a.at(-1).ms!==60000))
      throw Error('Check row '+(k+2)+'. Use ISO timestamps with offsets and one minute between samples.')
    a.push({ms,time,value:+x})
    groups.set(id,a)
  })
  const sessions=Array.from(groups,([id,a])=>{
    if(a.length<11) throw Error('Each session needs at least 11 readings.')
    const data=[]
    for(let i=5;i<a.length-5;i++) data.push({
      time:a[i+5].time,actual:a[i+5].value,baseline:a[i].value,trend:trend(a,i)
    })
    return {id,data,next:trend(a,a.length-1),last:a.at(-1).time}
  })
  function stats(key){
    const counts=[0,0,0,0],rmse=[]
    const errors=sessions.map(({data})=>{
      const e=data.map(r=>{
        counts[(r[key]>=limit?0:2)+(r.actual>=limit?0:1)]++
        return Math.abs(r[key]-r.actual)
      })
      rmse.push(Math.sqrt(mean(e.map(v=>v*v))))
      return mean(e)
    })
    return {mae:mean(errors),rmse:mean(rmse),counts}
  }
  return {sessions,limit,n:sessions.reduce((n,s)=>n+s.data.length,0),base:stats('baseline'),model:stats('trend')}
}
