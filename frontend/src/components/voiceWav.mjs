export function pcm(samples){
  const n=samples.length
  if(n<3200||n>256000) throw Error('Duration')
  const view=new DataView(new ArrayBuffer(44+n*2))
  const label=(at,text)=>[...text].forEach((c,i)=>view.setUint8(at+i,c.charCodeAt(0)))
  label(0,'RIFF')
  label(8,'WAVEfmt ')
  label(36,'data')
  for(const [i,x] of [[4,36+n*2],[16,16],[24,16000],[28,32000],[40,n*2]]) view.setUint32(i,x,true)
  for(const [i,x] of [[20,1],[22,1],[32,2],[34,16]]) view.setUint16(i,x,true)
  samples.forEach((x,i)=>view.setInt16(44+2*i,Math.max(-32768,Math.min(32767,Math.round(x*32768))),true))
  return view.buffer
}

export async function decodeClip(blob){
  const context=new OfflineAudioContext(1,1,16000)
  const audio=await context.decodeAudioData(await blob.arrayBuffer())
  const mono=new Float32Array(audio.length)
  for(let i=0;i<audio.numberOfChannels;i++){
    audio.getChannelData(i).forEach((x,j)=>{mono[j]+=x/audio.numberOfChannels})
  }
  return pcm(mono)
}
