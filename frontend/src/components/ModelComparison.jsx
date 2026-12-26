import React,{useState} from 'react'
import {BarChart,Bar,XAxis,YAxis,Tooltip,CartesianGrid,ResponsiveContainer} from 'recharts'
import demo from './modelDemo.json'
import {validateReport} from './modelReport.mjs'

export default function ModelComparison({t}){
 const [report,set]=useState(demo)
 const [error,fail]=useState('')
 const [metric,choose]=useState('mae')
 async function load(e){
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  try{
   if(file.size>64000)throw Error()
   set(validateReport(JSON.parse(await file.text())))
   fail('')
  }catch{fail('Invalid report. Existing results retained. Use compare_models.py output.')}
 }
 const best=Math.min(...report.models.map(m=>m.mae))
 return <section>
  <h3>{t('ආකෘති සංසන්දනය','Model comparison')} · 5 min</h3>
  <strong>{report===demo?'Synthetic demo':report.source+' · imported, unverified'}</strong>
  <p>Training · {report.trainSessions} sessions / {report.trainN} windows. Test · {report.testSessions} later sessions / {report.testN} windows.</p>
  <p>Independent benchmark. The CSV controls above do not change this panel. Import a Python report to update it.</p>
  <div className="lab-tools">
   <label>Report JSON <input type="file" accept=".json" onChange={load}/></label>
   <button onClick={()=>{set(demo);fail('')}}>Reset demo</button>
   <select aria-label="Compare metric" value={metric} onChange={e=>choose(e.target.value)}>
    <option value="mae">MAE °C</option><option value="rmse">RMSE °C</option>
   </select>
  </div>
  {error&&<p role="alert">{error}</p>}
  <ResponsiveContainer width="100%" height={230}>
   <BarChart data={report.models} layout="vertical" margin={{right:24}}>
    <CartesianGrid horizontal={false} stroke="#d6e3dd"/>
    <XAxis type="number" unit="°C"/>
    <YAxis type="category" dataKey="name" width={130} tick={{fontSize:12}}/>
    <Tooltip formatter={v=>Number(v).toFixed(3)+' °C'}/>
    <Bar dataKey={metric} fill="#11745a" radius={[0,6,6,0]} isAnimationActive={false}/>
   </BarChart>
  </ResponsiveContainer>
  <table><thead><tr>{['Method','MAE °C','RMSE °C','R²','Batch ms'].map(k=><th key={k}>{k}</th>)}</tr></thead>
  <tbody>{report.models.map(m=><tr key={m.name}>
   <td>{m.name}{m.mae===best?' · lowest MAE':''}</td>
   <td>{m.mae.toFixed(3)}</td><td>{m.rmse.toFixed(3)}</td>
   <td>{m.r2===null?'N/A':m.r2.toFixed(3)}</td><td>{m.ms.toFixed(5)}</td>
  </tr>)}</tbody></table>
  <p>scikit-learn {report.sklearn} · Pooled test errors. Median of 11 predictions of the whole batch, excluding training. Times depend on hardware. Overlapping windows are correlated.</p>
 </section>
}
