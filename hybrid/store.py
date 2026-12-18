"""Server database. SQLite is only for isolated local demonstrations."""
import os, sqlite3
from contextlib import contextmanager,closing

@contextmanager
def db():
    url=os.environ.get('TN_DSN')
    if url:
        import psycopg
        conn=psycopg.connect(url,connect_timeout=5)
    else:
        conn=sqlite3.connect(os.environ['TN_DEMO_DB'])
    with closing(conn),conn:
        yield lambda sql,args=(): conn.execute(sql.replace('?','%s') if url else sql,args)

def setup():
    with db() as run:
        run("""CREATE TABLE IF NOT EXISTS tn_sites(
          site TEXT PRIMARY KEY, writer TEXT UNIQUE NOT NULL, reader TEXT UNIQUE NOT NULL)""")
        run("""CREATE TABLE IF NOT EXISTS tn_samples(
          site TEXT REFERENCES tn_sites(site), sample_id BIGINT NOT NULL,
          observed TEXT NOT NULL, temperature DOUBLE PRECISION, light TEXT,
          mask INTEGER, fan INTEGER, PRIMARY KEY(site,sample_id))""")
