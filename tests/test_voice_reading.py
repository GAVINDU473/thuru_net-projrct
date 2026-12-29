import unittest
from backend.voice_status import reply

class Reading(unittest.TestCase):
    def test_scoped(self):
        state = {'temperature': 0, 'online': True}
        self.assertEqual(reply('A','temperature',state,True)['temperature_c'],0)
        self.assertNotIn('temperature_c',reply('A','temperature',state,False))
        self.assertNotIn('temperature_c',reply('A','fan',state,True))
        state['online'] = False
        self.assertNotIn('temperature_c',reply('A','temperature',state,True))
