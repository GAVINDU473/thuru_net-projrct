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
