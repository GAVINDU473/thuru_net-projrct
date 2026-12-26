export function appendTurn(history,owner,seq,text,data){
 const {message_si,message_en,drafts,ok,topic}=data
 return [...history.filter(x=>x.owner===owner).slice(-11),
   {owner,seq,text,message_si,message_en,drafts,ok,topic,time:Date.now()}]
}
export function activeReview(reply,owner,seq){
 return Boolean(reply?.requires_confirmation&&reply.owner===owner&&reply.seq===seq)
}
