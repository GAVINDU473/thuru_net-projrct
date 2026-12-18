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

def transfer(path,gid,owner,site,cursor):
    from .server import upload,Reading
    def send(rows):
        return upload([Reading(**r) for r in rows],target=site,site=site)
    return sync(send,path,gid,owner,site,cursor)

def worker(args,site):
    cursor=base/(site+'.json')
    while True:
        try:
            n=transfer(args.path,args.gid,args.owner,site,cursor)
            state['sync']='Caught up' if n<100 else 'Uploading backlog'
            time.sleep(1 if n==100 else 15)
        except Exception as e:
            state['sync']='Paused / '+type(e).__name__
            time.sleep(60)

def main():
    import uvicorn
    from .provision import provision
    parser=argparse.ArgumentParser()
    parser.add_argument('--upload',action='store_true')
    parser.add_argument('--path',type=Path)
    parser.add_argument('--owner')
    parser.add_argument('--gid',type=int)
    args=parser.parse_args()
    connect()
    base.mkdir(exist_ok=True)
    if args.upload:
        import json,uuid
        if not (args.path and args.owner and args.gid):parser.error('Specify --path --owner --gid')
        batch(args.path,args.gid,args.owner,0)
        binding=base/'assignment.json'
        identity=[str(args.path.resolve()),args.gid,args.owner,os.environ['TN_POOL_USER']]
        if binding.exists():
            saved=json.loads(binding.read_text())
            if saved['identity']!=identity:parser.error('Assignment changed. Stop and reconcile.')
            site=str(uuid.UUID(saved['site']))
            with db() as run:
                if not run('SELECT 1 FROM tn_sites WHERE site=?',(site,)).fetchone():parser.error('Missing site')
        else:
            if input('Upload ALL historical and future readings for this greenhouse? Type UPLOAD: ')!='UPLOAD':return
            site,_,_=provision()
            with binding.open('x') as f:json.dump(dict(identity=identity,site=site),f)
        print('Admin pilot site',site)
        threading.Thread(target=worker,args=(args,site),daemon=True).start()
    threading.Thread(target=monitor,daemon=True).start()
    uvicorn.run(app,host='127.0.0.1',port=8766,access_log=False)

if __name__=='__main__':main()
