from unittest import TestCase
from unittest.mock import patch
from pathlib import Path
import tempfile, sqlite3,os
from fastapi.testclient import TestClient
from . import pilot
from .provision import provision
from .store import db

class PilotTests(TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        self.cache=self.root/'cache'
    def test_cache_after_outage(self):
        with patch.object(pilot,'db') as d:
            run=d.return_value.__enter__.return_value
            run.return_value.fetchall.return_value=[('1','Test','Tagetes','Family','Region')]
            self.assertEqual(pilot.refresh(self.cache),1)
            run.side_effect=TimeoutError()
            with self.assertRaises(TimeoutError):pilot.refresh(self.cache)
        with patch.object(pilot,'cache',self.cache):
            c=TestClient(pilot.app)
            self.assertEqual(c.get('/plants?q=TAGETES').json()[0][0],'Test')
            self.assertEqual(c.get('/status').json()['sync'],'Disabled')
            self.assertEqual(c.get('/').status_code,200)
    def test_pilot_replay(self):
        with patch.dict(os.environ,TN_DSN='',TN_DEMO_DB=str(self.root/'receiver')):
            site,_,_=provision()
            path=self.root/'source'
            c=sqlite3.connect(path)
            c.executescript("""CREATE TABLE greenhouses(id,owner_username);
            INSERT INTO greenhouses VALUES(1,'demo');
            CREATE TABLE telemetry_logs(id,greenhouse_id,timestamp,temperature,light_state,hw_mask,relay_y0);
            INSERT INTO telemetry_logs VALUES(1,1,'08:00',24,'bright',1,0);""")
            c.close()
            for i in range(2):
                pilot.transfer(path,1,'demo',site,self.root/str(i))
            with db() as run:
                self.assertEqual(run('select count(*) from tn_samples').fetchone()[0],1)
