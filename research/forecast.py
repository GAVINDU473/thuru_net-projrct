"""Offline, advisory evaluation. No device or network access."""
import argparse, csv, math, random, statistics as st
from pathlib import Path
from datetime import datetime,timedelta,timezone

def demo():
    rng=random.Random(84)
    for run in range(12):
        for i in range(120):
            value=28+3*math.sin(i/14+run)+rng.gauss(0,.22)
            if run%2 and 55<=i<70:
                value+=3
            yield f'sim{run+1}',(datetime(2026,1,1,tzinfo=timezone.utc)+timedelta(days=run,minutes=i)).isoformat(),round(value,2)

def score(values,limit):
    if len(values)<11 or not all(map(math.isfinite,values)):
        raise ValueError('Need 11+ finite temperatures per session')
    for i in range(5,len(values)-5):
        now=values[i]
        actual=values[i+5]
        slope=sum((j-2.5)*v for j,v in enumerate(values[i-5:i+1]))/17.5
        yield i,actual,now,now+5*slope,actual>=limit

def evaluate(rows,limit,out,label):
    groups={}
    for key,stamp,temp in rows:
        dt=datetime.fromisoformat(stamp.replace('Z','+00:00'))
        a=groups.setdefault(key,[])
        if not key.strip() or dt.tzinfo is None or (a and dt-a[-1][0]!=timedelta(minutes=1)):
            raise ValueError('Use named sessions, timezone offsets and exact one-minute intervals. Split at gaps.')
        a.append((dt,float(temp)))
    if not groups or not math.isfinite(limit): raise ValueError('Missing data or invalid limit')
    scores=[]; details=[]; metrics=[]
    for key,a in groups.items():
        s=list(score([v for _,v in a],limit))
        details.extend((key,a[i][0].isoformat(),y,b,t) for i,y,b,t,_ in s)
        pair=[]
        for col,name in [(2,'Persistence'),(3,'Linear trend')]:
            errors=[r[col]-r[1] for r in s]
            mae=st.mean(map(abs,errors))
            pair.append(mae)
            cm=[sum((r[col]>=limit)==p and r[4]==y for r in s) for p,y in [(1,1),(1,0),(0,1),(0,0)]]
            metrics.append([key,name,len(s),mae,math.sqrt(st.mean(x*x for x in errors)),*cm])
        scores.append(pair)
    out.mkdir(parents=True,exist_ok=False)
    for file,head,data in [('predictions','session,origin,actual_5m,persistence,trend',details),('metrics','session,method,n,MAE_C,RMSE_C,TP,FP,FN,TN',metrics)]:
        with (out/(file+'.csv')).open('w',newline='',encoding='utf8') as f:
            w=csv.writer(f); w.writerow(head.split(',')); w.writerows(data)
    d=[t-b for b,t in scores]
    rng=random.Random(84)
    ci=''
    if len(d)>=5:
        bs=sorted(st.mean(rng.choices(d,k=len(d))) for _ in range(5000))
        ci=f'Exploratory paired session bootstrap 95% interval [{bs[125]:.3f}, {bs[4874]:.3f}] C. Assumes independent sessions.'
    result=f"""{label} | 5-minute horizon | limit {limit:g} C
{len(scores)} sessions, {len(details)} overlapping forecasts per method
Mean session MAE (C), lower is better
Persistence {st.mean(x[0] for x in scores):.3f}
Linear trend {st.mean(x[1] for x in scores):.3f}
Trend minus persistence {st.mean(d):+.3f} C
{ci}
No device actions. Forecasts do not measure cooling effectiveness."""
    (out/'summary.txt').write_text(result,encoding='utf8')
    print(result)

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--csv',type=Path)
    p.add_argument('--limit',type=float)
    p.add_argument('--out',type=Path,required=True)
    a=p.parse_args()
    if a.csv:
        if a.limit is None: p.error('Specify protocol limit in C')
        with a.csv.open(encoding='utf-8-sig',newline='') as f:
            r=csv.DictReader(f)
            evaluate(((x['session'],x['timestamp'],x['temp_c']) for x in r),a.limit,a.out,'USER CSV - provenance unverified')
    else:
        evaluate(demo(),30,a.out,'SYNTHETIC ONLY')
