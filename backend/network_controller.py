"""Single PLC application gateway. Optional DSCP marking with socket readback.
Only server-configured endpoints, one serialized worker, no write retry.
"""
import os
import socket
import heapq
import itertools
import json
import struct
import threading
import time
import zlib
import sqlite3
from contextlib import closing
from concurrent.futures import Future
from datetime import datetime, timezone

PRIORITY = {'heartbeat': 0, 'coil': 1, 'servo': 1, 'telemetry': 2}


DSCP = {'heartbeat': 32, 'coil': 24, 'servo': 24, 'telemetry': 8}


def mark_socket(client, op):
    if os.getenv('TN_ENABLE_DSCP', '').lower() != 'true':
        return None
    try:
        sock = client.socket
        if sock is None:
            # PyModbus 3.17 delegates synchronous calls to an asyncio transport.
            transport = client._async_client.ctx.transport
            sock = transport.get_extra_info("socket")
        if sock.family != socket.AF_INET:
            return None
        sock.setsockopt(socket.IPPROTO_IP, socket.IP_TOS, DSCP[op] << 2)
        return sock.getsockopt(socket.IPPROTO_IP, socket.IP_TOS) >> 2
    except (AttributeError, OSError):
        return None


def encode_frame(seq, operation):
    payload = json.dumps({'seq': seq, 'operation': operation, 'priority': PRIORITY[operation]}, separators=(',', ':')).encode()
    return b'TN24' + struct.pack('!HI', len(payload), zlib.crc32(payload)) + payload


def decode_frame(frame):
    if len(frame) < 10 or frame[:4] != b'TN24':
        raise ValueError('Invalid frame header')
    length, crc = struct.unpack('!HI', frame[4:10])
    payload = frame[10:]
    if len(payload) != length or zlib.crc32(payload) != crc:
        raise ValueError('Invalid frame integrity')
    msg = json.loads(payload)
    if msg['priority'] != PRIORITY[msg['operation']]:
        raise ValueError('Invalid priority')
    return msg


