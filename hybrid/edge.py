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
