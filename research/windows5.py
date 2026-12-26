"""Chronological split before model fitting. ISO-offset, one-minute samples."""
import csv
from datetime import datetime, timedelta
from math import isfinite


def split(path):
    groups = {}
    with path.open(encoding='utf-8-sig', newline='') as f:
        for row in csv.DictReader(f):
            key = row['session'].strip()
            stamp = datetime.fromisoformat(row['timestamp'].replace('Z', '+00:00'))
            value = float(row['temp_c'])
            samples = groups.setdefault(key, [])
            if not key or not stamp.tzinfo or not isfinite(value) or abs(value)>1000:
                raise ValueError('Invalid ID, temperature or timezone')
            if samples and stamp-samples[-1][0] != timedelta(minutes=1):
                raise ValueError('Split sessions at gaps or duplicates')
            samples.append((stamp, value))
    sessions = sorted(groups.values(), key=lambda s:s[0][0])
    if len(sessions)<4 or any(len(s)<11 for s in sessions):
        raise ValueError('Use at least four sessions with 11+ samples each')
    if any(a[-1][0]>=b[0][0] for a,b in zip(sessions,sessions[1:])):
        raise ValueError('Use non-overlapping sessions for one site')
    cut = len(sessions)*3//4

    def windows(block):
        return [(tuple(v for _,v in s[i-5:i+1]), s[i+5][1])
                for s in block for i in range(5,len(s)-5)]
    return windows(sessions[:cut]), windows(sessions[cut:]), cut, len(sessions)-cut
