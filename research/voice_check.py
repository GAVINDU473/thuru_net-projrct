"""Developer fixtures only. Run as python -m research.voice_check."""
from backend.voice_intent import parse

CASES = [
    ('draft', 'if temperature is above 30 turn fan on','temperature eka 30ta wadi nam fan eka danna','උෂ්ණත්වය 30ට වැඩි නම් ෆෑන් එක දාන්න'),
    ('draft', 'Start the fan if it gets hotter than 30 degrees','30ta wada rasnei nam fan eka danna','අංශක 30ට වඩා රස්නෙ නම් පංකාව දාන්න'),
    ('status','what is the temperature?','dan temperature eka kiyada?','උෂ්ණත්වය කීයද?'),
    ('confirm','turn on the fan','fan eka on karanna','පංකාව දාන්න'),
    ('clarify','do not turn on fan','fan eka danna epa','ෆෑන් එක දාන්න එපා'),
    ('clarify','fan on and off','fan eka on off karanna','ෆෑන් එක දාන්න නවත්වන්න')
]

if __name__=='__main__':
    print('Text fixtures only. No audio or hardware.')
    for i,lang in enumerate(['English','Singlish','Sinhala'],1):
        hits=0
        for j,row in enumerate(CASES,1):
            result=parse(row[i])
            ok=result['kind']==row[0]
            if ok and row[0]=='draft':
                ok=result['rules']==[dict(sensor='Temperature',operator='>',threshold=30,unit='°C',device='Y0_FAN',action='ON')]
            if ok and row[0]=='confirm':
                ok=result['channel']==0 and result['state']
            hits+=int(ok)
            if not ok:
                print(lang, 'case',j,'expected',row[0],'got',result['kind'])
        print(lang, hits,'/',len(CASES))
