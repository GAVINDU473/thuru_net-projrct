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
