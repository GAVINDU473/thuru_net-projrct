"""Greenhouse-owned reporting and stock ledger. No hardware commands."""
from datetime import date, timedelta, datetime
from typing import Literal
from fastapi import Depends, HTTPException, Query
from pydantic import BaseModel, Field

class StockEntry(BaseModel):
    item: str = Field(min_length=1,max_length=100)
    unit: str = Field(min_length=1,max_length=20)
    quantity: float = Field(gt=0,le=1e9)
    direction: Literal['IN','OUT']
    note: str = Field(default='',max_length=300)
class TradeEntry(BaseModel):
    kind: Literal['HARVEST','SALE','EXPENSE']
    item: str = Field(min_length=1,max_length=100)
    quantity: float = Field(default=0,ge=0,le=1e9)
    unit: str = Field(default='kg',max_length=20)
    amount_lkr: float = Field(default=0,ge=0,le=1e12)
    note: str = Field(default='',max_length=300)

def install_reports(app, db, owned, auth, planfn, forecastfn, rulesfn):
    from .expo import install
    install(app, owned, auth)
    def ensure(c):
        c.execute('CREATE TABLE IF NOT EXISTS stock_ledger(id INTEGER PRIMARY KEY, greenhouse_id INTEGER NOT NULL, timestamp TEXT NOT NULL, item TEXT NOT NULL, unit TEXT NOT NULL, delta REAL NOT NULL, note TEXT)')
        c.execute('CREATE TABLE IF NOT EXISTS trade_ledger(id INTEGER PRIMARY KEY, greenhouse_id INTEGER NOT NULL, timestamp TEXT NOT NULL, kind TEXT NOT NULL, item TEXT NOT NULL, quantity REAL, unit TEXT, amount_lkr REAL, note TEXT)')
        c.commit()
    def out(rows): return [dict(r) for r in rows]
    def bounds(start,end):
        try: a,b=date.fromisoformat(start),date.fromisoformat(end)
        except ValueError: raise HTTPException(400,'Invalid date')
        if b<a or (b-a).days>3660: raise HTTPException(400,'Invalid date range')
        return a.isoformat(), (b+timedelta(days=1)).isoformat()
    @app.get('/api/v1/greenhouses/{gid}/reports')
    def reports(gid:int,start:str=Query(default='2000-01-01'),end:str=Query(default='2099-12-31'),user=Depends(auth)):
        gh=owned(gid,user['username'])
        if start=='2000-01-01' and end=='2099-12-31': start=(date.today()-timedelta(days=30)).isoformat();end=date.today().isoformat()
        a,b=bounds(start,end)
        with db() as c:
            ensure(c)
            tele=out(c.execute('SELECT * FROM telemetry_logs WHERE greenhouse_id=? AND timestamp>=? AND timestamp<? ORDER BY timestamp DESC LIMIT 10000',(gid,a,b)))
            daily=out(c.execute('SELECT substr(timestamp,1,10) AS day, count(*) AS samples, round(avg(temperature),2) AS avg_temp, min(temperature) AS min_temp,max(temperature) AS max_temp,round(avg(water_level),2) AS avg_moisture,round(avg(light_lux),2) AS avg_lux FROM telemetry_logs WHERE greenhouse_id=? AND timestamp>=? AND timestamp<? GROUP BY day ORDER BY day DESC',(gid,a,b)))
            tasks=out(c.execute('SELECT * FROM task_history WHERE greenhouse_id=? AND created_at>=? AND created_at<? ORDER BY id DESC LIMIT 10000',(gid,a,b)))
            stock=out(c.execute('SELECT item,unit,round(sum(delta),4) AS balance FROM stock_ledger WHERE greenhouse_id=? GROUP BY item,unit ORDER BY item,unit',(gid,)))
            movements=out(c.execute('SELECT * FROM stock_ledger WHERE greenhouse_id=? AND timestamp>=? AND timestamp<? ORDER BY id DESC LIMIT 10000',(gid,a,b)))
            trade=out(c.execute('SELECT * FROM trade_ledger WHERE greenhouse_id=? AND timestamp>=? AND timestamp<? ORDER BY id DESC LIMIT 10000',(gid,a,b)))
            totals={r['kind']:r['total'] for r in c.execute('SELECT kind,sum(amount_lkr) AS total FROM trade_ledger WHERE greenhouse_id=? AND timestamp>=? AND timestamp<? GROUP BY kind',(gid,a,b))}
            harvest=out(c.execute("SELECT item,unit,sum(quantity) AS quantity FROM trade_ledger WHERE greenhouse_id=? AND timestamp>=? AND timestamp<? AND kind='HARVEST' GROUP BY item,unit",(gid,a,b)))
            vision=[]
            if 'greenhouse_id' in {r[1] for r in c.execute('PRAGMA table_info(vision_logs)')}:
                vision=out(c.execute('SELECT zone_id,crop_name,is_healthy,severity_percent,disease_or_deficiency,treatment_sinhala,engine,created_at FROM vision_logs WHERE greenhouse_id=? AND created_at>=? AND created_at<? ORDER BY id DESC LIMIT 10000',(gid,a,b)))
        plan=planfn(gh['crop'],gh['growth_day'],gh['plant_count'],greenhouse_id=gid)
        forecast=forecastfn(gh,plan,rulesfn(gh,gh['growth_day']),{})
        return {'greenhouse':gh['name'],'start':start,'end':end,'plan':plan,'forecast':forecast,'telemetry':tele,'daily':daily,'tasks':tasks,'stock':stock,'movements':movements,'trade':trade,'harvest':harvest,'disease':vision,'sales_lkr':totals.get('SALE',0),'expenses_lkr':totals.get('EXPENSE',0),'net_lkr':totals.get('SALE',0)-totals.get('EXPENSE',0),'row_limit':10000}
    @app.post('/api/v1/greenhouses/{gid}/stock')
    def add_stock(gid:int,entry:StockEntry,user=Depends(auth)):
        owned(gid,user['username']); item=entry.item.strip().casefold(); unit=entry.unit.strip().casefold()
        if not item or not unit: raise HTTPException(400,'Item and unit required')
        with db() as c:
            ensure(c); c.execute('BEGIN IMMEDIATE')
            bal=c.execute('SELECT coalesce(sum(delta),0) FROM stock_ledger WHERE greenhouse_id=? AND item=? AND unit=?',(gid,item,unit)).fetchone()[0]
            delta=entry.quantity if entry.direction=='IN' else -entry.quantity
            if bal+delta < -1e-8: raise HTTPException(400,'Insufficient stock')
            c.execute('INSERT INTO stock_ledger(greenhouse_id,timestamp,item,unit,delta,note) VALUES (?,?,?,?,?,?)',(gid,datetime.now().isoformat(sep=' ',timespec='seconds'),item,unit,delta,entry.note))
        return {'ok':True}
    @app.post('/api/v1/greenhouses/{gid}/trade')
    def add_trade(gid:int,entry:TradeEntry,user=Depends(auth)):
        owned(gid,user['username'])
        if entry.kind=='HARVEST' and entry.quantity<=0: raise HTTPException(400,'Harvest quantity required')
        if entry.kind in ('SALE','EXPENSE') and entry.amount_lkr<=0: raise HTTPException(400,'Amount required')
        with db() as c:
            ensure(c); c.execute('INSERT INTO trade_ledger(greenhouse_id,timestamp,kind,item,quantity,unit,amount_lkr,note) VALUES (?,?,?,?,?,?,?,?)',(gid,datetime.now().isoformat(sep=' ',timespec='seconds'),entry.kind,entry.item.strip(),entry.quantity,entry.unit,entry.amount_lkr,entry.note))
        return {'ok':True}
