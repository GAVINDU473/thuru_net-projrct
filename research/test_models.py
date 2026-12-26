import tempfile
import unittest
from datetime import datetime,timedelta,timezone
from pathlib import Path
from windows5 import split


class ModelChecks(unittest.TestCase):
    def setUp(self):
        d=tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.path=Path(d.name)/'measurements.csv'
        self.rows=['session,timestamp,temp_c']
        for j in (3,2,1,0):
            for i in range(11):
                t=datetime(2026,1,1,tzinfo=timezone.utc)+timedelta(days=j,minutes=i)
                self.rows.append(f'{j},{t.isoformat()},{10*j+i}')
        self.save()

    def save(self):
        self.path.write_text('\n'.join(self.rows),encoding='utf8')

    def test_time_order(self):
        a,b,n,m=split(self.path)
        self.assertEqual((n,m,len(a),len(b)),(3,1,3,1))
        self.assertEqual(b[0],(tuple(range(30,36)),40))

    def test_gap(self):
        self.rows.pop(3)
        self.save()
        with self.assertRaisesRegex(ValueError,'gaps'): split(self.path)

    def test_overlap(self):
        self.rows=[r.replace('01-04T','01-03T') for r in self.rows]
        self.save()
        with self.assertRaisesRegex(ValueError,'overlapping'): split(self.path)

    def test_constant(self):
        from compare_models import benchmark
        self.rows[1:]=[r.rsplit(',',1)[0]+',27' for r in self.rows[1:]]
        self.save()
        rows=benchmark(self.path,'User CSV')['models']
        self.assertEqual(len(rows),4)
        for row in rows:
            self.assertIsNone(row['r2'])
            self.assertEqual(row['mae'],0)
