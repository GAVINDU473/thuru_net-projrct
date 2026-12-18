import sqlite3,os,json,time
from pathlib import Path
from contextlib import closing
from urllib.parse import urlsplit

def batch(path,gid,owner,after):
    with closing(sqlite3.connect(Path(path).resolve().as_uri()+'?mode=ro',uri=True)) as c:
        c.row_factory=sqlite3.Row
        if not c.execute('SELECT 1 FROM greenhouses WHERE id=? AND owner_username=?',(gid,owner)).fetchone():
            raise ValueError('Check assigned local greenhouse and owner')
        return [dict(r) for r in c.execute("""SELECT id AS sample_id,timestamp AS observed,
          temperature,light_state AS light,hw_mask AS mask,relay_y0 AS fan
          FROM telemetry_logs WHERE greenhouse_id=? AND id>? ORDER BY id LIMIT 100""",(gid,after))]

def sync(post,path,gid,owner,site,state):
    file=Path(state)
    marker={'site':site,'path':str(Path(path).resolve()),'gid':gid,'owner':owner}
    last=0
    if file.exists():
        saved=json.loads(file.read_text())
        if saved['binding']!=marker:
            raise ValueError('Different deployment needs its own cursor')
        last=saved['last']
    rows=batch(path,gid,owner,last)
    if not rows:
        return 0
    reply=post(rows)
    if reply!={'site':site,'ack':rows[-1]['sample_id']}:
        raise ValueError('Unexpected receipt')
    tmp=file.with_suffix('.pending')
    tmp.write_text(json.dumps({'binding':marker,'last':reply['ack']}))
    tmp.replace(file)
    return len(rows)

def main():
    import httpx
    env=os.environ
    url=env['TN_URL'].rstrip('/')
    u=urlsplit(url)
    if u.scheme!='https' and url!='http://127.0.0.1:8765':
        raise ValueError('Use HTTPS or the local demo server')
    site=env['TN_SITE']
    from uuid import UUID
    if str(UUID(site))!=site:
        raise ValueError('Invalid site')
    key=env['TN_WRITER']
    path,gid,owner=env['TN_LOCAL_DB'],int(env['TN_GID']),env['TN_OWNER']
    cursor=Path.home()/('.thurunet-'+site+'.json')
    def send(rows):
        res=httpx.post(url+'/samples',params={'target':site},json=rows,headers={'Authorization':'Bearer '+key},timeout=10)
        res.raise_for_status()
        return res.json()
    delay=2
    while True:
        try:
            count=sync(send,path,gid,owner,site,cursor)
            print('Uploaded',count,flush=True)
            delay=2
            time.sleep(1 if count==100 else 15)
        except (httpx.TransportError,sqlite3.OperationalError) as e:
            print(type(e).__name__,'retry in',delay,flush=True)
            time.sleep(delay)
            delay=min(120,delay*2)
        except httpx.HTTPStatusError as e:
            if e.response.status_code<500 and e.response.status_code!=429:
                raise
            time.sleep(60)

if __name__=='__main__':
    main()
