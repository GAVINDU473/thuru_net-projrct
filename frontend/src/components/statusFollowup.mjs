// Only replay hard-coded read-only questions. Never replay prior user input.
const topics=new Map([['temperature','temperature'],['light','light level'],['fan','fan status'],['water','water level'],['status','status']])
export function followup(text,topic){
 const q=text.trim().toLowerCase().replace(/[?.!]+$/,'').trim()
 if(['is that high','is it too hot','what should i do','eka wadida','eka wadi da','mokada karanne','ඒක වැඩිද','ඒක වැඩි ද','මොකද කරන්න ඕනේ','මොකද කරන්න ඕන'].includes(q)){
   return topic==='temperature'?'compare current temperature with crop maximum':null
 }
 if(['again','check again','what about now','dan kohomada','ayeth balanna','දැන් කොහොමද','ආයෙත් බලන්න'].includes(q)){
   return topics.get(topic)||null
 }
 return text.trim()
}

export function compareReading(data,plan){
 if(data?.topic!=='temperature'||!data.available||!Number.isFinite(data.temperature_c))return data
 const max=plan?.climate?.temp_max_c
 let en='No verified crop limit. Check the crop profile.',si='බෝගයට අදාළ සීමාව නැහැ. බෝග විස්තර බලන්න.'
 if(plan?.profile_verified===true&&Number.isFinite(max)){
   const high=data.temperature_c>max
   en=high?'Above the reference maximum ('+max+' °C). Compare ventilation and shade in Digital Twin.':'At or below the reference maximum ('+max+' °C).'
   si=high?'බෝගයට අදාළ උපරිමය ('+max+' °C) ඉක්මවා ඇත. Digital Twin තුළ වාතාශ්‍රය සහ සෙවන සසඳන්න.':'බෝගයට අදාළ උපරිමය ('+max+' °C) ඉක්මවා නැහැ.'
 }
 return {...data,message_en:data.message_en+'. '+en,message_si:data.message_si+'. '+si}
}
