export function scenarioCsv(rows,p,h,floor,rate){
 const header='source,minutes,start_C,outside_C,incident_klx,limit_C,min_klx,total_W,LKR_per_kWh,fan,shade_pct,end_C,inside_klx,minutes_at_or_above,kWh,LKR,targets_met'
 return [header,...rows.map(r=>['simulation',h,p.start,p.outside,p.light,p.limit,floor,p.power,rate,r.fan,r.shade,r.temp,r.light,r.hot,r.kwh,r.price,r.eligible].join(','))].join('\r\n')
}
