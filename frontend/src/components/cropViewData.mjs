export function dayKey(d=new Date()){
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
export function cycleDate(start,day){
 const d=new Date(start+'T00:00:00Z')
 if(!Number.isFinite(d.getTime())||!Number.isInteger(day)||day<1)return null
 d.setUTCDate(d.getUTCDate()+day-1)
 return d.toISOString().slice(0,10)
}
export function phases(cycle,day){
 // Same inclusive boundaries as backend.main.get_crop_plan.
 const ends=[.16,.50,.83,1].map(x=>Math.floor(cycle*x))
 return ends.map((end,i)=>({start:i?ends[i-1]+1:1,end,i,
   state:day>end?'past':day>(ends[i-1]||0)?'now':'future'})).filter(x=>x.end>=x.start)
}
export function compare(value,low,high){
 if(![value,low,high].every(Number.isFinite)||low>high)return null
 return value<low?'low':value>high?'high':'inside'
}
export function slots(f){
 const hours=f?.dose_hours
 if(!Array.isArray(hours)||!hours.length||hours.length!==f.doses_per_day||
    hours.some((h,i)=>!Number.isInteger(h)||h<0||h>23||(i>0&&h<=hours[i-1]))||
    ![f.daily_water_liters,f.daily_alberts_grams].every(n=>Number.isFinite(n)&&n>=0))return []
 // Allocate tenths using cumulative rounding so the displayed doses add up.
 const part=(v,i)=>(Math.round(v*10*(i+1)/hours.length)-Math.round(v*10*i/hours.length))/10
 return hours.map((h,i)=>({time:String(h).padStart(2,'0')+':00',water:part(f.daily_water_liters,i),grams:part(f.daily_alberts_grams,i)}))
}
export function scope(user,gh,type){
 return JSON.stringify(['tn-crop-v1',user,gh.id,gh.crop,gh.planted_date,type])
}
export function csvText(rows){
 const cell=v=>{
  const s=String(v??'')
  return '"'+(/^[\s\u200B]*[=+@-]/u.test(s)?"'":'')+s.replaceAll('"','""')+'"'
 }
 return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')
}

export function planRows(gh,plan){
 if(!plan?.profile_verified||!gh.planted_date||!Number.isInteger(plan.cycle_days)||plan.cycle_days<4)return []
 return phases(plan.cycle_days,plan.growth_day).map(p=>{
  const r=plan.stage_reference?.[p.i]
  const valid=r?.end===p.end&&[r.water_l,r.feed_g,r.ec].every(x=>Number.isFinite(x)&&x>=0)
  return {...p,from:cycleDate(gh.planted_date,p.start),to:cycleDate(gh.planted_date,p.end),amounts:valid?r:null}
 })
}
export function cropFocus(name,category,t){
 const key=name.trim().toLowerCase()
 if(['marigold','merry gold','mary gold','marigolds','දාස්පෙතියා'].includes(key))return 'marigold'
 if(category==='Flower')return t('මල් පොහොට්ටු හා විවෘත මල්','buds and open blooms')
 if(category==='Leafy')return t('පත්‍ර ගණන හා පත්‍ර ප්‍රමාණය','leaf count and leaf size')
 if(key==='beans')return t('මල් සහ කරල්','flowers and pods')
 if(key==='saffron')return t('මල් හා කලංක','flowers and stigmas')
 if(key==='strawberry')return t('මල් සහ ඉදුණු ගෙඩි','blossoms and ripe berries')
 if(['Vegetable','Fruit','Spice'].includes(category))return t('මල් සහ හටගත් ගෙඩි','flowers and fruit set')
 return t('නව වර්ධනය','new growth')
}