class NetworkController:
    def __init__(self, client_factory, primary, port, backup='', identity=0, db_path=None):
        self.client_factory, self.primary, self.port = client_factory, primary, port
        self.identity = identity if 0 < identity <= 65535 else 0
        self.backup = backup if backup and backup != primary and self.identity else ''
        self.db_path = db_path
        self.greenhouse_id = ""
        self.cv = threading.Condition()
        self.jobs = []
        self.seq = itertools.count(1)
        self.active = None
        self.last_success = None
        self.latency = None
        self.successes = self.failures = self.switches = 0
        self.events = []
        self.worker = None

    def submit(self, operation, address=None, value=None):
        if operation not in PRIORITY: raise ValueError('Unsupported operation')
        if operation == 'coil' and (address not in range(4) or type(value) is not bool): raise ValueError('Invalid coil')
        if operation == 'servo' and (address != 0 or not isinstance(value, int) or not 0 <= value <= 90): raise ValueError('Invalid servo')
        if operation == 'heartbeat' and (address != 3 or not isinstance(value, int) or not 1 <= value <= 65535): raise ValueError('Invalid heartbeat')
        f = Future()
        with self.cv:
            if len(self.jobs) >= 16: return None
            seq = next(self.seq)
            heapq.heappush(self.jobs, (PRIORITY[operation], seq, time.monotonic(), encode_frame(seq, operation), address, value, f))
            if self.worker is None:
                self.worker = threading.Thread(target=self._run, daemon=True, name='thurunet-plc')
                self.worker.start()
            self.cv.notify()
        # Worker expires queued jobs before dispatch. Never report timeout while a write is still in flight.
        return f.result()

    def _run(self):
        while True:
            with self.cv:
                while not self.jobs: self.cv.wait()
                _, seq, queued, frame, address, value, f = heapq.heappop(self.jobs)
            op = decode_frame(frame)['operation']
            start = time.monotonic()
            result, endpoint, outcome = None, None, 'expired before dispatch'
            self.marked = None
            if start - queued <= 5:
                try:
                    result, endpoint, outcome = self._execute(op, address, value, queued + 5)
                except Exception as exc:
                    outcome = 'gateway error: ' + type(exc).__name__
            elapsed = round((time.monotonic()-start)*1000, 1)
            self._record(seq, op, endpoint, outcome, elapsed, round((start-queued)*1000,1), result is not None)
            f.set_result(result)

    @staticmethod
    def _checked(response, attr=None, count=0):
        if response is None or response.isError(): raise IOError('Modbus exception')
        if attr and len(getattr(response, attr, [])) < count: raise IOError('Short response')
        return response

    def _execute(self, op, address, value, deadline):
        # Primary preferred on every transaction; secondary must be the same commissioned PLC.
        # Probe is read-only. Once a write is attempted, never replay on another path.
        for endpoint in filter(None, (self.primary, self.backup)):
            if time.monotonic() > deadline: return None, None, "expired before dispatch"
            client = None
            dispatched = False
            try:
                client = self.client_factory(endpoint, port=self.port, timeout=1.0, retries=0)
                if not client.connect(): raise IOError('connect failed')
                self.marked = mark_socket(client, op)
                count = 5 if self.identity else 4
                probe = self._checked(client.read_input_registers(address=0,count=count), 'registers', count)
                if self.identity and probe.registers[4] != self.identity: raise IOError('PLC identity mismatch')
                if op == 'telemetry':
                    coils = self._checked(client.read_coils(address=0,count=4),'bits',4)
                    holds = self._checked(client.read_holding_registers(address=0,count=3),'registers',3)
                    return (probe, coils, holds), endpoint, 'acknowledged'
                if time.monotonic() > deadline: return None, endpoint, "expired before write"
                dispatched = True
                response = client.write_coil(address=address,value=value) if op == 'coil' else client.write_register(address=address,value=value)
                self._checked(response)
                return True, endpoint, 'acknowledged'
            except Exception:
                if dispatched: return None, endpoint, 'write unconfirmed; not retried'
            finally:
                if client is not None:
                    try: client.close()
                    except Exception: pass
        return None, None, 'no verified endpoint'

    def _record(self, seq, op, endpoint, outcome, elapsed, wait, ok):
        now = datetime.now(timezone.utc).isoformat(timespec='seconds')
        with self.cv:
            if ok:
                if self.active and endpoint != self.active: self.switches += 1
                self.active, self.last_success, self.latency = endpoint, time.time(), elapsed
                self.successes += 1
            else: self.failures += 1
            row = {'dscp':getattr(self,'marked',None),'timestamp':now,'seq':seq,'operation':op,'priority':PRIORITY[op], 'endpoint':endpoint, 'outcome':outcome,'latency_ms':elapsed,'queue_ms':wait}
            self.events.insert(0,row)
            del self.events[100:]
        if self.db_path:
            try:
                with closing(sqlite3.connect(self.db_path, timeout=0.5)) as c, c:
                    c.execute('CREATE TABLE IF NOT EXISTS network_events (id INTEGER PRIMARY KEY, greenhouse_id TEXT NOT NULL, event_json TEXT NOT NULL)')
                    # Scoped by the one commissioned greenhouse configured at startup.
                    c.execute('INSERT INTO network_events(greenhouse_id,event_json) VALUES (?,?)',(self.greenhouse_id,json.dumps(row)))
                    c.execute('DELETE FROM network_events WHERE greenhouse_id=? AND id NOT IN (SELECT id FROM network_events WHERE greenhouse_id=? ORDER BY id DESC LIMIT 1000)',(self.greenhouse_id,self.greenhouse_id))
            except sqlite3.Error: pass

    def snapshot(self):
        with self.cv:
            age = None if self.last_success is None else round(time.time()-self.last_success,1)
            events = list(self.events[:30])
            state = {'primary':self.primary,'backup':self.backup or None,'active_endpoint':self.active if age is not None and age <= 30 and self.events and self.events[0]['outcome']=='acknowledged' else None,'last_success_age_sec':age,'latency_ms':self.latency,'successes':self.successes,'failures':self.failures,'switches':self.switches,'queued':len(self.jobs),'identity_check':bool(self.identity),'events':events}
        if self.db_path:
            try:
                with closing(sqlite3.connect(self.db_path,timeout=0.5)) as c:
                    state['events']=[json.loads(r[0]) for r in c.execute('SELECT event_json FROM network_events WHERE greenhouse_id=? ORDER BY id DESC LIMIT 30',(self.greenhouse_id,))]
            except sqlite3.Error: pass
        return state
