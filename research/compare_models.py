"""Run offline. Writes aggregate statistics only."""
import argparse
import json
from pathlib import Path
from statistics import median
from time import perf_counter_ns

import numpy as np
import sklearn
from sklearn.ensemble import RandomForestRegressor, GradientBoostingRegressor
from sklearn.linear_model import LinearRegression
from windows5 import split

DEMO = Path(__file__).resolve().parents[1]/'frontend/src/components/synthetic.csv'


def benchmark(path, source):
    train,test,ntrain,ntest = split(path)
    x,y = map(np.asarray,zip(*train))
    z,target = map(np.asarray,zip(*test))
    models = {
        'Persistence': None,
        'Linear regression': LinearRegression(),
        'Random forest': RandomForestRegressor(n_estimators=80,min_samples_leaf=3,random_state=84,n_jobs=1),
        'Gradient boosting': GradientBoostingRegressor(n_estimators=80,max_depth=2,random_state=84)
    }
    rows = []
    for name,model in models.items():
        if model is not None:
            model.fit(x,y)
        predict = model.predict if model is not None else lambda a:a[:,-1].copy()
        pred = predict(z)
        timings = []
        for _ in range(11):
            start = perf_counter_ns()
            predict(z)
            timings.append((perf_counter_ns()-start)/1e6)
        err = target-pred
        total = float(np.sum((target-target.mean())**2))
        rows.append(dict(name=name,mae=float(np.mean(abs(err))),
                         rmse=float(np.sqrt(np.mean(err**2))),
                         r2=None if np.ptp(target)==0 else 1-float(err@err)/total,
                         ms=median(timings)))
    return dict(version=1,source=source,sklearn=sklearn.__version__,trainSessions=ntrain,
                testSessions=ntest,trainN=len(x),testN=len(z),models=rows)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--csv',type=Path)
    parser.add_argument('--out',required=True,type=Path)
    args=parser.parse_args()
    result=benchmark(args.csv or DEMO,'User CSV' if args.csv else 'Synthetic demo')
    data=json.dumps(result,allow_nan=False,indent=2)
    with args.out.open('x',encoding='utf8') as f:
        f.write(data+'\n')
    print(data)
