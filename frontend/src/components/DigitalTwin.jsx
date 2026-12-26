import DecisionPanel from './DecisionPanel'
import React,{useState} from 'react'
import {LineChart,Line,XAxis,YAxis,Tooltip,Legend,ReferenceLine,ResponsiveContainer,CartesianGrid} from 'recharts'
import {defaults,simulate} from './twin.mjs'
import TwinScene from './TwinScene'
import './twin.css'

export default function DigitalTwin({gh,plan,t}){
 const [p,set]=useState(defaults)
 const [h,horizon]=useState(15)
 const rows=simulate(p).slice(0,h+1)
 const end=rows.at(-1)
 const delta=end.scenario-end.passive
 const ref=plan?.climate?.temp_max_c
 const known=plan?.profile_verified&&Number.isFinite(ref)&&ref>=10&&ref<=50&&String(plan.crop).toLowerCase()===String(gh?.crop).toLowerCase()
 const controls=[
  ['start',t('ආරම්භක උෂ්ණත්වය','Initial air'),10,50,'°C'],
  ['outside',t('පිටත උෂ්ණත්වය','Outside air'),10,50,'°C'],
  ['light',t('පිටත ආලෝකය','Incident light'),0,100,'klx'],
  ['shade',t('සෙවණ','Light blocked'),0,100,'%'],
  ['limit',t('උෂ්ණත්ව සීමාව','Alert limit'),10,50,'°C'],
  ['power',t('මුළු විදුලි බලය','Total fan power'),0,4000,'W']
 ]
 return <div className="tn-twin">
  <header><small>THURUNET / {t('අනුකරණය','SIMULATION ONLY')}</small>
   <h2>{t('හරිතාගාර ආකෘතිය','Greenhouse Digital Twin')}</h2>
   <p>{gh?.name} · {gh?.crop} · {t('සජීවී දත්ත හෝ PLC පාලනය නැත','No live readings or PLC commands')}</p>
  </header>
  <div className="tw-layout">
   <section>
    <TwinScene {...p}/>
    <div className="tw-row">{[5,15,30].map(n=><button key={n} aria-pressed={h===n} onClick={()=>horizon(n)}>{n} min</button>)}</div>
    <div className="tw-row" aria-live="polite">
     <div>{t('උෂ්ණත්වය','Air at horizon')}<b>{end.scenario.toFixed(1)} °C</b></div>
     <div>Δ vs passive<b>{delta>0?'+':''}{delta.toFixed(1)} °C</b></div>
     <div>{t('ඇතුළත ආලෝකය','Light inside')}<b>{end.transmitted.toFixed(1)} klx</b></div>
     <div>{t('විදුලි පරිභෝජනය','Fan energy')}<b>{end.kwh.toFixed(3)} kWh</b></div>
    </div>
    <p className={end.scenario>=p.limit?'tw-hot':'tw-ok'}>{end.scenario>=p.limit?t('සීමාවට ළඟා වී හෝ ඉක්මවා ඇත','At or above limit'):t('සීමාවට පහළින්','Below limit')} · {p.limit} °C · +{h} min</p>
   </section>
   <section>
    <h3>{t('අත්හදා බැලීම','Scenario controls')}</h3>
    <div className="tw-row"><button aria-pressed={p.fan} onClick={()=>set({...p,fan:!p.fan})}>{t('පංකා 4','4 fans')} · {p.fan?'ON':'OFF'}</button>
    <button onClick={()=>{set(defaults);horizon(15)}}>{t('යළි සකසන්න','Reset')}</button></div>
    {controls.map(([key,title,min,max,unit])=><label key={key}>{title} <strong>{p[key]} {unit}</strong>
     <input type="range" min={min} max={max} step={key==='power'?10:key==='limit'?0.1:1} value={p[key]} onChange={e=>set({...p,[key]:e.target.valueAsNumber})}/>
    </label>)}
    {known?<button onClick={()=>set({...p,limit:ref})}>Use crop estimate · {ref} °C</button>:<small>{t('වගා සීමාව අතින් සකසන්න','Manual limit · no matching crop estimate')}</small>}
   </section>
  </div>
  <DecisionPanel {...{p,h,set,t}}/>
  <section><h3>{t('උෂ්ණත්ව වෙනස','Air temperature')} · °C</h3>
   <ResponsiveContainer width="100%" height={270}>
    <LineChart data={rows} margin={{top:16,right:20}}>
     <CartesianGrid vertical={false} stroke="#dbe8df"/>
     <XAxis dataKey="minute" unit=" min"/><YAxis domain={['auto','auto']} width={44}/>
     <Tooltip formatter={v=>Number(v).toFixed(2)+' °C'}/><Legend/>
     <ReferenceLine y={p.limit} stroke="#b84822" strokeDasharray="5 4" ifOverflow="extendDomain"/>
     <Line dataKey="passive" name="No fans or shade" dot={false} stroke="#a77a28" strokeWidth={2} isAnimationActive={false}/>
     <Line dataKey="scenario" name="Selected scenario" dot={false} stroke="#007559" strokeWidth={3} isAnimationActive={false}/>
    </LineChart>
   </ResponsiveContainer>
   <details><summary>Model assumptions · uncalibrated</summary>
   Constant outdoor conditions. Each minute, air moves 4% toward outdoor temperature (13% with fans), plus 0.005 °C per transmitted klx. Light is a proxy for solar heating. Energy uses total rated watts × runtime. No humidity, plant transpiration or measured airflow. These estimates are for comparison only.</details>
  </section>
 </div>
}
