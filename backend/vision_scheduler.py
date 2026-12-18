"""Persistent 48-hour scan schedule for one explicitly assigned physical camera network."""
import asyncio, os, sqlite3, time
from datetime import datetime
from typing import Literal, Optional
import requests
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field
from backend.vision_routes import camera_targets, DB_PATH, log_task, run_vision_pipeline, owned_vision, physical_vision
scheduler_router=APIRouter(prefix='/api/v1/vision',tags=['Vision Scheduler'])
class ModeUpdateRequest(BaseModel):
    mode:Literal['EVERY_48_HOURS','REALTIME','OFF']='EVERY_48_HOURS'
    realtime_interval_sec:int=Field(default=20,ge=20,le=86400)
def state(gid):
    with sqlite3.connect(DB_PATH) as c:
        c.execute('CREATE TABLE IF NOT EXISTS vision_schedule(greenhouse_id INTEGER PRIMARY KEY,mode TEXT NOT NULL,interval_sec INTEGER NOT NULL,last_scan REAL NOT NULL DEFAULT 0)')
        c.execute("INSERT OR IGNORE INTO vision_schedule(greenhouse_id,mode,interval_sec) VALUES (?,'EVERY_48_HOURS',172800)",(gid,))
        row=c.execute('SELECT mode,interval_sec,last_scan FROM vision_schedule WHERE greenhouse_id=?',(gid,)).fetchone()
    return {'mode':row[0],'interval_sec':row[1],'last_scan':row[2],'next_scan':row[2]+row[1] if row[2] else time.time(),'assigned':physical_vision(gid)}
@scheduler_router.get('/mode')
def get_mode(greenhouse_id:int,authorization:Optional[str]=Header(default=None)):
    owned_vision(greenhouse_id,authorization); return state(greenhouse_id)
@scheduler_router.post('/mode')
def set_mode(req:ModeUpdateRequest,greenhouse_id:int,authorization:Optional[str]=Header(default=None)):
    owned_vision(greenhouse_id,authorization); state(greenhouse_id)
    if not physical_vision(greenhouse_id): raise HTTPException(409,'Camera network not assigned')
    with sqlite3.connect(DB_PATH) as c: c.execute('UPDATE vision_schedule SET mode=?,interval_sec=? WHERE greenhouse_id=?',(req.mode,172800 if req.mode=='EVERY_48_HOURS' else req.realtime_interval_sec,greenhouse_id))
    return state(greenhouse_id)
def _scan_due():
    raw=os.getenv('VISION_GREENHOUSE_ID','')
    if not raw.isdigit() or os.getenv('VISION_SCHEDULER_ENABLED','false').lower()!='true': return
    gid=int(raw); cfg=state(gid)
    if cfg['mode']=='OFF' or time.time()<cfg['next_scan']: return
    targets=camera_targets(gid)
    if not targets: return
    with sqlite3.connect(DB_PATH) as c:
        row=c.execute('SELECT crop FROM greenhouses WHERE id=?',(gid,)).fetchone()
        if not row: return
        c.execute('UPDATE vision_schedule SET last_scan=? WHERE greenhouse_id=?',(time.time(),gid))
    n=0
    for zone,url in targets.items():
        try:
            r=requests.get(url,timeout=5); r.raise_for_status()
            run_vision_pipeline(r.content,zone_id=zone,crop_hint=row[0],greenhouse_id=gid); n+=1
        except Exception: continue
    log_task(f'Automatic scan: {n}/{len(targets)} images processed','VISION','Completed' if n==len(targets) else 'Incomplete',gid)
async def vision_background_loop():
    while True:
        try: await asyncio.to_thread(_scan_due)
        except Exception as exc: print('Vision scheduler error:',type(exc).__name__)
        await asyncio.sleep(10)
