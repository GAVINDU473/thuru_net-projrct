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

    def test_hotter_paraphrases(self):
        for s in ['Start the fan when it gets warmer than 31.5 degrees Celsius',
                  '31.5 ta wada rasnai nam fan eka on karanna',
                  'අංශක 31.5ට වඩා උණුසුම් නම් ෆෑන් එක දාන්න']:
            self.assertEqual(parse(s),dict(kind='draft',rules=[dict(
                sensor='Temperature',operator='>',threshold=31.5,unit='°C',device='Y0_FAN',action='ON')]))

    def test_action_first_pair(self):
        result=parse('Start the fan if it gets hotter than 32 degrees and stop the fan when it gets cooler than 26 degrees')
        self.assertEqual([(r['operator'],r['threshold'],r['action']) for r in result['rules']],
                         [('>',32,'ON'),('<',26,'OFF')])

    def test_comparative_rejections(self):
        for s in ['Do not start the fan if it gets hotter than 30 degrees',
                  'Start the fan if it gets hotter than 31 degrees Fahrenheit',
                  'Stop the fan if it gets hotter than 31 degrees',
                  '30ta wada rasnei nam fan eka danna epa',
                  'අංශක 30ට වඩා රස්නෙ නම් පංකාව දාන්න එපා',
                  'Start the pump when it gets hotter than 30 degrees']:
            self.assertEqual(parse(s)['kind'],'clarify',s)
