import os
import socket
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from fastapi import HTTPException
from backend.expo import draft
from backend.network_controller import mark_socket


class Expo(unittest.TestCase):
    def test_rules(self):
        for phrase in ['If temperature is above 30 turn fan on','Temperature eka 30ta wadi nam fan eka danna','උෂ්ණත්වය 30ට වැඩි නම් ෆෑන් එක දාන්න']:
            self.assertEqual(draft(phrase)['rules'][0]['threshold'],30)
        for phrase in ['If light is above 40000 lux close shade','light eka 40000 lux wadi nam shade eka wahanna','ආලෝකය 40000 ලක්ස් වැඩි නම් සෙවණ දැල වහන්න']:
            self.assertEqual(draft(phrase)['limit'],40000)

    def test_no_manual_commands(self):
        for text in ('fan on','turn pump on','if light above 80000 lux close shade','if light above 300 lux do not close shade'):
            with self.assertRaises(HTTPException):
                draft(text)

    def test_qos(self):
        with socket.socket() as sock, patch.dict(os.environ,TN_ENABLE_DSCP='false'):
            client=SimpleNamespace(socket=sock)
            self.assertIsNone(mark_socket(client,'telemetry'))
            os.environ['TN_ENABLE_DSCP']='true'
            self.assertIsNone(mark_socket(None,'telemetry'))
            if os.name=='posix':
                self.assertEqual(mark_socket(client,'telemetry'),8)
                self.assertEqual(mark_socket(client,'heartbeat'),32)
