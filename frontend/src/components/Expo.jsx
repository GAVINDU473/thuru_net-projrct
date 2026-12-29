import React,{useState,useEffect,useRef} from 'react'
import {api} from '../services/api'
import {rule,condition,compile,preview,fromDraft} from './expoRules.mjs'
import GeminiMic from './GeminiMic.jsx'
import DigitalTwin from './DigitalTwin.jsx'
import {demo,study,exportStudy} from './networkStudy.mjs'
import './expo.css'

const examples=['If temperature is above 30 turn fan on and below 25 turn fan off','Temperature eka 30ta wadi nam fan eka danna','උෂ්ණත්වය 30ට වැඩි නම් ෆෑන් එක දාන්න','If light is above 40000 lux close shade']
const types=['temperature','lux','digital','AND','OR','NOT']
const labels=['Temperature','Light (lx)','Digital LDR','AND','OR','NOT']
function drop(e,apply){
 e.preventDefault();e.stopPropagation()
 const id=e.dataTransfer.getData('application/x-tn-block')
 if(types.includes(id))apply(id)
}
function input(e){return e.target.value===''?null:e.target.valueAsNumber}
function Picker({value,items,onChange,label}){
 return <select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{items.map(x=><option key={x} value={x}>{x}</option>)}</select>
}
function Expr({node,set,depth=0,limits}){
 const {op,left,right,child,sensor,limit}=node
 function add(id){
  if(types.slice(0,3).includes(id))set(condition(id,limits[id]))
  else if(depth<5)set(id==='NOT'?{op:id,child:node}:{op:id,left:node,right:condition('lux',limits.lux)})
 }
 const part=(key,x)=><Expr node={x} limits={limits} depth={depth+1} set={v=>set({...node,[key]:v})}/>
 return <div className="xp-node" onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,add)}>
   <div className="xp-line">
     {sensor?<><Picker label="Sensor" items={types.slice(0,3)} value={sensor} onChange={add}/>
      {sensor==='digital'?<Picker label="LDR condition" value={op} items={['BRIGHT','DARK']} onChange={op=>set({sensor,op})}/>:<><Picker label="Operator" items={['>','<','>=','<=']} value={op} onChange={x=>set({...node,op:x})}/>
      <input aria-label="Threshold" type="number" step="any" value={limit??''} onChange={e=>set({...node,limit:input(e)})}/>{sensor==='lux'?'lx':'°C'}</>}</>:
      <><b>{op}</b><button onClick={()=>set(child||left)}>Keep {child?'child':'left'}</button>{right&&<button onClick={()=>set(right)}>Keep right</button>}</>}
     {depth<5&&<select value="" aria-label="Wrap condition" onChange={e=>add(e.target.value)}><option disabled value="">+ Logic</option>{types.slice(3).map(x=><option key={x}>{x}</option>)}</select>}
   </div>
   {child&&part('child',child)}
   {left&&<>{part('left',left)}<b>{op}</b>{part('right',right)}</>}
 </div>
}
function Paths({id}){
 const [snap,set]=useState(demo),[error,warn]=useState('')
 const [busy,lock]=useState(false)
 const sample=snap===demo
 const report=study(snap||{events:[]})
 const latest=snap?.events?.[0]
 async function refresh(){
  lock(true);warn('');set(null)
  try{
   const r=await api.getNetwork(id)
   if(!r.ok||!r.data?.assigned)throw Error('No assigned live gateway for this site. Use the synthetic trace for rehearsal.')
   study(r.data.gateway)
   set(r.data.gateway)
  }catch(e){warn(e.message)}finally{lock(false)}
 }
 async function loadTrace(e){
  const file=e.target.files?.[0];e.target.value=''
  if(!file)return
  lock(true);warn('');set(null)
  try{
   if(file.size>65536)throw Error()
   const data=JSON.parse(await file.text())
   if(data.source!=='expo-observer-v1'||data.primary!=='A'||data.backup!=='B'||!Array.isArray(data.events)||!data.events.length||data.events.length>30)throw Error()
   for(const x of data.events)if(!['A','B',null].includes(x.endpoint)||x.operation!=='telemetry'||(x.dscp!=null&&(!Number.isInteger(x.dscp)||x.dscp<0||x.dscp>63)))throw Error()
   study(data)
   set({...data,active_endpoint:data.events[0].endpoint,identity_check:true})
  }catch{warn('Choose an observer trace.json with up to 30 operations.')}
  finally{lock(false)}
 }
 const path=sample?'Primary':!snap?.active_endpoint?'No recent ACK':snap.active_endpoint===snap.primary?'Primary':'Backup'
 return <section>
   <div className="xp-line"><h3>Modbus TCP · {sample?'Synthetic trace':snap?.source?'Imported trace':snap?'Gateway snapshot':'No snapshot'}</h3>
    <button disabled={busy} onClick={()=>{set(demo);warn('')}}>Demo trace</button><button disabled={busy} onClick={refresh}>Read gateway</button>
    <label>Import field trace <input type="file" accept=".json" disabled={busy} onChange={loadTrace}/></label></div>
   {error&&<p role="alert">{error}</p>}
   {snap&&<>
    <div className="xp-path"><b>Controller<br/>TN24 queue</b><div>{['Primary','Backup'].map((x,i)=><p key={x} className={path===x?'active':''}>{x} · {i===0?'Ethernet':snap.backup?'Wi-Fi':'not configured'} {path===x?'●':''}</p>)}</div><b>ESP32<br/>{sample?'Simulated':snap.identity_check?'ID check enabled':'ID check off'}</b></div>
    <p>Primary and backup labels assume the commissioned interface mapping. {path} · {report.switches} switches · {report.ack.n}/{report.events.length} acknowledged · {report.pending?'Open failure interval':report.gaps.length+' closed failure intervals'}</p>
    <p>Latest socket DSCP readback · {latest?.dscp??'unavailable'} · priority 0 heartbeat / 1 control / 2 telemetry</p>
    <div className="xp-line" aria-label="Path history">{report.events.map(e=><span key={e.order} className={'xp-hop '+(e.ok?'':'xp-gap')} title={e.time+' · '+e.ms+' ms'}>{e.ok?e.path.slice(0,1):'×'}</span>)}</div>
    <p>Oldest → latest · P primary · B backup · × no acknowledgement</p>
    <a download="expo-network.csv" href={'data:text/csv;charset=utf-8,'+encodeURIComponent(exportStudy(report.events,sample))}>Export operation trace</a>
   </>}
 </section>
}
export default function Expo({gh,t,tel}){
 const plan=gh.climate_plan
 const c=plan?.profile_verified?plan.climate:null
 const limits={temperature:c?.fan_trigger_c??30,lux:c?.shade_trigger_lux??40000}
 const initial=()=>[rule('temperature',limits.temperature),rule('lux',limits.lux)]
 const [rows,setRows]=useState(initial)
 const [sample,change]=useState({temperature:32,lux:45000,digital:"BRIGHT"})
 const [text,edit]=useState(examples[0])
 const [mic,lock]=useState(false),[pending,wait]=useState(false),[note,msg]=useState('')
 const [mode,switchMic]=useState('Gemini')
 const [engine,setEngine]=useState(null)
 const ref=useRef(null)
 useEffect(()=>()=>{const r=ref.current;ref.current=null;r?.abort()},[])
 function speak(){
  if(ref.current){ref.current.stop();return}
  try{
   const Speech=window.SpeechRecognition||window.webkitSpeechRecognition
   const r=new Speech()
   ref.current=r;r.lang=mode
   r.onresult=e=>{if(ref.current===r)edit(e.results[0][0].transcript)}
   r.onerror=()=>{if(ref.current===r)msg('No transcript. Type the rule or try again.')}
   r.onend=()=>{if(ref.current===r){ref.current=null;setEngine(null)}}
   msg('');edit('');r.start();setEngine(r)
  }catch{ref.current=null;msg('Browser speech unavailable. Type a rule instead.')}
 }
 async function parse(){
  wait(true);msg('')
  try{
   const r=await api.expoDraft(gh.id,text)
   if(!r.ok)throw Error(typeof r.error==='string'?r.error:'Check the rule')
   const added=r.data.source==='shade'?[rule('lux',r.data.limit)]:r.data.rules.map(fromDraft)
   setRows(old=>[...old.filter(x=>x.device!==added[0].device),...added])
   msg('Replaced '+added[0].device+' preview rules. Review the blocks below.')
  }catch(e){msg(e.message)}finally{wait(false)}
 }
 async function restore(e){
  const f=e.target.files?.[0];e.target.value=''
  if(!f)return
  try{
   if(f.size>65536)throw Error()
   const saved=JSON.parse(await f.text())
   if(saved.format!=='thurunet.expo.v1'||saved.simulationOnly!==true)throw Error()
   const valid=compile(saved.rules)
   setRows(valid.rules);msg('Imported as preview only.')
  }catch{msg('Invalid or conflicting Expo JSON. Existing blocks are unchanged.')}
 }
 function add(id){
  if(types.slice(0,3).includes(id))setRows(old=>[...old,rule(id,limits[id])])
  else msg('Drop a logic block on a condition.')
 }
 let ast,result,err
 try{ast=compile(rows);result=preview(ast,sample)}catch(e){err=e.message}
 const busy=mic||pending||!!engine
 const online=tel?.greenhouse_id===gh.id&&tel.online
 return <div className="xp">
  <section className="xp-intro"><span>ICT EXPO 5.0 · SIMULATION ONLY</span><h2>Dry microclimate studio</h2>
   <p>{gh.name} · {gh.crop} · {c?'Profile estimates':'Manual defaults'} · Editing here never writes to the PLC.</p>
   <p>Live readings · {online?(tel.temperature??'—')+' °C · '+(tel.light_lux!=null?tel.light_lux+' lx':tel.light_state??'Light unavailable'):'Unavailable'}</p></section>
  <section><h3>01 · Voice or text</h3>
   <div className="xp-line">
    <select aria-label="Expo microphone" value={mode} disabled={busy} onChange={e=>switchMic(e.target.value)}><option value="Gemini">Auto · Gemini</option><option value="si-LK">Browser · සිංහල</option><option value="en-US">Browser · English</option></select>
    {mode==='Gemini'?<GeminiMic ghId={gh.id} blocked={pending} busy={lock} prepare={()=>msg('')} edit={edit} t={t}/>:<button disabled={pending} onClick={speak}>{engine?'Stop':'Speak'}</button>}
    <input aria-label="Expo rule" className="xp-text" maxLength={500} disabled={busy} value={text} onChange={e=>edit(e.target.value)}/>
    <button className="xp-primary" disabled={busy||!text.trim()} onClick={parse}>Replace device blocks</button>
   </div>
   <div className="xp-line">{examples.map((x,i)=><button key={x} disabled={busy} onClick={()=>edit(x)}>{['English pair','Singlish','සිංහල','Shade'][i]}</button>)}</div>
   <p role="status">{note}</p>
  </section>
  <section><div className="xp-line"><h3>02 · Rule canvas</h3><button onClick={()=>setRows(initial())}>Reset profile</button><label>Load JSON <input type="file" accept=".json" onChange={restore} disabled={busy}/></label></div>
   <p>Drag a sensor to the canvas or click it to add a rule. Drop logic onto a condition or use + Logic. HOLD leaves that output unchanged.</p>
   <div className="xp-line">{types.map((id,i)=><button key={id} draggable onDragStart={e=>e.dataTransfer.setData('application/x-tn-block',id)} onClick={()=>add(id)}>{labels[i]}</button>)}</div>
   <div className="xp-canvas" onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,add)}>
   {rows.map((r,i)=>{
    const update=patch=>setRows(rows.map((a,j)=>j===i?{...a,...patch}:a))
    const actions=r.device==='fan'?['ON','OFF']:['CLOSE','OPEN']
    return <article key={i}>
     <div className="xp-line"><b>IF · {i+1}</b><button onClick={()=>setRows(rows.filter((_,j)=>j!==i))}>Remove</button></div>
     <Expr node={r.when} limits={limits} set={when=>update({when})}/>
     <div className="xp-line">THEN <Picker label="Output" items={['fan','shade']} value={r.device} onChange={device=>update({device,yes:device==='fan'?'ON':'CLOSE',no:'HOLD'})}/>
     <Picker label="Then" items={actions} value={r.yes} onChange={yes=>update({yes})}/> ELSE <Picker label="Else" items={['HOLD',...actions]} value={r.no} onChange={no=>update({no})}/></div>
    </article>
   })}
   <p>+ Drop temperature, light or digital LDR here</p></div>
   <h3>03 · Test simulated inputs</h3><div className="xp-line">{Object.keys(sample).filter(k=>k!=="digital").map(k=><label key={k}>{k==='lux'?'Light (lx)':'Temperature (°C)'} <input type="number" step="any" value={sample[k]??''} onChange={e=>change({...sample,[k]:input(e)})}/></label>)} Digital LDR <Picker label="Simulated light state" items={['BRIGHT','DARK']} value={sample.digital} onChange={digital=>change({...sample,digital})}/></div>
   {err?<p role="alert">{err}</p>:<><div className="xp-line"><b>Fan · {result.fan}</b><b>Shade · {result.shade}</b>
    <a download="thurunet-expo.json" href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(ast,null,2))}>Export rule JSON</a></div>
    <details><summary>Compiled rule tree</summary><pre>{JSON.stringify(ast,null,2)}</pre></details></>}
   <p>Export before leaving. This temporary workspace is separate from saved automation rules.</p>
  </section>
  <Paths id={gh.id}/>
  <details><summary>Digital Twin · independent fan and shade scenarios</summary><DigitalTwin gh={gh} plan={plan} t={t}/></details>
 </div>
}
