"""Field capture for one commissioned ESP32. Only Modbus reads are issued."""
import argparse
import csv
from datetime import datetime, timezone
import ipaddress
import json
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.network_controller import NetworkController
from pymodbus.client import ModbusTcpClient


def endpoint(raw):
    ip = ipaddress.IPv4Address(raw)
    if not any(ip in ipaddress.ip_network(net) for net in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16')):
        raise argparse.ArgumentTypeError('Use a private IPv4 address of the commissioned PLC')
    return str(ip)


def capture(ctrl, folder, count, pause=time.sleep):
    roles={ctrl.primary:'A',ctrl.backup:'B'}
    events=[]
    with (folder/'field.csv').open('x',encoding='utf8',newline='') as f:
        out=csv.writer(f)
        out.writerow(['utc','elapsed_s','path','ack','latency_ms','socket_dscp','temperature_c','digital_light'])
        start=time.monotonic()
        for i in range(count):
            result=ctrl.submit('telemetry')
            item=ctrl.snapshot()['events'][0]
            key=roles.get(item['endpoint'])
            temp=light=None
            if result:
                raw,b,_,mask,_=result[0].registers
                if mask&1 and raw!=64537:
                    temp=(raw-65536 if raw>32767 else raw)/10
                if mask&2 and b in (0,1):
                    light=b
            now=datetime.now(timezone.utc).isoformat(timespec='milliseconds')
            out.writerow([now,round(time.monotonic()-start,3),key,int(bool(result)),item['latency_ms'],item['dscp'],temp,light])
            f.flush()
            events.insert(0,dict(item,endpoint=key,timestamp=now))
            del events[30:]
            print(i+1,key or 'no verified endpoint',temp,light,flush=True)
            if i+1<count:pause(1)
    snapshot={'primary':'A','backup':'B','active_endpoint':events[0]['endpoint'],'identity_check':True,
              'source':'expo-observer-v1','events':events}
    (folder/'trace.json').write_text(json.dumps(snapshot),encoding='utf8')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ethernet',type=endpoint,required=True)
    parser.add_argument('--wifi',type=endpoint,required=True)
    parser.add_argument('--identity',type=int,required=True)
    parser.add_argument('--count',type=int,default=30)
    args=parser.parse_args()
    if args.ethernet==args.wifi or not 1<=args.identity<=65535 or not 1<=args.count<=600:
        parser.error('Use distinct paths, a nonzero 16-bit ID and 1–600 samples.')
    folder=Path.home()/('ThuruNet_field_'+datetime.now().strftime('%Y%m%d_%H%M%S'))
    folder.mkdir()
    print('Read-only field log',folder)
    capture(NetworkController(ModbusTcpClient,args.ethernet,502,args.wifi,args.identity),folder,args.count)
