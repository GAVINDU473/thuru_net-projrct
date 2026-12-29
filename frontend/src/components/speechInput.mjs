export function micLocale(saved){
 return ['si-LK','en-US'].includes(saved)?saved:'auto'
}
export function speechChoices(result){
 return [...new Set(Array.from(result,r=>r.transcript.trim()).filter(Boolean))].slice(0,3)
}
