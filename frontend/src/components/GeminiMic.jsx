import {Mic,MicOff} from 'lucide-react'
import React,{useState,useEffect,useRef} from 'react'
import {API_BASE} from '../services/api'
import {decodeClip} from './voiceWav.mjs'

function release(job){
  if(!job)return
  clearTimeout(job.timer)
  job.controller.abort()
  job.stream?.getTracks().forEach(track=>track.stop())
  if(job.url)URL.revokeObjectURL(job.url)
}

export default function GeminiMic({ghId,blocked,busy,prepare,edit,t,onFailure}){
  const ref=useRef(null)
  const [phase,set]=useState('idle')
  const [message,note]=useState('')
  useEffect(()=>()=>{const old=ref.current;ref.current=null;release(old)},[])
  function reset(msg=''){
    const old=ref.current
    ref.current=null
    release(old)
    set('idle')
    busy(false)
    note(msg)
  }
  async function record(){
    if(ref.current||blocked||!ghId)return
    const job={controller:new AbortController()}
    ref.current=job
    busy(true)
    prepare()
    set('permission')
    note(t('මයික්‍රෆෝනයට අවසර දෙන්න','Allow microphone access'))
    try{
      job.stream=await navigator.mediaDevices.getUserMedia({audio:true})
      if(ref.current!==job)return release(job)
      const recorder=new MediaRecorder(job.stream)
      const parts=[]
      recorder.ondataavailable=e=>parts.push(e.data)
      recorder.onerror=()=>{if(ref.current===job)reset(t('පටිගත කිරීම අසාර්ථකයි','Recording failed'))}
      recorder.onstop=()=>{
        clearTimeout(job.timer)
        job.stream.getTracks().forEach(track=>track.stop())
        if(ref.current!==job)return
        job.blob=new Blob(parts,{type:recorder.mimeType})
        job.url=URL.createObjectURL(job.blob)
        set('preview')
        note(t('හඬ අසා යැවීම තෝරන්න. Google ගාස්තු අදාළ විය හැක.','Review before uploading. Google API charges may apply.'))
      }
      job.stop=()=>{if(recorder.state==='recording')recorder.stop()}
      recorder.start()
      job.timer=setTimeout(job.stop,12000)
      set('record')
      note(t('පටිගත වෙමින් · තත්පර 12 දක්වා','Recording locally · up to 12 seconds'))
    }catch{
      if(ref.current===job)reset(t('මයික්‍රෆෝනය සහ අවසර බලන්න','Check microphone permissions and browser support'))
    }
  }
  async function upload(){
    const job=ref.current
    if(!job||blocked||phase!=='preview')return
    set('sending')
    note(t('හඬ පෙළට හරවමින්…','Transcribing…'))
    try{
      const body=await decodeClip(job.blob)
      if(ref.current!==job)return
      job.timer=setTimeout(()=>job.controller.abort(),40000)
      const response=await fetch(API_BASE+'/api/v1/greenhouses/'+ghId+'/voice/transcribe',{
        method:'POST',body,signal:job.controller.signal,
        headers:{'Content-Type':'audio/wav',Authorization:'Bearer '+localStorage.getItem('thurunet_token')}
      })
      const data=await response.json()
      if(ref.current!==job)return
      if(!response.ok){onFailure?.('HTTP '+response.status);return reset(typeof data.detail==='string'?data.detail:'HTTP '+response.status)}
      if(typeof data.transcript!=='string'||!data.transcript.trim())throw Error()
      edit(data.transcript)
      reset(t('යැවීමට පෙර වචන සහ අංක පරීක්ෂා කරන්න','Review words and numbers before pressing Send'))
    }catch{
      if(ref.current===job)onFailure?.('decode or network')
      if(ref.current===job)reset(t('හඬ හඳුනාගත නොහැක. නැවත උත්සාහ කරන්න.','Could not transcribe. Try a new clip or use Speak.'))
    }
  }
  const recording=phase==='record'
  return <>
    <button type="button" className="vc-mic" disabled={!recording&&(blocked||!ghId||phase!=='idle')}
      onClick={recording?()=>ref.current?.stop():record}>
      {recording?<MicOff size={17}/>:<Mic size={17}/>}
      {recording?t('නවත්වන්න','Stop'):t('කියන්න','Speak')}
    </button>
    {(message||phase!=='idle')&&<div className="vc-controls" style={{order:5,flexBasis:'100%',minWidth:0}}>
    {phase==='preview'&&<>
      <audio controls style={{maxWidth:'100%'}} src={ref.current?.url}/>
      <button disabled={blocked} onClick={upload}>{t('හඬ Google Gemini වෙත යවන්න','Send audio to Google Gemini')}</button>
    </>}
    {phase!=='idle'&&<button onClick={()=>reset()}>{phase==='sending'?t('බලා සිටීම නවත්වන්න','Stop waiting'):t('ඉවත් කරන්න','Discard')}</button>}
    <small role="status">{message}</small>
    </div>}
  </>
}
