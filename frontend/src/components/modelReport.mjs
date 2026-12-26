export function validateReport(r){
 const names=['Persistence','Linear regression','Random forest','Gradient boosting']
 if(r?.version!==1||!['User CSV','Synthetic demo'].includes(r.source)||
    typeof r.sklearn!=='string'||!Array.isArray(r.models)||r.models.length!==4||
    ![r.trainSessions,r.testSessions,r.trainN,r.testN].every(n=>Number.isSafeInteger(n)&&n>0)||
    r.trainSessions<3||r.trainN<r.trainSessions||r.testN<r.testSessions||
    r.models.some((m,i)=>m?.name!==names[i]||![m.mae,m.rmse,m.ms].every(v=>Number.isFinite(v)&&v>=0)||
     !(m.r2===null||(Number.isFinite(m.r2)&&m.r2<=1))))throw Error('Invalid model comparison report')
 return r
}
