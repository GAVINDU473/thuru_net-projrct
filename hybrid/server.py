from fastapi import FastAPI,Depends,HTTPException
from fastapi.security import HTTPBearer
from pydantic import BaseModel,Field,ConfigDict,FiniteFloat
from .store import db
from .provision import digest

app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)

def access(role):
    def resolve(token=Depends(HTTPBearer())):
        with db() as run:
            row=run('SELECT site FROM tn_sites WHERE '+role+'=?',(digest(token.credentials),)).fetchone()
        if not row:
            raise HTTPException(403,'Invalid site credential')
        return row[0]
    return resolve

class Reading(BaseModel):
    model_config=ConfigDict(extra='forbid')
    sample_id:int=Field(gt=0,le=2**63-1)
    observed:str=Field(min_length=1,max_length=64)
    temperature:FiniteFloat|None
    light:str|None=Field(max_length=64)
    mask:int|None=Field(ge=0,le=2147483647)
    fan:int|None=Field(ge=0,le=1)

@app.post('/samples')
def upload(rows:list[Reading],target:str,site=Depends(access('writer'))):
    if target!=site: raise HTTPException(403,'Site mismatch')
    return save_samples(rows,site)

def save_samples(rows,site):
    if not 1<=len(rows)<=100:
        raise HTTPException(400,'Invalid batch length')
    with db() as run:
        for r in rows:
            args=(site,r.sample_id,r.observed,r.temperature,r.light,r.mask,r.fan)
            run('INSERT INTO tn_samples VALUES(?,?,?,?,?,?,?) ON CONFLICT(site,sample_id) DO NOTHING',args)
            if run('SELECT observed,temperature,light,mask,fan FROM tn_samples WHERE site=? AND sample_id=?',args[:2]).fetchone()!=args[2:]:
                raise HTTPException(409,'Sample ID reused with different data')
    return {'site':site,'ack':rows[-1].sample_id}

@app.get('/history')
def history(site=Depends(access('reader'))):
    with db() as run:
        data=run('SELECT sample_id,observed,temperature,light,mask,fan FROM tn_samples WHERE site=? ORDER BY sample_id DESC LIMIT 50',(site,)).fetchall()
    return {'site':site,'samples':[dict(zip(Reading.model_fields,row)) for row in data]}

from pathlib import Path
from fastapi.responses import HTMLResponse

@app.get('/',response_class=HTMLResponse)
def dashboard():
    return Path(__file__).with_name('dashboard.html').read_text(encoding='utf8')
