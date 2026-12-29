"""Create a runtime-only archive, excluding secrets, DBs and local dependencies."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from hashlib import sha256
root=Path(__file__).resolve().parents[1]
files=['RESEARCH_RELEASE.md','deploy/requirements.txt','deploy/local.py','deploy/backup.py',
       'START_RESEARCH.bat','SETUP_RESEARCH.bat','BACKUP_RESEARCH.bat','frontend/dist/index.html','frontend/dist/favicon.svg']
for name in '__init__ main network_controller voice_intent voice_status audio_transcript disease_detector vision_routes vision_scheduler portal_reports'.split():
    files.append('backend/'+name+'.py')
for asset in sorted((root/'frontend/dist/assets').iterdir()):
    if asset.suffix in ('.css','.js'):
        files.append(asset.relative_to(root).as_posix())
if not any(f.endswith('.js') for f in files):
    raise SystemExit('Build frontend first')
out=root/'ThuruNet_Research_Windows.zip'
with ZipFile(out,'w',ZIP_DEFLATED) as pkg:
    hashes=[]
    for f in files:
        raw=(root/f).read_bytes()
        if f.endswith('.bat'):
            raw=raw.replace(b'\r\n',b'\n').replace(b'\n',b'\r\n')
        pkg.writestr('ThuruNet/'+f,raw)
        hashes.append(sha256(raw).hexdigest()+'  '+f)
    pkg.writestr('ThuruNet/SHA256SUMS.txt','\n'.join(hashes)+'\n')
print(out.name,sha256(out.read_bytes()).hexdigest())
