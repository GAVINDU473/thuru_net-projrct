import {scenarioCsv} from './scenarioCsv.mjs'
import React,{useState} from 'react'
import {compare} from './decisions.mjs'
import './decision.css'

function Result({title,r,h}){
 return <article>
  <small>{title}</small>
  <b>Fans {r.fan?'ON':'OFF'} · {r.shade}% shade</b>
  <p>{r.temp.toFixed(2)} °C · {r.light.toFixed(1)} klx · {r.hot} min ≥ limit</p>
  <meter aria-label="Minutes at or above limit" min="0" max={h} value={r.hot}/>
  <p>{r.kwh.toFixed(4)} kWh {r.price!==null&&' · LKR '+r.price.toFixed(2)}</p>
 </article>
}

export default function DecisionPanel({p,h,set,t}){
 const [floor,changeFloor]=useState(20)
 const [input,changeInput]=useState('')
 const rate=input.trim()===''?null:Number(input)
 const valid=rate===null||(Number.isFinite(rate)&&rate>=0&&rate<=1000000)
 const {best,current,rows}=compare(p,h,floor,valid?rate:null)
 const same=best&&best.shade===p.shade&&best.fan===p.fan
 return <section className="tw-advice">
  <h3>{t('සැකසුම් සසඳන්න','Compare scenarios')} · +{h} min</h3>
  <p>{t('අනුකරණය සඳහා පමණි','Simulation only')} · {rows.length} options · {rows.filter(r=>r.eligible).length} meet targets</p>
  <div className="tw-pair">
   <label>{t('අවම ආලෝකය','Minimum light')} · {floor} klx
    <input type="range" min="0" max="100" value={floor} onChange={e=>changeFloor(e.target.valueAsNumber)}/>
   </label>
   <label>{t('විදුලි ගාස්තුව','Energy rate')} · LKR/kWh
    <input type="text" inputMode="decimal" placeholder="Optional" value={input} onChange={e=>changeInput(e.target.value)}/>
   </label>
  </div>
  {!valid&&<p role="alert">Enter a non-negative rate up to 1,000,000. Cost hidden.</p>}
  <div className="tw-pair">
   <Result h={h} title={t('දැනට තෝරාගෙන ඇති','Current settings')} r={current}/>
   {best?<Result h={h} title={t('යෝජිත සැකසුම්','Suggested settings')} r={best}/>:
    <p role="status" className="tw-hot">{p.power===0?'Set total fan power above zero to compare energy.':t('සීමා දෙකම සපුරන සැකසුමක් නැත','No tested option meets both targets.')}</p>}
  </div>
  <p>Target at minute {h} · below {p.limit} °C and at least {floor} klx. Lowest fan energy wins. Ties favour fewer minutes at or above the limit, then less shade.</p>
  {best&&<div className="tw-row">
   <strong>Energy change · {best.kwh>current.kwh?'+':''}{(best.kwh-current.kwh).toFixed(4)} kWh</strong>
   <button disabled={same} onClick={()=>set({...p,fan:best.fan,shade:best.shade})}>{same?t('දැනටමත් තෝරා ඇත','Already selected'):t('අනුකරණයේ යොදන්න','Preview in simulation')}</button>
  </div>}
  <small>Illustrative light floor. Power affects cost and energy only. Check the full temperature curve before interpreting the endpoint.</small>
  <div className="tw-row"><a download="ThuruNet-simulation.csv" href={"data:text/csv;charset=utf-8,"+encodeURIComponent(scenarioCsv(rows,p,h,floor,valid?rate:null))}>↓ Export simulation CSV</a></div>
  <details><summary>{t('සියලු ප්‍රතිඵල','All scenarios')} · simulated</summary>
   <div style={{overflowX:'auto'}}><table>
    <thead><tr>{['Fans','Shade','°C','klx','Min ≥ limit','kWh','LKR','Targets'].map(k=><th key={k}>{k}</th>)}</tr></thead>
    <tbody>{rows.map(r=><tr key={String(r.fan)+r.shade} className={best===r?'tw-ok':''}>
     <td>{r.fan?'ON':'OFF'}</td><td>{r.shade}%</td><td>{r.temp.toFixed(3)}</td><td>{r.light.toFixed(2)}</td>
     <td>{r.hot}</td><td>{r.kwh.toFixed(4)}</td><td>{r.price===null?'—':r.price.toFixed(2)}</td><td>{r.eligible?'Met':'Missed'}</td>
    </tr>)}</tbody>
   </table></div>
  </details>
 </section>
}
