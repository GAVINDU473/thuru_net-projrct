import GrowingNotes from './GrowingNotes.jsx'
import PlantPlan,{stageNames} from './PlantPlan.jsx'
import React,{useEffect,useState} from 'react'
import {Leaf,CalendarDays,Droplets,Sun,Thermometer,Download} from 'lucide-react'
import {Panel,Metric} from './PortalPages.jsx'
import {dayKey,cycleDate,phases,compare,slots,scope,csvText} from './cropViewData.mjs'
import './cropViews.css'

const units=(n,u='')=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:3})+u:'—'
function exportFile(name,data){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([csvText(data)],{type:'text/csv;charset=utf-8'}))
 a.download=name+'.csv';a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function useList(key){
 const [items,show]=useState(()=>{
  try{const r=JSON.parse(localStorage.getItem(key));return Array.isArray(r)?r.filter(x=>typeof x==='string'):[]}catch{return []}
 })
 const [error,warn]=useState(false)
 function save(next){
  try{localStorage.setItem(key,JSON.stringify(next));show(next);warn(false);return true}
  catch{warn(true);return false}
 }
 return [items,save,error]
}
function Local({t,error}){
 return <p role="status" className="tn-muted">{error?t('සුරැකීමට නොහැක.','Could not save. Check browser storage.'):t('මෙම browser එකේ පමණක් සුරැකේ.','Saved in this browser only.')}</p>
}
function Climate({plan,tel,t}){
 const c=plan.climate
 const online=tel?.online===true
 const metrics=[
  [Thermometer,t('වායු උෂ්ණත්වය','Air temperature'),tel?.temperature,c.temp_min_c,c.temp_max_c,' °C',t('පංකා සීමාව','Fan trigger'),c.fan_trigger_c],
  [Sun,t('ආලෝකය','Light intensity'),tel?.light_lux,c.lux_min,c.shade_trigger_lux,' lx',t('සෙවණ සීමාව','Shade trigger'),c.shade_trigger_lux]
 ]
 return <>
  <div className="tn-kpis">
   <Metric title={t('බෝග කාණ්ඩය','Crop group')} value={plan.category}/>
   <Metric title={t('යොමු කලාපය','Reference region')} value={plan.emulated_country}/>
   <Metric title={t('දත්ත මූලාශ්‍රය','Profile engine')} value={plan.engine}/>
  </div>
  <div className="cv-row"><h3>{t('සංවේදක හා බෝග සීමා','Climate check')}</h3><span className="cv-label">{online?t('PLC සක්‍රියයි','PLC online'):t('PLC සම්බන්ධ නැත','PLC offline')}</span></div>
  <div className="cv-grid">{metrics.map(([Icon,name,v,lo,hi,u,label,trigger])=>{
    const state=online?compare(v,lo,hi):null
    const digital=online&&u===' lx'&&!Number.isFinite(v)&&tel.light_state
    return <article key={u}>
     <div className="cv-row"><Icon size={21}/><b>{name}</b></div>
     <strong>{state?units(v,u):digital||'—'}</strong>
     <p className={'cv-value '+(state&&state!=='inside'?'cv-alert':'')}>{digital?t('ඩිජිටල් අගය lux සමඟ සැසඳිය නොහැක.','Digital reading only · no lux comparison'):state?({low:t('සීමාවට අඩුයි','Below reference'),high:t('සීමාවට වැඩියි','Above reference'),inside:t('සීමාව තුළයි','Within reference')})[state]:t('දැනට අගයක් නැත','No current reading')}</p>
     <div className="cv-line"><span>{t('යොමු පරාසය','Reference band')}</span><b>{units(lo)} – {units(hi,u)}</b></div>
     <div className="cv-line"><span>{label}</span><b>{units(trigger,u)}</b></div>
    </article>
  })}</div>
  <p className="tn-muted">{t('සීමා ඇස්තමේන්තු පමණි. පාලනයට පෙර තහවුරු කරන්න.','Profile estimates only. Verify locally before changing automation.')}</p>
 </>
}
function Growth({gh,plan,tel,t,user}){
 const [notes,save,error]=useList(scope(user,gh,'observations'))
 const [draft,edit]=useState('')
 const day=plan?.growth_day??gh.growth_day
 const cycle=plan?.profile_verified?plan.cycle_days:null
 const end=cycleDate(gh.planted_date,cycle)
 const forecast=tel?.yield_forecast
 const names=stageNames(plan||{},t)
 return <>
  <div className="tn-kpis">
   <Metric title={t('රෝපණ දිනය','Planted')} value={gh.planted_date}/>
   <Metric title={t('වගා දිනය','Growth day')} value={cycle?day+' / '+cycle:day}/>
   <Metric title={t('පැළ ගණන','Plants')} value={gh.plant_count}/>
   <Metric title={t('අපේක්ෂිත චක්‍ර අවසානය','Estimated cycle end')} value={end||'—'}/>
  </div>
  {cycle?<article>
   <div className="cv-row"><b>{t('වර්ධන කාලසටහන','Growth timeline')}</b><span className="cv-label">{day>cycle?t('චක්‍රය අවසන්','Past estimated cycle'):day===cycle?t('අවසන් දිනය','Final estimated day'):(cycle-day)+t(' දින ඉතිරි',' days remaining')}</span></div>
   <progress aria-label="Cycle progress" value={Math.min(day,cycle)} max={cycle}/>
   <div className="cv-stages">{phases(cycle,day).map(p=><div className={'cv-'+p.state} key={p.i}><b>{names[p.i]}</b><p>{t('දින ','Days ')}{p.start}–{p.end}</p></div>)}</div>
   {forecast&&<div className="cv-line"><span>{t('ඇස්තමේන්තුගත අස්වැන්න','Projected yield · estimate')}</span><b>{units(forecast.projected_total_yield,' '+forecast.yield_unit)}</b></div>}
   <p className="tn-muted">{t('මෙය දින අනුව ඇස්තමේන්තුවකි. නිරීක්ෂණ පහත ලියන්න.','Stages use the planting date and reference cycle. Record actual observations below.')}</p>
  </article>:<p>{t('මෙම බෝගයට තහවුරු කළ කාලසටහනක් නැත.','No matched growth schedule for this crop.')}</p>}
  <div className="cv-row"><h3>{t('වගා සටහන්','Growth journal')}</h3>
   <button className="tn-button" disabled={!notes.length} onClick={()=>exportFile('growth-'+gh.id,[['Greenhouse','Crop','Observation'],...notes.map(x=>[gh.name,gh.crop,x])])}><Download size={15}/> CSV</button></div>
  <form className="cv-row" onSubmit={e=>{e.preventDefault();if(draft.trim()&&save([dayKey()+' · '+draft.trim(),...notes]))edit('')}}>
   <input aria-label="Observation" maxLength={500} value={draft} onChange={e=>edit(e.target.value)} placeholder={t('පැළ උස, මල් ගණන හෝ වෙනස්කම්','Plant height, first flowers or visible changes')}/>
   <button disabled={!draft.trim()} className="tn-button">{t('සටහන එක් කරන්න','Add observation')}</button>
  </form>
  {notes.map((n,i)=><div className="cv-line" key={i}><span>{n}</span><button onClick={()=>{if(window.confirm(t('සටහන මකන්නද?','Delete this observation?')))save(notes.filter((_,j)=>i!==j))}}>{t('මකන්න','Delete')}</button></div>)}
  <Local t={t} error={error}/>
 </>
}
function Schedule({gh,user,t,rows,date}){
 const [done,save,error]=useList(scope(user,gh,['schedule',date,rows]))
 const count=rows.filter(r=>done.includes(r.time)).length
 return <article>
  <div className="cv-row"><b>{t('අද කාලසටහන','Today’s schedule')} · {date}</b><span className="cv-label">{count} / {rows.length} {t('සටහන් කළා','checked')}</span></div>
  <progress aria-label="Checked doses" value={count} max={rows.length}/>
  {rows.map(r=><label className="cv-dose" key={r.time}>
   <input type="checkbox" checked={done.includes(r.time)} onChange={e=>save(e.target.checked?[...done,r.time]:done.filter(x=>x!==r.time))}/>
   <b>{r.time}</b><span>{units(r.water,' L')}</span><span>{units(r.grams,' g')}</span>
  </label>)}
  <div className="cv-row"><button className="tn-button" onClick={()=>exportFile('schedule-'+gh.id+'-'+date,[['Date','Crop','Time','Planned L','Planned g','Manual check'],...rows.map(r=>[date,gh.crop,r.time,r.water,r.grams,done.includes(r.time)])])}><Download size={15}/> CSV</button><Local error={error} t={t}/></div>
  <p className="tn-muted">{t('ලකුණු කිරීමෙන් පොම්ප ක්‍රියා නොකරයි. සැලැස්ම වෙනස් වුවහොත් ලකුණු වෙන්ව තබයි.','Checks are manual and never start pumps. Each revised schedule has its own checks.')}</p>
 </article>
}
function Fertigation({gh,plan,user,t}){
 const f=plan.fertigation,rows=slots(f)
 const [date,setDate]=useState(dayKey)
 useEffect(()=>{const id=setInterval(()=>setDate(dayKey()),15000);return ()=>clearInterval(id)},[])
 return <>
  <div className="tn-kpis">
   <Metric title={t('දෛනික ජලය','Water / day')} value={units(f.daily_water_liters,' L')}/>
   <Metric title={t('දෛනික පොහොර','Fertilizer / day')} value={units(f.daily_alberts_grams,' g')}/>
   <Metric title={t('ඉලක්ක pH','Target pH')} value={f.target_ph}/>
   <Metric title={t('ඉලක්ක EC','Target EC')} value={units(f.target_ec_ms,' mS/cm')}/>
  </div>
  <div className="cv-row"><b>NPK · {f.npk_ratio}</b><span>{f.plant_count} {t('පැළ','plants')}</span>{f.disease_adjusted&&<span className="cv-label">{t('රෝග අනුව සංශෝධිතයි','Disease adjustment applied')}</span>}</div>
  <p>{t(f.condition_note_si,f.condition_note_en)}</p>
  <p className="tn-muted">{t('ඇස්තමේන්තු පමණි. භාවිතයට පෙර ප්‍රමාණ තහවුරු කරන්න.','Planning estimates only. Verify amounts before application. Times use the browser’s local day.')}</p>
  {rows.length?<Schedule key={date+JSON.stringify(rows)} {...{gh,user,t,rows,date}}/>:<p role="alert">{t('කාලසටහන පරීක්ෂා කරන්න.','Incomplete schedule. Review the crop plan.')}</p>}
 </>
}
export default function CropViews({gh,tel,mode,user,t}){
 const current=gh&&tel?.greenhouse_id===gh.id?tel:null
 const plan=current?.climate_plan??gh?.climate_plan
 const [Icon,title,Page]={
  crop:[Leaf,t('බෝග තොරතුරු','Crop Intelligence'),Climate],
  growth:[CalendarDays,t('වගා ප්‍රගතිය','Growth Manager'),Growth],
  fertigation:[Droplets,t('පොහොර හා ජලය','Fertigation'),Fertigation]
 }[mode]
 const ready=gh&&(mode==='growth'||(plan?.profile_verified&&plan[mode==='crop'?'climate':'fertigation']))
 return <div className={'crop-view cv-'+mode}><Panel title={<span className="cv-title"><Icon size={24}/>{title}</span>} subtitle={gh&&gh.name+' · '+gh.crop}>
  {gh&&<PlantPlan {...{gh,plan,mode,t}}/>}
  {gh&&<GrowingNotes {...{gh,user,mode,t}}/>}
  {mode==='fertigation'&&plan?.growth_day>plan?.cycle_days?null:ready?<Page {...{gh,user,t,plan}} tel={current}/>:gh?null:<p>{t('හරිතාගාරයක් තෝරන්න.','Select a greenhouse.')}</p>}
 </Panel></div>
}
