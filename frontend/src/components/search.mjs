const norm = s => String(s??'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
export function catalog(profiles, plants, extras){
 const keys=new Set(), out=[]
 function add(row){
  keys.add(norm(row.name))
  out.push({...row, index:norm(Object.values(row).join(' '))})
 }
 profiles.forEach(add)
 const seen=new Set()
 plants.forEach((p,i)=>{
  const common=p.common.replace(/^Merigold$/i,'Marigold')
  const id=norm(common+' '+p.botanical+' '+p.native)
  if(seen.has(id))return
  seen.add(id)
  const repeated=plants.some(other=>other!==p&&norm(other.common)===norm(p.common))
  let name=common
  if(repeated||keys.has(norm(name))||['tomato','bean','beens','chilli','cucumber'].includes(norm(name)))name=common+' - '+p.botanical
  if(name.length>80||keys.has(norm(name)))name=common.slice(0,63)+' [PDF '+(i+1)+']'
  add({...p,name})
 })
 extras.forEach(name=>{if(!keys.has(norm(name)))add({name})})
 return out
}
export function search(all,value){
 const q=norm(value)
 const rank=r=>norm(r.name)===q?0:norm(r.name).startsWith(q)?1:norm(r.botanical).startsWith(q)?2:norm(r.name).includes(q)?3:4
 return all.filter(r=>q.split(/\s+/).every(s=>r.index.includes(s))).sort((a,b)=>rank(a)-rank(b))
}

export async function worldwide(q,signal,request=fetch){
 if(q.trim().length<3)return []
 const params=new URLSearchParams({q:q.trim(),datasetKey:'d7dddbf4-2cf0-4f39-9b2a-bb099caae36c',higherTaxonKey:'6',rank:'SPECIES',limit:'60'})
 const res=await request('https://api.gbif.org/v1/species/search?'+params,{signal,credentials:'omit'})
 if(!res.ok)throw Error('GBIF '+res.status)
 const {results}=await res.json()
 const rows=new Map()
 for(const x of results){
   const name=x.canonicalName?.trim()
   if(!name||name.length>80||x.kingdom!=='Plantae'||x.rank!=='SPECIES'||!Number.isInteger(x.key))continue
   if(!rows.has(norm(name)))rows.set(norm(name),{name,gbif:x.key,family:x.family,status:x.taxonomicStatus,accepted:x.accepted,common:x.vernacularName})
 }
 return [...rows.values()].sort((a,b)=>Number(norm(b.name).startsWith(norm(q)))-Number(norm(a.name).startsWith(norm(q))))
}
