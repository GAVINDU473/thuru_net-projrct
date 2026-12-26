import React from 'react'

function Fan({x,on}){
  return <g transform={'translate('+x+' 149)'}>
    <rect x="-26" y="-26" width="52" height="52" rx="9" fill="#214941"/>
    <circle r="22" fill="#102f2c" stroke="#82ad9c"/>
    <g className={on?'tn-spin':''}>
      {[0,90,180,270].map(a=><path key={a} transform={'rotate('+a+')'} d="M0 0Q-14 -17 0 -19Q13 -20 3 0Z" fill={on?'#85ecd6':'#90a49c'}/>)}
    </g><circle r="4" fill="#fff"/>
  </g>
}
export default function TwinScene({fan,shade,light}){
 return <svg viewBox="0 0 600 320" width="100%" aria-hidden="true">
  <rect width="600" height="320" rx="18" fill="#dceee9"/>
  <g opacity={light/100}><circle cx="526" cy="59" r="47" fill="#fff7ce"/><circle cx="526" cy="59" r="29" fill="#ffc961"/></g>
  <path d="M0 183Q114 95 278 182T600 144V320H0Z" fill="#b2d6ba"/>
  <path d="M0 230Q265 160 600 226V320H0Z" fill="#87b292"/>
  <ellipse cx="300" cy="277" rx="267" ry="19" fill="#305c46" opacity=".3"/>
  <path d="M60 277V110L300 31L540 110V277Z" fill="#effeff" fillOpacity=".72" stroke="#36675c" strokeWidth="6"/>
  <path d="M60 110H540M300 31V277M180 70V277M420 70V277" fill="none" stroke="#527d71" strokeWidth="4"/>
  <rect x="60" y="95" width={480*shade/100} height="13" rx="3" fill="#145443"/>
  {[120,240,360,480].map(x=><Fan key={x} x={x} on={fan}/>)}
  {Array.from({length:12},(_,i)=><g key={i} transform={'translate('+(80+i*40)+' 251)'}>
    <path d="M0 0V-49" stroke="#296443" strokeWidth="3"/>
    {[-40,-26,-12].map(y=><path key={y} transform={'translate(0 '+y+')'} d="M0 0Q-20 0 -19 -16Q-3 -16 0 0Q5 -20 19 -18Q18 -2 0 0" fill={y===-40?'#6eac44':'#208356'}/>)}
  </g>)}
  <rect x="55" y="248" width="490" height="30" rx="5" fill="#986346"/>
  <path d="M55 254H545" stroke="#c89467" strokeWidth="5"/>
 </svg>
}
