// Only replay hard-coded read-only questions. Never replay prior user input.
const topics=new Map([['temperature','temperature'],['light','light level'],['fan','fan status'],['water','water level'],['status','status']])
export function followup(text,topic){
 const q=text.trim().toLowerCase().replace(/[?.!]+$/,'').trim()
 if(['again','check again','what about now','dan kohomada','ayeth balanna','දැන් කොහොමද','ආයෙත් බලන්න'].includes(q)){
   return topics.get(topic)||null
 }
 return text.trim()
}
