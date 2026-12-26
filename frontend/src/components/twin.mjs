// Illustrative lumped heat balance, one step per minute. No sensor or actuator I/O.
export const defaults={start:32,outside:28,light:60,shade:40,fan:true,power:1200,limit:30}
export function simulate(p){
  for(const key of Object.keys(defaults)){
    if(key==='fan'?typeof p.fan!=='boolean':!Number.isFinite(p[key]))throw Error(key)
  }
  if(p.shade<0||p.shade>100||p.power<0||p.light<0)throw Error('Invalid scenario')
  const transmitted=p.light*(1-p.shade/100)
  let passive=p.start,scenario=p.start
  const rows=[]
  for(let minute=0;minute<=30;minute++){
    rows.push({minute,scenario,passive,kwh:p.fan?p.power*minute/60000:0,transmitted})
    passive+=0.04*(p.outside-passive)+0.005*p.light
    scenario+=(p.fan?0.13:0.04)*(p.outside-scenario)+0.005*transmitted
  }
  return rows
}
