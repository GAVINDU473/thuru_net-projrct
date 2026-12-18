import hashlib,secrets,uuid
from .store import db,setup

def digest(key):
    return hashlib.sha256(key.encode()).hexdigest()

def provision():
    setup()
    site=str(uuid.uuid4())
    writer,reader=secrets.token_urlsafe(32),secrets.token_urlsafe(32)
    with db() as run:
        run("INSERT INTO tn_sites VALUES(?,?,?)",(site,digest(writer),digest(reader)))
    return site,writer,reader

if __name__=='__main__':
    site,w,r=provision()
    print('Site',site,'\nDevice secret',w,'\nViewer secret',r)
