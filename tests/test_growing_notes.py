import json
import unittest
from backend.growing_notes import parse_notes, prompt

class TestGrowingNotes(unittest.TestCase):
    def payload(self, **changes):
        notes = dict(crop="Observe shade", growth="Count leaves", fertigation="Check drainage")
        notes.update(changes)
        return {"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":json.dumps(notes)}]}}]}

    def test_three_sections(self):
        self.assertEqual(parse_notes(self.payload())["growth"], "Count leaves")

    def test_reject_quantities_and_extra_fields(self):
        for changes in (dict(crop=""),dict(growth="http://example.com"),dict(fertigation="25 g"),dict(relay=True)):
            with self.assertRaises(ValueError):
                parse_notes(self.payload(**changes))

    def test_incomplete(self):
        payload=self.payload()
        payload['candidates'][0]['finishReason']='MAX_TOKENS'
        with self.assertRaises(ValueError):
            parse_notes(payload)

    def test_language(self):
        self.assertIn('Sinhala',prompt('Marigold','Tagetes','si'))
