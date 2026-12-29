"""Read-only draft parser for the ICT Expo. No AI advice or device dispatch."""
import re
from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field
from .voice_intent import normal, parse


class Phrase(BaseModel):
    text: str = Field(min_length=1, max_length=500)


def draft(text):
    q = normal(text)
    item = parse(q)
    if item['kind'] == 'draft':
        return dict(source='fan', rules=item['rules'])
    shade = re.fullmatch(
        r'(?:if light (?:is )?above (\d{1,5}) lux (?:then )?close (?:the )?shade|'
        r'light eka (\d{1,5}) lux (?:wedi|wadi) nam shade eka wahanna|'
        r'ආලෝකය (\d{1,5}) (?:lux|ලක්ස්) වැඩි නම් සෙවණ දැල වහන්න)', q)
    if shade:
        value = int(next(x for x in shade.groups() if x))
        if 0 < value < 65535:
            return dict(source='shade', limit=value)
    raise HTTPException(422, 'Use a temperature fan rule or a light threshold for shade.')


def install(app, owned, auth):
    @app.post('/api/v1/greenhouses/{gh_id}/expo/draft')
    def make_draft(gh_id: int, data: Phrase, user=Depends(auth)):
        owned(gh_id, user['username'])
        return draft(data.text)
