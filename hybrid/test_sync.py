import unittest,sqlite3,os,tempfile
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from .server import app
from .provision import provision
from .edge import sync

class SyncTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root=Path(tmp.name)
        env=patch.dict(os.environ,TN_DSN='',TN_DEMO_DB=str(root/'server.db'))
        env.start()
        self.addCleanup(env.stop)
        self.c=TestClient(app)
        self.site,self.w,self.r=provision()
        self.other,self.w2,self.r2=provision()
        self.args=(root/'local.db',7,'demo',self.site,root/'cursor')
        c=sqlite3.connect(self.args[0])
        c.executescript("""CREATE TABLE greenhouses(id,owner_username);
        INSERT INTO greenhouses VALUES(7,'demo');
        CREATE TABLE telemetry_logs(id,greenhouse_id,timestamp,temperature,light_state,hw_mask,relay_y0);
        INSERT INTO telemetry_logs VALUES(1,7,'2026-12-18 08:00',25,'bright',1,0),(2,9,'other',90,NULL,0,1);""")
        c.close()
    def get(self,key):
        return self.c.get('/history',headers={'Authorization':'Bearer '+key})
    def put(self,rows,key=None):
        return self.c.post('/samples',params={'target':self.site},json=rows,headers={'Authorization':'Bearer '+(key or self.w)})
    def post(self,rows):
        return self.put(rows).raise_for_status().json()
    def test_isolation(self):
        self.assertEqual(sync(self.post,*self.args),1)
        self.assertEqual(self.get(self.r2).json()['samples'],[])
        self.assertEqual(self.get(self.r).json()['samples'][0]['temperature'],25)
    def test_roles(self):
        self.assertEqual(self.get(self.w).status_code,403)
        for key in (self.r,self.w2):
            self.assertEqual(self.put([],key).status_code,403)
    def test_owner(self):
        with self.assertRaises(ValueError):
            sync(self.post,*self.args[:2],'wrong',*self.args[3:])
    def test_lost_reply(self):
        def lose(rows):
            self.post(rows)
            raise TimeoutError()
        with self.assertRaises(TimeoutError): sync(lose,*self.args)
        self.assertFalse(self.args[-1].exists())
        self.assertEqual(sync(self.post,*self.args),1)
        self.assertEqual(sync(self.post,*self.args),0)
        self.assertEqual(len(self.get(self.r).json()['samples']),1)
    def test_conflict_rollback(self):
        sync(self.post,*self.args)
        row=self.get(self.r).json()['samples'][0]
        self.assertEqual(self.put([dict(row,sample_id=3),dict(row,fan=1)]).status_code,409)
        self.assertEqual(len(self.get(self.r).json()['samples']),1)
    def test_wrong_receipt(self):
        with self.assertRaises(ValueError):sync(lambda rows:{},*self.args)
        self.assertFalse(self.args[-1].exists())
    def test_offline(self):
        def down(rows):raise ConnectionError()
        with self.assertRaises(ConnectionError):sync(down,*self.args)
        self.assertEqual(sync(self.post,*self.args),1)
