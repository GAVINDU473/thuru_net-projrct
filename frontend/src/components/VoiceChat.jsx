import GeminiMic from './GeminiMic.jsx'
import React,{useEffect,useRef,useState} from 'react'
import {Mic,MicOff,Send,Volume2,Leaf,Sun,Fan,Thermometer,Droplets} from 'lucide-react'
import './voiceChat.css'

const examples=['If temperature is above 30 turn fan on and below 25 turn fan off','Temperature eka 30ta wadi nam fan eka danna','උෂ්ණත්වය 30ට වැඩි නම් ෆෑන් එක දාන්න']
export default function VoiceChat({gh,t,lang,online,history,reply,review,confirm,clear,blocks,txt,edit,run,listening,startMic,micLang,setMicLang,alternatives}){
 const log=useRef(null),speaker=useRef(null)
 const [reading,setReading]=useState(null)
 const [warning,warn]=useState('')
 const language=item=>/[\u0D80-\u0DFF]/.test(item.text)?'si':/[a-z]/i.test(item.text)?'en':lang
 const answer=item=>language(item)==='si'?item.message_si:item.message_en
 const synth=window.speechSynthesis
 const [cloudBusy,setCloudBusy]=useState(false)
 const disabled=cloudBusy||listening||reply?.pending
 useEffect(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight},[history,reply])
 useEffect(()=>()=>{if(speaker.current){speaker.current=null;synth?.cancel()}},[synth])
 function stop(){
  if(speaker.current){speaker.current=null;synth.cancel()}
  setReading(null);warn('')
 }
 function read(item){
  stop()
  if(reading===item.seq)return
  const code=language(item)
  const voice=synth.getVoices().find(v=>v.localService&&v.lang.toLowerCase().startsWith(code))
  if(!voice)return warn(t('මෙම භාෂාව සඳහා උපාංගයේ හඬක් නැහැ.','No local voice for this language.'))
  const u=new SpeechSynthesisUtterance(answer(item))
  u.voice=voice;u.lang=voice.lang
  u.onend=u.onerror=()=>{if(speaker.current===u){speaker.current=null;setReading(null)}}
  speaker.current=u;setReading(item.seq);synth.speak(u)
 }
 return <div className="vchat">
  <header><Leaf size={25}/><div><strong>ThuruNet Voice</strong><small>{gh?.name} · {gh?.crop}</small></div>
   <span>{online?'● PLC online':'○ PLC offline'}</span>
   <button disabled={disabled} onClick={()=>{stop();clear()}}>{t('මකන්න','Clear chat')}</button>
  </header>
  <div ref={log} className="vc-log" role="log" aria-live="polite">
   {!history.length&&<div className="vc-empty"><Leaf size={34}/><h2>{t('අද මොනවාද බලමු?','What would you like to check?')}</h2>
    <p>{t('දත්ත විමසන්න හෝ පංකා නීතියක් සකසන්න.','Ask for a reading or draft a fan rule for Block Studio.')}</p></div>}
   {history.map(item=><div key={item.seq}>
    <div className="vc-user">{item.text}</div>
    <article className={item.ok?'':'vc-note'}>
     <small>ThuruNet · {new Date(item.time).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</small>
     <p>{answer(item)}</p>
     {item.drafts?.map(r=><div className="vc-rule" key={r.operator}>IF °C {r.operator} {r.threshold} → FAN {r.action}</div>)}
     {synth&&<button disabled={disabled} onClick={()=>read(item)}><Volume2 size={15}/>{reading===item.seq?t('නවත්වන්න','Stop'):t('අසන්න','Read aloud')}</button>}
    </article>
   </div>)}
   {reply&&!reply.seq&&<p role="status">{t(reply.message_si,reply.message_en)}</p>}
  </div>
  {warning&&<p role="status">{warning}</p>}
  {review&&<div className="vc-controls"><strong>{gh?.name} · {t(reply.message_si,reply.message_en)}</strong>
   <button onClick={()=>edit('')}>{t('අවලංගු කරන්න','Cancel')}</button>
   <button className="vc-send" onClick={confirm}>{t('තහවුරු කරන්න','Confirm hardware command')}</button></div>}
  {reply?.drafts?.length>0&&<button onClick={blocks}>{t('නීති පරීක්ෂා කරන්න','Review in Block Studio')}</button>}
  <div className="vc-controls">
   {[[Thermometer,'Temperature','උෂ්ණත්වය'],[Sun,'Light level','ආලෝකය'],[Fan,'Fan status','පංකාව'],[Droplets,'Water level','ජල මට්ටම']].map(([Icon,q,si])=>
    <button key={q} disabled={disabled} onClick={()=>run(q)}><Icon size={16}/>{t(si,q)}</button>)}
   {reply?.topic==='temperature'&&<button disabled={disabled} onClick={()=>run(t('ඒක වැඩිද','Is that high?'))}>{t('ඒක වැඩිද?','Is that high?')}</button>}
   {reply?.topic&&<button disabled={disabled} onClick={()=>run('Check again')}>{t('ආයෙත් බලන්න','Check again')}</button>}
  </div>
  <div className="vc-compose">
   <select disabled={disabled} aria-label="Speech language" value={micLang} onChange={e=>{stop();edit("");setMicLang(e.target.value)}}>
    <option value="auto">{t('ස්වයංක්‍රීය · සිංහල + English','Auto · සිංහල + English')}</option>
    <option value="si-LK">Browser · සිංහල</option>
    <option value="en-US">Browser · English</option>
   </select>
   {micLang==='auto' ? <GeminiMic ghId={gh?.id} blocked={listening||reply?.pending||review} busy={setCloudBusy} prepare={stop} edit={edit} t={t}/> : <button disabled={cloudBusy||reply?.pending} onClick={()=>{stop();startMic()}} className="vc-mic">{listening?<MicOff size={17}/>:<Mic size={17}/>}
    {listening?t('නවත්වන්න','Stop'):t('කියන්න','Speak')}</button>}
   <input aria-label="Transcript" maxLength={500} disabled={disabled} value={txt} onChange={e=>edit(e.target.value)}
    onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)run(txt)}} placeholder={t('ඔබේ ප්‍රශ්නය ලියන්න','Type or review your transcript…')}/>
   <button className="vc-send" disabled={disabled||!txt.trim()} aria-label="Send" onClick={()=>run(txt)}><Send size={18}/></button>
  </div>
  {!!alternatives.length&&<div className="vc-controls">
   <small>{t("වෙනත් යෝජනා","Other transcripts")}</small>
   {alternatives.map(text=><button key={text} disabled={disabled} onClick={()=>edit(text)}>{text}</button>)}
  </div>}
  {listening&&<div className="vc-wave" role="status">{t('සවන් දෙමින්','Listening')}{Array.from({length:12},(_,i)=><i key={i} style={{animationDelay:-i*.17+'s'}}/>)}</div>}
  <div className="vc-controls"><small>{t('උදාහරණ','Try a draft')}</small>
   {examples.map((s,i)=><button key={s} disabled={disabled} onClick={()=>edit(s)}>{['English','Singlish','සිංහල'][i]}</button>)}
   <small>{t('අවසාන පිළිතුරු 12 මෙම සැසියට පමණි','Last 12 replies · session only')}</small>
  </div>
 </div>
}
