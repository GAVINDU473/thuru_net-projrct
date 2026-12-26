import unittest
from backend.voice_intent import parse

class VoiceIntent(unittest.TestCase):
    def test_pair(self):
        for s in ['උෂ්ණත්වය අංශක 30ට වැඩි වුණොත් ෆෑන් ටික ඔන් කරන්න. 25ට අඩු වුණොත් ඕෆ් කරන්න.',
                  'If temperature is above 30°C, turn on the fan and below 25 turn fan off',
                  'Temperature eka 30ta wadi nam fan eka danna and 25ta adu nam off karanna']:
            self.assertEqual([(r['threshold'],r['action']) for r in parse(s)['rules']],[(30,'ON'),(25,'OFF')])
    def test_manual(self):
        for s in ['Turn on the fan','fan eka on karanna','ෆෑන් ඔන් කරන්න']:
            self.assertEqual(parse(s),dict(kind='confirm',channel=0,state=True))
    def test_ambiguous(self):
        for s in ['fan on and pump on','do not turn on fan','fan on for 10 minutes','ෆෑන් දාන්න එපා',
                  'temperature above 30 fan on and below 31 fan off','temperature above 30 fan off','fan on?']:
            self.assertEqual(parse(s)['kind'],'clarify')
    def test_status(self):
        self.assertEqual(parse('Dan greenhouse eke temperature eka kiyada?')['kind'],'status')
    def test_decimal(self):
        self.assertEqual(parse('Temperature above 30.5 fan on')['rules'][0]['threshold'],30.5)
