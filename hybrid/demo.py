"""Local, disposable demonstration. Never reads real greenhouse data."""
import os,tempfile,sqlite3
from pathlib import Path
import uvicorn
from fastapi.testclient import TestClient
from .server import app
from .edge import sync
from .provision import provision

def main():
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)
        os.environ.update(TN_DSN='',TN_DEMO_DB=str(root/'server.db'))
        site,w,r=provision()
        c=sqlite3.connect(root/'local.db')
        c.executescript("""CREATE TABLE greenhouses(id,owner_username);
        INSERT INTO greenhouses VALUES(1,'demo');
        CREATE TABLE telemetry_logs(id,greenhouse_id,timestamp,temperature,light_state,hw_mask,relay_y0);
        INSERT INTO telemetry_logs VALUES(1,1,'Demo 08:00',24,'bright',1,0),(2,1,'Demo 09:00',28,'bright',1,1);""")
        c.close()
        with TestClient(app) as client:
            def send(rows):
                return client.post('/samples',params={'target':site},json=rows,headers={'Authorization':'Bearer '+w}).raise_for_status().json()
            sync(send,root/'local.db',1,'demo',site,root/'cursor')
        print('Demo only. Open http://127.0.0.1:8765 and paste viewer secret:',r,flush=True)
        uvicorn.run(app,host='127.0.0.1',port=8765)

if __name__=='__main__':main()
