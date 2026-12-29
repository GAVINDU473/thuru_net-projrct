"""Software-only TCP failover through the firmware register handler."""
import contextlib
import json
from deploy.observe import capture
import os
from pathlib import Path
import shutil
import socketserver
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch
from pymodbus.client import ModbusTcpClient
from backend.network_controller import NetworkController


@unittest.skipUnless(shutil.which('g++') and os.name=='posix','native C++ test requires POSIX and g++')
class Loopback(unittest.TestCase):
    def test_real_tcp_paths(self):
        root=Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as folder, contextlib.ExitStack() as clean:
            exe=Path(folder)/'bridge'
            subprocess.run(['g++','-std=c++11','-Wall','-Werror',str(root/'firmware/ExpoNode/native/bridge.cpp'),'-o',str(exe)],check=True)
            subprocess.run([str(exe)],input=b'',check=True)
            bridge=clean.enter_context(subprocess.Popen([str(exe)],stdin=subprocess.PIPE,stdout=subprocess.PIPE))
            online={'primary':True,'backup':True}
            class Handler(socketserver.StreamRequestHandler):
                def handle(self):
                    while True:
                        data=self.rfile.read(12)
                        if len(data)!=12 or not online[self.server.role]:return
                        bridge.stdin.write(data)
                        bridge.stdin.flush()
                        n=bridge.stdout.read(1)[0]
                        self.wfile.write(bridge.stdout.read(n))
            ports={}
            for role in online:
                server=clean.enter_context(socketserver.TCPServer(('127.0.0.1',0),Handler))
                server.role=role
                ports[role]=server.server_address[1]
                threading.Thread(target=server.serve_forever,args=(0.03,),daemon=True).start()
                clean.callback(server.shutdown)
            def client(role,**options):
                options['port']=ports[role]
                return ModbusTcpClient('127.0.0.1',**options)
            ctrl=NetworkController(client,'primary',502,'backup',3153)
            with patch.dict(os.environ,TN_ENABLE_DSCP='true'):
                for a,b,path in [(1,1,'primary'),(0,1,'backup'),(0,0,None),(1,1,'primary')]:
                    online.update(primary=a,backup=b)
                    result=ctrl.submit('telemetry')
                    state=ctrl.snapshot()
                    self.assertEqual(state['active_endpoint'],path)
                    if path:
                        self.assertEqual(result[0].registers,[287,1,65535,3,3153])
                        self.assertEqual(state['events'][0]['dscp'],8)
                    else:self.assertIsNone(result)
                self.assertEqual(state['switches'],2)
                capture(ctrl,Path(folder),2,lambda _:None)
                recorded=json.loads((Path(folder)/'trace.json').read_text())
                self.assertEqual(len(recorded['events']),2)
                self.assertEqual(recorded['active_endpoint'],'A')
                self.assertIn('28.7,1',(Path(folder)/'field.csv').read_text())
