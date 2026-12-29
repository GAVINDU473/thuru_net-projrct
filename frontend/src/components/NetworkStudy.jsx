import {nextFailure} from './studyMetrics.mjs'
import React,{useState} from 'react'
import {BarChart,Bar,CartesianGrid,XAxis,YAxis,ResponsiveContainer,Tooltip,Legend,Cell} from 'recharts'
import {api} from '../services/api'
import {demo,study,exportStudy} from './networkStudy.mjs'

const fmt=x=>x===null?'—':x.toFixed(2)
export default function NetworkStudy({ghId,t}){
 const [data,set]=useState(demo)
 const [filter,choose]=useState('all')
 const [busy,wait]=useState(false)
 const [note,msg]=useState('')
 const synthetic=data===demo
 async function refresh(){
  wait(true)
  set(null)
  msg('')
  try{
   const res=await api.getNetwork(ghId)
   if(!res.ok)throw Error('Gateway snapshot unavailable. Check login and backend.')
   if(!res.data?.assigned||!res.data.gateway)throw Error('No active gateway assigned to this greenhouse.')
   study(res.data.gateway)
   set(res.data.gateway)
   msg('Fetched '+new Date().toLocaleString()+' · stored history, not a live connection test.')
  }catch(e){msg(e.message)}
  finally{wait(false)}
 }
 const {events,ack,paths,gaps,pending,switches}=study(data||{events:[]},filter)
 const n=events.length
 const forecast=nextFailure(events)
 return <section>
  <h3>{t('ජාල කාර්යසාධනය','Network performance')} · {synthetic?'Synthetic demo':data?'Gateway history':'No snapshot'}</h3>
  <div className="lab-tools">
   <button disabled={busy} onClick={()=>{set(demo);choose('all');msg('')}}>Demo</button>
   <button disabled={!ghId||busy} onClick={refresh}>{busy?'Loading…':t('සටහන් ගන්න','Load gateway history')}</button>
   <select aria-label="Operation" value={filter} onChange={e=>choose(e.target.value)}>
    {['all','telemetry','heartbeat','coil','servo'].map(v=><option key={v}>{v}</option>)}
   </select>
   {n>0&&<a download={synthetic?'demo-network.csv':'gateway-network.csv'} href={'data:text/csv;charset=utf-8,'+encodeURIComponent(exportStudy(events,synthetic))}>↓ Network CSV</a>}
  </div>
  <p role="status">{note}</p>
  {forecast&&<article><h3>Maintenance check · {synthetic?"simulated":"stored history"}</h3>
    <b>{Math.round(100*forecast.risk)}% estimated chance of no acknowledgement on the next operation</b>
    <p>Smoothed frequency from 8 operations · rolling Brier score {forecast.brier?.toFixed(3)??"pending"} · {forecast.n} predictions. Lower scores are better.</p>
    <p>{forecast.risk>=0.3?"Review recent gateway errors and link quality. ":""}Exploratory estimate only. It cannot diagnose hardware failure.</p></article>}
  {n===0?<p>No matching operations.</p>:<>
   <p>{events[0].time} → {events.at(-1).time}</p>
   <div className="lab-stats">
    <article>Acknowledged · {ack.n}/{n}<b>{(ack.n*100/n).toFixed(1)}%</b></article>
    <article>Median · ms<b>{fmt(ack.median)}</b></article>
    <article>p95 · ms<b>{fmt(ack.p95)}</b></article>
    <article>Endpoint changes<b>{switches}</b></article>
   </div>
   <ResponsiveContainer width="100%" height={235}>
    <BarChart data={events}>
     <CartesianGrid vertical={false}/><XAxis dataKey="order"/><YAxis width={64} unit=" ms"/>
     <Tooltip labelFormatter={x=>'Event '+x}/><Legend/>
     <Bar dataKey="ms" name="Execution ms" fill="#13765e" isAnimationActive={false}>
      {events.map(e=><Cell key={e.order} fill={e.ok?'#13765e':'#c44b27'}/>)}
     </Bar>
     <Bar dataKey="queue" name="Queue ms" fill="#6856b3" isAnimationActive={false}/>
    </BarChart>
   </ResponsiveContainer>
   <p>Orange bars indicate unacknowledged operations. Latency statistics use acknowledged executions only.</p>
   <table><thead><tr><th>Endpoint</th><th>Acknowledged</th><th>Median ms</th><th>p95 ms</th></tr></thead>
    <tbody>{paths.filter(x=>x.n||['Primary','Backup'].includes(x.path)).map(x=><tr key={x.path}><td>{x.path}</td><td>{x.n}</td><td>{fmt(x.median)}</td><td>{fmt(x.p95)}</td></tr>)}</tbody>
   </table>
   <p>First failure → next acknowledgement (seconds) · {gaps.join(', ')||'—'} {pending?'· unresolved at end':''}</p>
  </>}
  <details><summary>Measurement limits</summary>Latest 30 operations at most, filtered after retrieval. Timing includes gateway processing and retries. Gaps include polling intervals and use second-resolution timestamps. Endpoint roles do not identify the physical interface. These observations cannot establish packet loss, uptime or exact failover time. No commands are sent to devices.</details>
 </section>
}
