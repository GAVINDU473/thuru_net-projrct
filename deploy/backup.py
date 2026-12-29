"""Copy the research database into a new local SQLite backup."""
from datetime import datetime
from pathlib import Path
import os
import sqlite3
from contextlib import closing

folder = Path(os.getenv('LOCALAPPDATA', Path.home()/'.local/share')) / 'ThuruNetResearch'
source = folder/'thurunet_production.db'
if not source.is_file():
    raise SystemExit('Run the research edition first.')
target = folder/'backups'/datetime.now().strftime('research-%Y%m%d-%H%M%S-%f.db')
target.parent.mkdir(exist_ok=True)
with closing(sqlite3.connect(source.as_uri()+'?mode=ro',uri=True)) as db:
    with closing(sqlite3.connect(target)) as copy:
        db.backup(copy)
        if copy.execute('PRAGMA integrity_check').fetchone()!=('ok',):
            raise SystemExit('Backup integrity check failed.')
print('Verified local backup',target)
