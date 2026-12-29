import {VoiceStudy,SensorStudy} from './FieldStudy.jsx'
import NetworkStudy from './NetworkStudy.jsx'
import ModelComparison from './ModelComparison'
import React,{useState} from 'react'
import {LineChart,Line,XAxis,YAxis,Tooltip,Legend,ReferenceLine,CartesianGrid,ResponsiveContainer} from 'recharts'
import demo from './synthetic.csv?raw'
import {evaluate} from './experiment.mjs'
import './research.css'

export default function ResearchAnalytics({t,ghId}){
  const [run,setRun]=useState(()=>({...evaluate(demo,30),source:'Synthetic demo'}))
  const [history,setHistory]=useState([])
  const [index,select]=useState(0)
  const [limit,setLimit]=useState('30')
  const [file,setFile]=useState(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const {sessions,base,model}=run
  const session=sessions[index]
  async function load(upload){
    setBusy(true)
    setError('')
    try{
      if(upload&&(!file||file.size>6000000)) throw Error('Choose a CSV under 6 MB.')
      const source=upload?'Unverified CSV · '+file.name:'Synthetic demo'
      const next=evaluate(upload?await file.text():demo,limit.trim()?Number(limit):NaN)
      setHistory(h=>[{source:run.source,n:run.n,limit:run.limit,mae:run.model.mae},...h].slice(0,20))
      select(0)
      setRun({...next,source})
    }catch(e){setError(e.message+' Previous results still displayed.')}
    finally{setBusy(false)}
  }
  return <div className="tn-lab">
    <header>
      <small>THURUNET / {t('පර්යේෂණ','RESEARCH')}</small>
      <h2>{t('විනාඩි පහක උෂ්ණත්ව පුරෝකථනය','Five-minute temperature forecast')}</h2>
      <p>{run.source} · {run.limit} °C · {t('පරීක්ෂණය සඳහා පමණි','Replay only · no device control')}</p>
    </header>
    <section className="lab-tools">
      <label>Limit °C <input type="number" step="any" value={limit} onChange={e=>setLimit(e.target.value)}/></label>
      <button disabled={busy} onClick={()=>load(false)}>Run demo</button>
      <input aria-label="Measurements CSV" type="file" accept=".csv" onChange={e=>setFile(e.target.files[0])}/>
      <button disabled={busy} onClick={()=>load(true)}>Evaluate CSV</button>
      <button onClick={()=>window.print()}>Print / PDF</button>
      <p>session,timestamp,temp_c · ISO timestamp with offset · 11+ samples per session, one minute apart. Files stay in this browser.</p>
      {error&&<strong role="alert">{error}</strong>}
    </section>
    <div className="lab-stats">
      {Object.entries({'Sessions':sessions.length,'Forecasts / method':run.n,'Trend MAE':model.mae.toFixed(3)+' °C','MAE reduction':base.mae?((1-model.mae/base.mae)*100).toFixed(1)+'%':'N/A'}).map(([name,v])=><article key={name}>{name}<b>{v}</b></article>)}
    </div>
    <section>
      <h3>{t('උෂ්ණත්වය','Temperature')} · °C</h3>
      <select aria-label="Session" value={index} onChange={e=>select(Number(e.target.value))}>{sessions.map((s,i)=><option key={s.id} value={i}>{s.id}</option>)}</select>
      <ResponsiveContainer width="100%" height={310}>
        <LineChart data={session.data}>
          <CartesianGrid vertical={false} stroke="#dce6e1"/>
          <XAxis dataKey="time" tickFormatter={v=>v.slice(11,16)} minTickGap={28}/>
          <YAxis domain={['auto','auto']} width={45}/>
          <Tooltip formatter={v=>Number(v).toFixed(2)+' °C'}/><Legend/>
          <ReferenceLine y={run.limit} ifOverflow="extendDomain" stroke="#be492f" strokeDasharray="4 5"/>
          {['baseline','trend','actual'].map((key,i)=><Line key={key} dataKey={key} name={['Persistence','Linear trend','Observed'][i]} stroke={['#ad781b','#6552c7','#008367'][i]} strokeWidth={2} dot={session.data.length===1} isAnimationActive={false}/>)}
        </LineChart>
      </ResponsiveContainer>
      <p>Last sample {session.last} · Next 5 min {session.next.toFixed(2)} °C · {session.next>=run.limit?'At or above limit':'Below limit'}</p>
    </section>
    <section><h3>All sessions · mean errors and total alert counts</h3>
      <table><thead><tr>{['Method','MAE °C','RMSE °C','Hits','False alarms','Misses','Correct negatives'].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{[base,model].map((s,i)=><tr key={i}><td>{i?'Linear trend':'Persistence'}</td><td>{s.mae.toFixed(3)}</td><td>{s.rmse.toFixed(3)}</td>{s.counts.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table>
      <p>Lower error is better. Overlapping forecasts are correlated. The demo limit is illustrative.</p>
    </section>
    <ModelComparison t={t}/>
    <VoiceStudy ghId={ghId} t={t}/>
    <SensorStudy ghId={ghId}/>
    <NetworkStudy ghId={ghId} t={t}/>
    {!!history.length&&<section><h3>Previous runs · cleared when leaving this tab</h3>{history.map((h,i)=><p key={i}>{h.source} · {h.limit} °C · {h.n} forecasts · Trend MAE {h.mae.toFixed(3)} °C</p>)}</section>}
  </div>
}
