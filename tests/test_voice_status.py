import unittest
from backend.voice_intent import parse
from backend.voice_status import topic,reply

class StatusTests(unittest.TestCase):
    def test_singlish(self):
        q='Dan greenhouse eke temperature eka kiyada'
        self.assertEqual(topic(q,parse(q)['kind']),'temperature')

    def test_no_stale_data(self):
        for assigned in (False,True):
            r=reply('A','temperature',{'online':False,'temperature':29},assigned)
            self.assertNotIn('29',r['message_en'])
            self.assertNotIn('water',r['message_en'])
            self.assertFalse(r['ok'])

    def test_empty_sensor(self):
        self.assertFalse(reply('A','temperature',{'online':True},True)['available'])

    def test_zero(self):
        self.assertIn('0 °C',reply('A','temperature',{'online':True,'temperature':0},True)['message_si'])

    def test_digital(self):
        r=reply('A','light',{'online':True,'light_state':'Dark'},True)
        self.assertIn('Dark',r['message_en'])
        self.assertNotIn('lx',r['message_en'])

    def test_commands_separate(self):
        for q in ('fan on','if temperature is above 30 turn on the fan','fan on and off'):
            self.assertIsNone(topic(q,parse(q)['kind']))
        self.assertEqual(topic('Is the fan on?', 'clarify'),'fan')
