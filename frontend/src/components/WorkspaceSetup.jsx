import plants from './plants.json';
import {catalog,search,worldwide} from './search.mjs';
import React,{useState,useEffect} from 'react';
import {api} from '../services/api';

export function Credit({t}){return <footer className="tn-credit">© 2026 ThurNet Micro_PLC · {t('සංවර්ධක','Developed by')} <strong>G. Samarakoon</strong></footer>}
export function CropPicker({crops,value,onChange,t}){
 const [open,setOpen]=useState(false);
 const query=value.trim().toLowerCase();
 const extra=['Tomato','Roma Tomato','Beefsteak Tomato','Cucumber','Chilli','Basil','Mint','Spinach','Kale','Pak Choi','Broccoli','Cauliflower','Capsicum','Eggplant','Okra','Coriander','Parsley','Swiss Chard','Radish','Carrot','Watermelon','Zucchini','Peas','Marigold','Lavender'];
 const all=React.useMemo(()=>catalog(crops,plants,extra),[crops])
 const [remote,setRemote]=useState({})
 const [selected,setSelected]=useState(null)
 const [online,setOnline]=useState(true)
 const enabled=open&&online&&query.length>=3
 useEffect(()=>{
  if(!enabled)return
  const ctl=new AbortController()
  let stale=false,timeout
  setRemote({query,loading:true})
  const timer=setTimeout(async()=>{
   timeout=setTimeout(()=>ctl.abort(),7500)
   try{
    const rows=await worldwide(query,ctl.signal)
    if(!stale)setRemote({query,rows})
   }catch{if(!stale)setRemote({query,failed:true})}
   finally{clearTimeout(timeout)}
  },450)
  return ()=>{stale=true;clearTimeout(timer);clearTimeout(timeout);ctl.abort()}
 },[query,enabled])
 const local=search(all,value)
 const globalRows=enabled&&remote.query===query?(remote.rows||[]):[]
 const extraRows=globalRows.filter(r=>!local.some(l=>l.name.toLowerCase()===r.name.toLowerCase()))
 const matches=[...local.slice(0,4),...extraRows,...local.slice(4)]
 const matched=selected?.name===value?selected:matches.find(c=>c.name.toLowerCase()===query)
 const [limit,setLimit]=useState(12)
 const [active,setActive]=useState(-1)
 const uid=React.useId()
 const list=matches.slice(0,limit)
 const select=c=>{setSelected(c);onChange(c.name);setOpen(false);setActive(-1)}
 const details=c=><small style={{display:'block',whiteSpace:'normal',overflowWrap:'anywhere',lineHeight:1.6}}>
  {c.gbif&&<>GBIF #{c.gbif} · {c.family} · {c.status} {c.common} {c.accepted}<br/></>}
  {c.botanical&&<><i>{c.botanical}</i> · {c.family} · {c.category}<br/>{t('නිජ ප්‍රදේශය','Native range')}: {c.native} · PDF p.{c.page}<br/></>}
  {t('වගා පැතිකඩේ රට','Growing reference country')}: {c.best_country||t('තහවුරු කර නැත','Not verified')}
  {c.cycle_days?' · ~'+c.cycle_days+' '+t('දින','days'):''}
 </small>
 return <div className="tn-crop-picker" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false)}}>
 <label>{t('බෝගය','Crop')}<input required maxLength={80} autoComplete="off" value={value}
 placeholder={t('නම, ශාක කුලය හෝ රට','Name, family or country')}
 onFocus={e=>{e.target.select();setOpen(true);setActive(-1)}}
 onChange={e=>{setSelected(null);onChange(e.target.value);setOpen(true);setActive(-1);setLimit(12)}}
 onKeyDown={e=>{
 if(e.key==='Escape'){setOpen(false);setActive(-1)}
 if(['ArrowDown','ArrowUp'].includes(e.key)&&list.length){
 e.preventDefault();setOpen(true)
 const i=Math.max(0,Math.min(list.length-1,active+(e.key==='ArrowDown'?1:-1)))
 setActive(i);requestAnimationFrame(()=>document.getElementById(uid+i)?.scrollIntoView({block:'nearest'}))}
 if(open&&e.key==='Enter'&&list[active]){e.preventDefault();select(list[active])}
 }}/></label>
 {open&&<div className="tn-crop-results" style={{maxHeight:'min(320px,40vh)',overflowY:'auto'}}>
 <small role="status">{!online?t('දේශීය ලැයිස්තුව','Offline catalogue'):!enabled?t('ලෝක සෙවුමට අකුරු 3ක් දෙන්න','Type 3 letters for global search'):remote.query!==query||remote.loading?'GBIF…':remote.failed?t('GBIF සම්බන්ධ නැත','GBIF unavailable. Local results only.'):'GBIF · '+globalRows.length}</small>
 {list.map((c,i)=><button key={c.name} id={uid+i} type="button" style={{display:'block',height:'auto',whiteSpace:'normal',outline:i===active?'2px solid #16a34a':undefined,outlineOffset:-2}} onMouseDown={e=>e.preventDefault()} onClick={()=>select(c)}><strong>{c.name}</strong>{details(c)}</button>)}
 {matches.length>limit&&<button type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>setLimit(limit+24)}>{t('තවත් බලන්න','Show more')} ({matches.length-limit})</button>}
 {query&&!matched&&<button type="button" onClick={()=>setOpen(false)}>{t('අභිරුචි බෝගය','Use custom crop')}: {value}</button>}</div>}
 {matched&&details(matched)}
 {matched?.gbif&&<a target="_blank" rel="noreferrer" href={'https://www.gbif.org/species/'+matched.gbif}>GBIF ↗</a>}
 <label style={{display:'flex',gap:6}}><input style={{width:'auto'}} type="checkbox" checked={online} onChange={e=>setOnline(e.target.checked)}/>{t('නම GBIF වෙත යවා සොයන්න','Send plant name to GBIF for global search')}</label>
 <small>{t('නම හඳුනාගැනීමෙන් වගා යෝග්‍යතාව තහවුරු නොවේ.','Name match only. Greenhouse suitability unknown.')}</small>
 <small>{t('ස්වයංක්‍රීය පාලනයට පෙර වගා තත්ත්ව තහවුරු කරන්න.','Verify growing targets before automation.')}</small></div>
}
export function LayoutEditor({gh,t,onRefresh}){
 const [zones,setZones]=useState([]),[slots,setSlots]=useState(0),[assigned,setAssigned]=useState(false),[editing,setEditing]=useState(false),[ready,setReady]=useState(false),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
 const load=async()=>{const r=await api.getLayout(gh.id);if(r.ok){setZones(r.data.zones);setSlots(r.data.camera_slots);setAssigned(r.data.physical_assigned);setReady(true)}else setMsg(String(r.error))};
 useEffect(()=>{load()},[gh.id]);
 const update=(i,k,v)=>setZones(a=>a.map((z,j)=>j===i?{...z,[k]:v}:z));
 const add=()=>{const used=new Set(zones.map(z=>`${z.row}:${z.col}`));let next=Array.from({length:64},(_,i)=>[Math.floor(i/8),i%8]).find(([r,c])=>!used.has(`${r}:${c}`));if(next)setZones(a=>[...a,{name:`Zone ${a.length+1}`,kind:'Bed',row:next[0],col:next[1],camera_slot:null}])};
 const save=async()=>{setBusy(true);setMsg('');try{const r=await api.saveLayout(gh.id,zones);if(r.ok){setZones(r.data.zones);setEditing(false);setMsg(t('සැලැස්ම සුරැකිණි','Layout saved'));await onRefresh()}else setMsg(typeof r.error==='string'?r.error:'Check zone details')}finally{setBusy(false)}};
 return <section className="tn-layout-editor"><div className="tn-layout-heading"><div><h2>{t('හරිතාගාර සැලැස්ම','Greenhouse layout')}</h2><p>{t('ඔබේ වගා කලාප සහ කැමරා සකසන්න.','Configure your own growing zones and camera assignments.')}</p></div><button type="button" disabled={!ready||busy} onClick={()=>{if(editing)load();setEditing(!editing)}}>{editing?t('වසන්න','Close'):t('සැලැස්ම සංස්කරණය','Edit layout')}</button></div>
 {!editing&&<p>{zones.length} {t('කලාප','zones')} · {zones.filter(z=>z.camera_slot).length} {t('කැමරා වෙන් කර ඇත','camera slots assigned')}</p>}
 {editing&&<><p>{t('පේළි හා තීරු 1–8 අතර තෝරන්න.','Choose rows and columns from 1–8.')} {!assigned&&t('සජීවී කැමරා ජාලය server එකෙන් සම්බන්ධ කළ යුතුයි.','Live cameras require server-side greenhouse assignment.')}</p><div className="tn-layout-rows">{zones.map((z,i)=><div className="tn-layout-row" key={z.zone_key||i}><label>{t('නම','Name')}<input value={z.name} maxLength={80} onChange={e=>update(i,'name',e.target.value)}/></label><label>{t('වර්ගය','Type')}<select value={z.kind} onChange={e=>update(i,'kind',e.target.value)}>{['Bed','Pot','Row','Tower','Other'].map(k=><option key={k}>{k}</option>)}</select></label><label>{t('පේළිය','Row')}<select value={z.row} onChange={e=>update(i,'row',+e.target.value)}>{Array.from({length:8},(_,j)=><option key={j} value={j}>{j+1}</option>)}</select></label><label>{t('තීරුව','Column')}<select value={z.col} onChange={e=>update(i,'col',+e.target.value)}>{Array.from({length:8},(_,j)=><option key={j} value={j}>{j+1}</option>)}</select></label><label>{t('කැමරාව','Camera')}<select value={z.camera_slot??''} onChange={e=>update(i,'camera_slot',e.target.value?+e.target.value:null)}><option value="">{t('ඡායාරූප පමණයි','Photo only')}</option>{Array.from({length:slots},(_,j)=><option key={j} value={j+1}>CAM {j+1}</option>)}</select></label><button type="button" onClick={()=>setZones(a=>a.filter((_,j)=>i!==j))}>{t('ඉවත් කරන්න','Remove')}</button></div>)}</div><div className="tn-layout-actions"><button type="button" disabled={zones.length>=64||busy} onClick={add}>+ {t('කලාපයක් එක් කරන්න','Add zone')}</button><button type="button" disabled={busy} onClick={save}>{busy?'...':t('සුරකින්න','Save layout')}</button><button type="button" disabled={busy} onClick={()=>{load();setEditing(false)}}>{t('අවලංගු','Cancel')}</button></div></>}
 {msg&&<p role="status">{msg}</p>}</section>
}
