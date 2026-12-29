import os,io,wave,unittest
from unittest.mock import patch
import httpx
from fastapi import HTTPException
from backend.audio_transcript import check_wav,transcribe,LIMIT

def audio():
    f=io.BytesIO()
    with wave.open(f,'wb') as w:
        w.setparams((1,2,16000,0,'NONE',''))
        w.writeframes(bytes(16000))
    return f.getvalue()

class AudioTests(unittest.IsolatedAsyncioTestCase):
    async def mock(self,text,code=200):
        def response(req):
            return httpx.Response(code,json={'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':text}]}}]})
        with patch.dict(os.environ,GEMINI_API_KEY='fake',GEMINI_MODEL='gemini-3.5-flash-lite'):
            async with httpx.AsyncClient(transport=httpx.MockTransport(response)) as c:
                return await transcribe(audio(),c)

    async def test_transcript_only(self):
        self.assertEqual(await self.mock('ෆෑන් ඔන් කරන්න'),{'transcript':'ෆෑන් ඔන් කරන්න'})

    async def test_mixed_and_english(self):
        for text in ('Fan එක on කරන්න එපා', 'What is the temperature?'):
            self.assertEqual(await self.mock(text), {'transcript': text})

    async def test_unclear(self):
        with self.assertRaises(HTTPException): await self.mock('[UNCLEAR]')

    async def test_quota(self):
        with self.assertRaises(HTTPException) as caught: await self.mock('',429)
        self.assertEqual(caught.exception.status_code,429)

    def test_invalid(self):
        for b in [b'bad',bytes(LIMIT+1),audio()[:-1]]:
            with self.assertRaises(HTTPException):check_wav(b)
