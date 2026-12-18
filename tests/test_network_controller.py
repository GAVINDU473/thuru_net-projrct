import os
import sqlite3
from contextlib import closing
import tempfile
import threading
import time
import unittest
from backend.network_controller import NetworkController, encode_frame, decode_frame


class Response:
    def __init__(self, registers=None, bits=None, error=False):
        self.registers, self.bits, self.error = registers or [], bits or [], error
    def isError(self): return self.error


class SimulatedPLC:
    def __init__(self):
        self.online = {'primary': True, 'backup': True}
        self.ids = {'primary': 123, 'backup': 123}
        self.calls = []
        self.write_error = False
        self.read_error = False
        self.block = None
    def client(self, endpoint, **kwargs):
        plc = self
        class Client:
            def connect(self): return plc.online[endpoint]
            def close(self): pass
            def read_input_registers(self, address, count):
                plc.calls.append((endpoint, 'probe'))
                if plc.block:
                    started, release = plc.block
                    started.set(); release.wait(3)
                return Response(registers=[250,1,65535,3,plc.ids[endpoint]][:count],error=plc.read_error)
            def read_coils(self, address, count):
                plc.calls.append((endpoint, 'telemetry'))
                return Response(bits=[False]*count)
            def read_holding_registers(self, address, count): return Response(registers=[0]*count)
            def write_coil(self, address, value):
                plc.calls.append((endpoint, 'coil',address,value)); return Response(error=plc.write_error)
            def write_register(self, address, value):
                plc.calls.append((endpoint, 'heartbeat' if address==3 else 'servo')); return Response(error=plc.write_error)
        return Client()


class NetworkTests(unittest.TestCase):
    def setUp(self):
        self.plc=SimulatedPLC()
        self.net=NetworkController(self.plc.client,'primary',502,'backup',123)
    def test_frame_crc(self):
        f=encode_frame(7,'coil'); self.assertEqual(decode_frame(f)['priority'],1)
        with self.assertRaises(ValueError): decode_frame(f[:-1]+b'x')
    def test_primary_telemetry(self):
        self.assertEqual(self.net.submit('telemetry')[0].registers[0],250)
        self.assertEqual(self.net.snapshot()['active_endpoint'],'primary')
    def test_failover_and_failback(self):
        self.net.submit('telemetry'); self.plc.online['primary']=False
        self.assertTrue(self.net.submit('coil',0,False))
        self.assertEqual(self.net.snapshot()['active_endpoint'],'backup')
        self.plc.online['primary']=True; self.net.submit('telemetry')
        self.assertEqual(self.net.snapshot()['switches'],2)
    def test_identity_mismatch_blocks_write(self):
        self.plc.online['primary']=False; self.plc.ids['backup']=456
        self.assertIsNone(self.net.submit('coil',0,True))
        self.assertFalse(any(x[1]=='coil' for x in self.plc.calls))
    def test_no_replay_after_uncertain_write(self):
        self.plc.write_error=True
        self.assertIsNone(self.net.submit('coil',0,True))
        self.assertEqual([x for x in self.plc.calls if x[1]=='coil'],[('primary','coil',0,True)])
    def test_all_offline(self):
        self.plc.online={'primary':False,'backup':False}
        self.assertIsNone(self.net.submit('telemetry')); self.assertIsNone(self.net.snapshot()['active_endpoint'])
    def test_modbus_exception_not_online(self):
        self.plc.read_error=True; self.assertIsNone(self.net.submit('telemetry'))
    def test_no_backup_without_identity(self):
        n=NetworkController(self.plc.client,'primary',502,'backup',0)
        self.assertIsNone(n.snapshot()['backup'])
    def test_validation(self):
        with self.assertRaises(ValueError): self.net.submit('coil',9,True)
    def test_priority_order(self):
        started, release=threading.Event(),threading.Event(); self.plc.block=(started,release)
        threads=[threading.Thread(target=self.net.submit,args=args) for args in [('telemetry',),('telemetry',),('coil',0,False),('heartbeat',3,1)]]
        threads[0].start(); self.assertTrue(started.wait(1))
        for i,t in enumerate(threads[1:],1):
            t.start(); end=time.monotonic()+1
            while self.net.snapshot()['queued']<i and time.monotonic()<end: time.sleep(.005)
            self.assertEqual(self.net.snapshot()['queued'],i)
        release.set()
        for t in threads: t.join(4); self.assertFalse(t.is_alive())
        self.assertEqual([x[1] for x in self.plc.calls if x[1]!='probe'],['telemetry','heartbeat','coil','telemetry'])
    def test_persistent_events(self):
        with tempfile.TemporaryDirectory() as d:
            path=os.path.join(d,'test.db'); n=NetworkController(self.plc.client,'primary',502,db_path=path); n.greenhouse_id='42'
            n.submit('telemetry')
            with closing(sqlite3.connect(path)) as c: self.assertEqual(c.execute('SELECT greenhouse_id FROM network_events').fetchone()[0],'42')
            self.assertEqual(n.snapshot()['events'][0]['outcome'],'acknowledged')

if __name__=='__main__': unittest.main()
