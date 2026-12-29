// Keep Sinhala vowel marks and decimal points. Whitespace delimits words.
function normalize(text){
  return text.normalize('NFC').toLowerCase().replace(/[\u200b-\u200d]/gu,'')
    .replace(/(?<!\d)\.|\.(?!\d)/gu,' ').replace(/[^\p{L}\p{M}\p{N}.%+°-]+/gu,' ').trim()
}
function distance(a,b){
  const row=Array.from({length:b.length+1},(_,i)=>i)
  a.forEach((x,i)=>{
    let prev=row[0]
    row[0]=i+1
    b.forEach((y,j)=>{
      const old=row[j+1]
      row[j+1]=Math.min(old+1,row[j]+1,prev+Number(x!==y))
      prev=old
    })
  })
  return row[b.length]
}
export function score(reference,heard){
  const a=normalize(reference),b=normalize(heard)
  if(!a||a.length>500||b.length>500)throw Error('Enter a spoken reference of 1–500 characters.')
  const words=a.split(' '),chars=Array.from(a)
  return {words:words.length,edits:distance(words,b?b.split(' '):[]),
    chars:chars.length,charEdits:distance(chars,Array.from(b)),exact:Number(a===b)}
}
export function totals(rows){
  const groups=new Map()
  for(const r of rows){
    const key=r.language+' · '+r.engine
    const g=groups.get(key)||{key,n:0,failed:0,words:0,edits:0,chars:0,charEdits:0,exact:0}
    g.n++
    if(r.failure)g.failed++
    for(const k of ['words','edits','chars','charEdits','exact'])g[k]+=r[k]
    groups.set(key,g)
  }
  return [...groups.values()].map(g=>({...g,wer:g.edits/g.words,cer:g.charEdits/g.chars}))
}
export function exportRows(rows){
  const keys=['utc','language','engine','reference','heard','failure','words','edits','chars','charEdits','exact']
  function cell(v){
    const s=String(v??'')
    return '"'+(/^[\s\u200b-\u200f]*[=+@-]/u.test(s)?"'":'')+s.replaceAll('"','""')+'"'
  }
  return [keys.join(','),...rows.map(row=>keys.map(k=>cell(row[k])).join(','))].join('\r\n')
}

export function inspect(rows){
  const series=rows.slice(-30).map(r=>r.temperature)
  const good=series.filter(Number.isFinite)
  const out={missing:series.length-good.length,n:series.length,flag:'Need 9 consecutive temperature samples'}
  const w=series.slice(-9)
  if(w.length<9||!w.every(Number.isFinite))return out
  const last=w.pop()
  const median=a=>{const s=[...a].sort((x,y)=>x-y);return (s[3]+s[4])/2}
  const center=median(w),mad=median(w.map(x=>Math.abs(x-center)))
  const jump=Math.abs(last-center)>Math.max(2,3*1.4826*mad)
  const flat=w.every(x=>x===last)
  return {...out,flag:jump?'Unusual change · cross-check probe':flat?'Unchanged · verify sensor resolution':'No jump detected',center,last}
}

// Events are chronological. Each estimate uses only the previous 8 outcomes.
export function nextFailure(events){
  if(events.length<8)return null
  const fail=events.map(e=>Number(!e.ok))
  const estimate=i=>(1+fail.slice(i-8,i).reduce((a,b)=>a+b,0))/10
  const errors=fail.slice(8).map((y,i)=>(estimate(i+8)-y)**2)
  return {risk:estimate(fail.length),n:errors.length,
    brier:errors.length?errors.reduce((a,b)=>a+b,0)/errors.length:null}
}
