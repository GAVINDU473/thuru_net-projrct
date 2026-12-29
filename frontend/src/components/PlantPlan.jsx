import React from 'react'
import {planRows,cropFocus,cycleDate,dayKey} from './cropViewData.mjs'

export function stageNames(plan,t){
 return [t('පැළ අවධිය','Establishment'),t('වර්ධනය','Vegetative'),
 plan.category==='Leafy'?t('පත්‍ර වර්ධනය','Leaf expansion'):plan.category==='Flower'?t('මල් පිපීම','Bloom'):t('මල් හා ගෙඩි','Flowering / fruiting'),
 t('අස්වැන්න ඇගයීම','Harvest review')]
}

export default function PlantPlan({gh,plan,mode,t}){
 const rows=planRows(gh,plan)
 const focus=cropFocus(plan?.profile_verified?plan.crop:gh.crop,plan?.category,t)
 const flower=focus==='marigold'
 const watch=flower?t('පොහොට්ටු හා මල්','buds and blooms'):focus
 const names=stageNames(plan||{},t)
 const jobs=[t('පැළ ගණන හා දුර්වල පැළ සටහන් කරන්න.','Count established plants and mark weak ones.'),
 t('පැළ උස හා නව පත්‍ර පසුගිය සතිය සමඟ සසඳන්න.','Compare height and new leaves with last week.'),
 t('ගණන් කර ලියන්න','Count and record')+' · '+watch,
 t('අස්වැන්නට සූදානම්ද බලන්න. ලැබුණු ප්‍රමාණය සටහන් කරන්න.','Check maturity and record actual yield')+' ('+(plan?.profile_verified?plan.yield_unit:t('ඒකක','units'))+').']
 const active=rows.find(r=>r.state==='now')
 const today=dayKey()
 const late=rows.length&&!active
 const start=active?.i??0
 const climate=plan?.climate
 const summary=mode==='growth'?jobs[start]:mode==='crop'?
 t('සටහන් කරන්න','Monitor')+' · '+(active&&start<2?t('පැළ හා නව පත්‍ර','plant establishment and new leaves'):watch)+' · '+t('උදේ සහ දහවල් උෂ්ණත්වය හා ආලෝකය සසඳන්න.','Compare morning and midday temperature and light.'):
 t('ජලය දීමට පෙර තෙතමනයත් පසුව ජලය බැස යාමත් බලන්න.','Check moisture before irrigation and drainage afterwards.')
 return <article className="cv-plan">
  <div className="cv-row"><h3>{gh.crop} · {t('වගා සැලැස්ම','Growing plan')}</h3>
   <span className="cv-label">{gh.plant_count} {t('පැළ','plants')} · {gh.planted_date}</span></div>
  {rows.length>0&&<p>{plan.crop} · {t('ආදර්ශ දින ගණන','Estimated days')} {plan.cycle_days} · {t('අද','Today')} {plan.growth_day} · {active?names[start]:t('චක්‍රය අවසන්','Cycle ended')}</p>}
  <p className="cv-value">{late?t('නව සැලැස්මකට පෙර වගාවේ තත්ත්වය පරීක්ෂා කරන්න.','Estimated cycle complete. Review the crop before planning further doses.'):summary}</p>
  {mode==='crop'&&active&&<div className="cv-line"><span>{t('ජල මට්ටමේ යොමු පරාසය','Water level reference')}</span><b>{climate.water_min_pct}–{climate.water_max_pct}%</b><span>{t('අවධිය අවසන්','Stage ends')} · {active.to}</span></div>}
  {mode==='growth'&&rows.map(r=><div key={r.i} className="cv-line"><b>{names[r.i]} · {r.from} → {r.to}</b><span>{jobs[r.i]}</span></div>)}
  {mode==='fertigation'&&rows.length>0&&<>
   <b>{t('අවධිය අනුව දිනකට ඇස්තමේන්තු','Daily baseline by stage')}</b>
   {rows.map(({i,from,to,amounts:a,state})=><div className="cv-line" key={i}><b className={state==='now'?'cv-label':''}>{names[i]} · {from} → {to}</b>
    <span>{a?a.water_l+' L · '+a.feed_g+' g · EC '+a.ec+' mS/cm':'—'}</span></div>)}
   <small>{t('ජලය සඳහා පොදු අගයක් යොදා ඇත. අද සැලැස්ම සෙන්සර් හා රෝග දත්ත අනුව වෙනස් විය හැක.','Water uses a shared estimate per plant. Today’s figures may differ with sensor or disease adjustments.')}</small>
  </>}
  {!rows.length&&<>
   {flower&&<p>Marigold · {t('දවස පුරා හිරු එළිය ලැබෙනවාද බලන්න.','Check for full sun throughout the day.')} <a href="https://extension.umn.edu/garden-and-home/yard-and-garden/gardening-in-minnesota/marigolds" target="_blank" rel="noreferrer"><u>UMN Extension ↗</u></a></p>}
   <p>{t('නිරීක්ෂණ සඳහා පමණි. බෝගයට ගැළපෙන ප්‍රමාණ තහවුරු කර නැත.','Observation plan only. No matched numerical targets.')}</p>
   {(mode==='growth'?[jobs[0],jobs[1],t('සටහන් කරන්න','Record')+' · '+watch]:mode==='crop'?
    [t('ප්‍රභේදය හඳුනාගන්න','Confirm variety'),t('සෙවණ හා ආලෝකය බලන්න','Review light and shade'),t('උෂ්ණත්ව සටහන් සසඳන්න','Compare temperature logs')]:
    [t('ජලයේ pH සහ EC මනින්න','Measure source water pH and EC'),t('තෙතමනය සටහන් කරන්න','Record moisture'),t('පොහොර සැලැස්ම තහවුරු කරන්න','Review nutrient targets with a grower')]).map((job,i)=><div className="cv-line" key={i}><b>{cycleDate(today,[1,4,7][i])}</b>{job}</div>)}
  </>}
 </article>
}
