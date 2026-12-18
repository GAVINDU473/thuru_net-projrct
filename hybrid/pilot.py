"""Single Windows operator, localhost only. No device writes."""
import os,sqlite3,time,threading,argparse
from contextlib import closing
from pathlib import Path
from .edge import sync,batch
from .store import db

def refresh(cache):
    with db() as run:
        rows=run("SELECT source_key,common_name,botanical_name,family,native_range FROM public.plants ORDER BY source_key").fetchall()
    if not rows:
        raise ValueError('Empty cloud catalogue')
    with closing(sqlite3.connect(cache)) as c,c:
        c.execute('CREATE TABLE IF NOT EXISTS catalogue(key TEXT PRIMARY KEY,name TEXT,botanical TEXT,family TEXT,native TEXT)')
        c.execute('DELETE FROM catalogue')
        c.executemany('INSERT INTO catalogue VALUES(?,?,?,?,?)',rows)
    return len(rows)

def search(cache,q):
    if not cache.exists(): return []
    with closing(sqlite3.connect(cache)) as c:
        return c.execute("""SELECT name,botanical,family,native FROM catalogue
          WHERE instr(lower(name||' '||botanical||' '||coalesce(family,'')||' '||coalesce(native,'')),lower(?))>0
          ORDER BY name LIMIT 30""",(q.strip(),)).fetchall()

def connect():
    import certifi,psycopg
    from psycopg.conninfo import make_conninfo
    password=os.environ.pop('TN_PILOT_PASSWORD')
    os.environ['TN_DSN']=make_conninfo(host=os.environ['TN_POOL_HOST'],port=5432,
        dbname='postgres',user=os.environ['TN_POOL_USER'],password=password,
        sslmode='verify-full',sslrootcert=os.getenv('TN_CA_FILE') or certifi.where())

from fastapi import FastAPI
from fastapi.responses import HTMLResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware
app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
app.add_middleware(TrustedHostMiddleware,allowed_hosts=['127.0.0.1','localhost','testserver'])
state={'cloud':'Starting','sync':'Disabled'}
base=Path.home()/'.thurunet-pilot'
cache=base/'plants.db'

@app.get('/')
def home():
    return HTMLResponse(Path(__file__).with_name('pilot.html').read_text(encoding='utf8'))

@app.get('/status')
def status():
    return state.copy()

@app.get('/plants')
def plants(q:str=''):
    return search(cache,q)

def monitor():
    last=None
    while True:
        try:
            if last is None or time.monotonic()-last>900:
                state['plants']=refresh(cache)
                last=time.monotonic()
            else:
                with db() as run:
                    run('SELECT 1').fetchone()
            state['cloud']='Online'
        except Exception as e:
            state['cloud']='Unavailable / cached data only ('+type(e).__name__+')'
            last=None
        time.sleep(30)
