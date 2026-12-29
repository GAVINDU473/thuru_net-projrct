import React,{useState,useEffect,useRef} from 'react'
import GeminiMic from './GeminiMic.jsx'
import {api} from '../services/api'
import {score,totals,exportRows,inspect} from './studyMetrics.mjs'

const samples={
  Sinhala:'දැන් උෂ්ණත්වය කීයද',
  English:'What is the temperature now',
  Mixed:'දැන් temperature එක කීයද'
}
const pct=v=>(100*v).toFixed(1)+'%'
function save(rows){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['\uFEFF',exportRows(rows)],{type:'text/csv;charset=utf-8'}))
  a.download='ThuruNet_voice_'+Date.now()+'.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
export function VoiceStudy({ghId,t}){
  const [rows,setRows]=useState([])
  const [language,choose]=useState('Sinhala')
  const [reference,write]=useState(samples.Sinhala)
  const [engine,select]=useState('Gemini')
  const [busy,lock]=useState(false)
  const [note,say]=useState('')
  const active=useRef(null)
  useEffect(()=>()=>{const r=active.current;active.current=null;r?.abort()},[])
  function finish(heard,failure=''){
    try{
      const metrics=score(reference,heard)
      setRows(old=>[...old,{utc:new Date().toISOString(),language,engine,reference,heard,failure,...metrics}])
      say(failure?'No transcript · '+failure:'Heard “'+heard+'” · WER '+pct(metrics.edits/metrics.words))
    }catch(e){say(e.message)}
  }
  function browser(){
    if(active.current){active.current.stop();return}
    const Speech=window.SpeechRecognition||window.webkitSpeechRecognition
    if(!Speech)return say('Browser speech unavailable. Try a supported browser.')
    try{
      const r=new Speech()
      active.current=r
      r.lang=engine
      let done=false
      const end=(text,reason)=>{
        if(done||active.current!==r)return
        done=true
        finish(text,reason)
      }
      r.onresult=e=>{const s=e.results[0][0].transcript.trim();end(s,s?'':'empty')}
      r.onerror=e=>end('',e.error)
      r.onend=()=>{
        if(active.current!==r)return
        end('','no result')
        active.current=null
        lock(false)
      }
      r.start()
      lock(true)
      say('Listening…')
    }catch{active.current=null;lock(false);say('Could not start recognition. Check microphone permissions.')}
  }
  let valid=true
  try{score(reference,'')}catch{valid=false}
  return <section>
    <h3>{t('හඬ හඳුනාගැනීමේ පරීක්ෂාව','Voice recognition study')}</h3>
    <p>Read the same phrase once per engine. Each attempt is a new recording. No device commands. Browser recognition may use a remote service.</p>
    <div className="lab-tools" style={{marginTop:14}}>
      <select aria-label="Reference language" value={language} disabled={busy} onChange={e=>{choose(e.target.value);write(samples[e.target.value]);say('')}}>
        {Object.keys(samples).map(x=><option key={x}>{x}</option>)}
      </select>
      <select aria-label="Recognition engine" value={engine} disabled={busy} onChange={e=>{select(e.target.value);say('')}}>
        <option value="Gemini">Gemini · Auto</option><option value="si-LK">Browser · සිංහල</option><option value="en-US">Browser · English</option>
      </select>
      <input aria-label="Expected transcript" style={{flex:'1 1 250px',minWidth:0}} value={reference} disabled={busy} maxLength={500} onChange={e=>{write(e.target.value);say('')}}/>
      {engine==='Gemini'?<GeminiMic ghId={ghId} blocked={!valid} busy={lock} prepare={()=>say('')} edit={text=>finish(text)} onFailure={err=>finish('',err)} t={t}/>:
        <button disabled={!valid} onClick={browser}>{busy?'Stop':'Speak'}</button>}
    </div>
    <p role="status">{valid?note:'Enter a reference phrase first.'}</p>
    {rows.length>0&&<table><thead><tr>{['Language · engine','Trials','Failed','Exact','WER','CER'].map(s=><th key={s}>{s}</th>)}</tr></thead>
      <tbody>{totals(rows).map(g=><tr key={g.key}><td>{g.key}</td><td>{g.n}</td><td>{g.failed}</td><td>{pct(g.exact/g.n)}</td><td>{pct(g.wer)}</td><td>{pct(g.cer)}</td></tr>)}</tbody></table>}
    <p>Word and character error rates · lower is better. Failures count as empty transcripts. Export before leaving this page. CSV includes the spoken text.</p>
    <div className="lab-tools" style={{marginTop:12}}>
      <button disabled={!rows.length||busy} onClick={()=>save(rows)}>Export {rows.length} trials</button>
      <button disabled={!rows.length||busy} onClick={()=>{if(window.confirm('Clear all voice trials?')){setRows([]);say('')}}}>Clear trials</button>
    </div>
  </section>
}

export function SensorStudy({ghId}){
  const [data,show]=useState(null)
  const [busy,lock]=useState(false)
  const [error,warn]=useState('')
  async function check(){
    lock(true);show(null);warn('')
    try{
      const [h,t]=await Promise.all([api.getHistory(ghId),api.getTelemetry(ghId)])
      if(!h.ok||!t.ok||t.data.greenhouse_id!==ghId)throw Error('Could not load site readings.')
      const rows=h.data.history,plan=t.data.climate_plan
      const advice=[]
      if(t.data.online&&plan?.profile_verified){
        const c=plan.climate
        const {temperature:v,water_level:w,light_lux:l}=t.data
        if(Number.isFinite(v)&&v>c.temp_max_c)advice.push('High temperature · compare ventilation scenarios.')
        if(Number.isFinite(v)&&v<c.temp_min_c)advice.push('Low temperature · inspect heat loss.')
        if(Number.isFinite(w)&&w<c.water_min_pct)advice.push('Low moisture · inspect irrigation and probe.')
        if(Number.isFinite(l)&&l<c.lux_min)advice.push('Below light reference · check daylight and shade.')
      }else advice.push('Live advice unavailable · check PLC and crop profile.')
      show({...inspect(rows),timestamp:rows.at(-1)?.timestamp,advice})
    }catch(e){warn(e.message)}finally{lock(false)}
  }
  return <section>
    <h3>Sensor health & crop checks</h3>
    <div className="lab-tools"><button disabled={busy||!ghId} onClick={check}>{busy?'Checking…':'Check this greenhouse'}</button></div>
    <p>Read-only snapshot · last 30 stored samples. A flat signal or a jump is a reason to inspect the probe, not a confirmed failure.</p>
    <div role="status">{error}{data&&<>
      <p>Last stored reading · {data.timestamp||'No history'} · {data.missing}/{data.n} missing temperatures</p>
      <b>{data.flag}</b>
      {data.center!=null&&<p>Latest {data.last} °C · previous 8 median {data.center.toFixed(2)} °C</p>}
      {data.advice.map(s=><p key={s}>{s}</p>)}
    </>}</div>
  </section>
}
