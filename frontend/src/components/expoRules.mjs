// Sandboxed interpreter. No strings are evaluated as code or sent to a device.
const bounds={temperature:[-40,80],lux:[0,65534]}
const ops=['>','<','>=','<=']
export function condition(sensor,limit){
 return sensor==='digital'?{op:'BRIGHT',sensor}:{op:'>',sensor,limit}
}
export function rule(sensor,limit,device=sensor==='temperature'?'fan':'shade'){
 return {when:condition(sensor,limit),device,yes:device==='fan'?'ON':'CLOSE',no:'HOLD'}
}
export function fromDraft(r){
 if(r.sensor!=='Temperature'||r.device!=='Y0_FAN')throw Error('Expected a temperature fan draft')
 return {...rule('temperature',r.threshold),when:{sensor:'temperature',op:r.operator,limit:r.threshold},yes:r.action}
}
function checkValue(sensor,x){
 const range=Object.hasOwn(bounds,sensor)&&bounds[sensor]
 if(!range||!Number.isFinite(x)||x<range[0]||x>range[1])throw Error('Missing or invalid '+sensor+' value')
}
function test(c,v){
 if(c.op==='NOT')return !test(c.child,v)
 if(c.op==='AND')return test(c.left,v)&&test(c.right,v)
 if(c.op==='OR')return test(c.left,v)||test(c.right,v)
 if(c.sensor==='digital')return v.digital===c.op
 const x=v[c.sensor]
 return c.op==='>'?x>c.limit:c.op==='<'?x<c.limit:c.op==='>='?x>=c.limit:x<=c.limit
}
function run(rules,v){
 const out={fan:'HOLD',shade:'HOLD'}
 for(const r of rules){
  const action=test(r.when,v)?r.yes:r.no
  if(action==='HOLD')continue
  if(out[r.device]!=='HOLD'&&out[r.device]!==action)
    throw Error('Conflicting '+r.device+' rules at '+v.temperature+' °C and '+v.lux+' lx')
  out[r.device]=action
 }
 return out
}
export function compile(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>10)throw Error('Use 1–10 rules')
 const cuts={temperature:new Set(bounds.temperature),lux:new Set(bounds.lux)}
 let count=0
 function node(c,depth=0){
  if(!c||depth>5||++count>40)throw Error('Use at most 40 nodes and six levels')
  const {op,sensor,limit}=c
  if(op==='NOT')return {op,child:node(c.child,depth+1)}
  if(op==='AND'||op==='OR')return {op,left:node(c.left,depth+1),right:node(c.right,depth+1)}
  if(sensor==='digital'&&['BRIGHT','DARK'].includes(op))return {sensor,op}
  if(!ops.includes(op))throw Error('Unknown comparison')
  checkValue(sensor,limit)
  cuts[sensor].add(limit)
  return {op,sensor,limit}
 }
 const rules=rows.map(({when,device,yes,no})=>{
  const actions=device==='fan'?['ON','OFF']:device==='shade'?['OPEN','CLOSE']:[]
  if(!actions.includes(yes)||!(no==='HOLD'||actions.includes(no)))throw Error('Invalid output')
  return {when:node(when),device,yes,no}
 })
 // Every comparison is constant between consecutive cut points. Include equality.
 function probes(set){
  const sorted=[...set].sort((a,b)=>a-b)
  return sorted.flatMap((x,i)=>i?[x,(x+sorted[i-1])/2]:[x])
 }
 const light=probes(cuts.lux)
 for(const temperature of probes(cuts.temperature))for(const lux of light)for(const digital of ['BRIGHT','DARK'])run(rules,{temperature,lux,digital})
 return {format:'thurunet.expo.v1',simulationOnly:true,rules}
}
export function preview(ast,v){
 function validate(n){
  if(n.sensor==='digital'){if(!['BRIGHT','DARK'].includes(v.digital))throw Error('Digital light unavailable')}
  else if(n.sensor)checkValue(n.sensor,v[n.sensor])
  else if(n.child)validate(n.child)
  else {validate(n.left);validate(n.right)}
 }
 for(const row of ast.rules)validate(row.when)
 return run(ast.rules,v)
}
