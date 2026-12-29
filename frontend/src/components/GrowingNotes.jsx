import React,{useState} from 'react'
import {api} from '../services/api'
import {scope} from './cropViewData.mjs'
import {catalog} from './search.mjs'
import plants from './plants.json'

const entries=catalog([],plants,[])
function identify(crop){
 const name=crop.trim().toLowerCase().replace(/^(merry gold|mary gold|merigold)$/,'marigold')
 const matches=entries.filter(p=>[p.name,p.common,p.botanical,p.common+' - '+p.botanical].some(x=>x?.toLowerCase()===name))
 return matches.length===1?matches[0]:null
}
export default function GrowingNotes({gh,user,mode,t}){
 const plant=identify(gh.crop)
 const lang=t('si','en')
 const key=scope(user,gh,['notes-v1',lang])
 return <Editor key={key} storageKey={key} {...{gh,plant,lang,mode,t}}/>
}
function Editor({storageKey,gh,plant,lang,mode,t}){
 const labels={crop:t('පරිසරය','Climate'),growth:t('වර්ධනය','Growth'),fertigation:t('ජලය හා පොහොර','Water and nutrients')}
 const [saved,setSaved]=useState(()=>{
  try{
   const value=JSON.parse(localStorage.getItem(storageKey))
   return Object.keys(labels).every(k=>typeof value?.[k]==='string')?value:null
  }catch{return null}
 })
 const [draft,setDraft]=useState(null)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 async function generate(){
  setError('');setBusy(true)
  try{
   const r=await api.growingNotes(gh.id,(plant?.botanical||'').slice(0,160),lang)
   if(r.ok&&r.data.notes)setDraft(r.data.notes)
   else setError(r.status===503?t('Gemini සැකසුම් බලන්න.','Check Gemini settings or start with --plans.'):t('කෙටුම්පත නොලැබුණි.','No usable draft. Try again or write your own.'))
  }finally{setBusy(false)}
 }
 function save(value){
  try{
   if(value)localStorage.setItem(storageKey,JSON.stringify(value))
   else localStorage.removeItem(storageKey)
   setSaved(value);setDraft(null);setError('')
  }catch{setError(t('සුරැකීමට නොහැක.','Could not save in this browser.'))}
 }
 return <article>
  <div className="cv-row"><b>{labels[mode]} · {t('වගා සටහන්','Care notes')}</b>
   {plant&&<i>{plant.botanical} · PDF p.{plant.page}</i>}</div>
  {saved&&<p className="cv-value">{saved[mode]}</p>}
  <p className="tn-muted">{t('Gemini වෙත යවන්නේ බෝග නම, තිබේ නම් උද්භිද නම හා භාෂාව පමණි. උපදෙස් පරීක්ෂා කරන්න. සටහන් මෙම browser එකේ පමණි.','Gemini receives the crop name, available botanical name and language. Check advice before use. Notes stay in this browser and never control devices.')}</p>
  {!draft?<div className="cv-row">
   <button className="tn-button" disabled={busy} onClick={generate}>{busy?t('සකසමින්…','Preparing…'):t('Gemini කෙටුම්පතක් ගන්න','Draft with Gemini')}</button>
   <button disabled={busy} onClick={()=>{setError('');setDraft(saved||{crop:'',growth:'',fertigation:''})}}>{saved?t('සංස්කරණය','Edit'):t('මම ලියන්නම්','Write my own')}</button>
   {saved&&<button disabled={busy} onClick={()=>{if(confirm(t('කොටස් තුනම මකන්නද?','Remove all three notes?')))save(null)}}>{t('මකන්න','Remove')}</button>}
  </div>:<>
   <h3>{t('කොටස් තුනම පරීක්ෂා කරන්න','Review all three sections')}</h3>
   {Object.entries(labels).map(([k,title])=><label key={k} style={{display:'block',marginTop:10}}>{title}
    <textarea rows={3} style={{width:'100%',display:'block',padding:10,border:'1px solid currentColor',borderRadius:10}} maxLength={500} value={draft[k]} onChange={e=>setDraft({...draft,[k]:e.target.value})}/>
   </label>)}
   <div className="cv-row"><button className="tn-button" disabled={Object.values(draft).some(s=>!s.trim())} onClick={()=>save(draft)}>{t('පරීක්ෂා කර සුරකින්න','Save reviewed notes')}</button>
   <button onClick={()=>setDraft(null)}>{t('අවලංගු කරන්න','Cancel')}</button></div>
  </>}
  {error&&<p role="alert">{error}</p>}
 </article>
}
