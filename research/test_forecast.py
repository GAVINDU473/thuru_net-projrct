import unittest, tempfile
from pathlib import Path
from forecast import score,demo,evaluate
class Tests(unittest.TestCase):
    def test_constant(self):
        self.assertEqual(next(score([30]*11,30)),(5,30,30,30,True))
    def test_ramp(self):
        self.assertEqual(next(score(list(range(11)),9))[3],10)
    def test_future_hidden(self):
        self.assertEqual(next(score([20]*6+[50]*5,30))[3],20)
    def test_nan(self):
        with self.assertRaises(ValueError): list(score([float('nan')]*11,30))
    def test_gap(self):
        with self.assertRaises(ValueError): evaluate(list(demo())[::2],30,None,'test')
    def test_export(self):
        with tempfile.TemporaryDirectory() as t:
            out=Path(t)/'out'
            evaluate(demo(),30,out,'SYNTHETIC ONLY')
            self.assertEqual(len((out/'predictions.csv').read_text().splitlines()),1321)
