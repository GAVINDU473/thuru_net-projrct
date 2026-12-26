"""Local grammar for the existing /voice endpoint. No device I/O."""
import re
import unicodedata

TARGETS = [
    ('fan','fans','ෆෑන්','පංකාව','පංකා'),
    ('pump','water pump','වතුර පොම්පය','පොම්පය'),
    ('fert','fertilizer pump','පොහොර පොම්පය','පොහොර'),
    ('light','lights','aux','ලයිට්','ලයිට් එක')
]
ACTIONS = {
    'ON': ('on','on karanna','danna','දාන්න','ඔන්','ඔන් කරන්න','සක්‍රීය කරන්න'),
    'OFF': ('off','off karanna','nawaththanna','nawattanna','ඕෆ්','ඕෆ් කරන්න','නවත්තන්න','නවත්වන්න','වහන්න')
}


def normal(text):
    text=unicodedata.normalize('NFC',text.lower()).replace('\u200d','')
    return ' '.join(text.strip().rstrip('.!').split())


def direct(text):
    for ch,devices in enumerate(TARGETS):
        for device in devices:
            for action,terms in ACTIONS.items():
                for term in terms:
                    if text in (device+' '+normal(term),device+' eka '+normal(term),
                                device+' එක '+normal(term),device+' ටික '+normal(term)):
                        return ch,action
                verb='start|enable' if action=='ON' else 'stop|disable'
                state=action.lower()
                pattern=rf'(?:(?:turn|switch) {state}|{verb}) (?:the )?{device}|(?:turn|switch) (?:the )?{device} {state}'
                if re.fullmatch(pattern,text):
                    return ch,action


def canonical_condition(text):
    """Rewrite complete comparative clauses, retaining the original action for validation."""
    number = r'([0-9]{1,2}(?:\.[0-9])?)'
    english = re.fullmatch(
        r'(.+?) (?:if|when) (?:it gets|it is|the temperature is|temperature is) '
        r'(hotter than|warmer than|above|below|cooler than|colder than) '
        + number + r'(?: degrees(?: celsius)?| ?°?c)?', text)
    if english:
        command, comparison, value = english.groups()
        op = 'above' if comparison in ('hotter than', 'warmer than', 'above') else 'below'
        return f'temperature {op} {value} {command}'
    local = re.fullmatch(
        r'(?:අංශක )?' + number +
        r'(?: ?ta| ?ට) (?:wada|වඩා) (?:rasnei|rasne|rasnai|රස්නෙ|රස්නේ|රස්නයි|උණුසුම්) '
        r'(?:nam|nan|නම්|වුණොත්|වුනොත්) (.+)', text)
    if local:
        value, command = local.groups()
        return f'temperature above {value} {command}'
    return text


def clause(text,second):
    text = canonical_condition(text)
    prefix=r'(?:(?:if|when) )?(?:the )?(?:temperature|temp|ushnathwaya|ushnathvaya|උෂ්ණත්වය)(?: eka)? '
    m=re.match(prefix,text)
    if m:
        text=text[m.end():]
    elif not second:
        return
    number=r'([0-9]{1,2}(?:\.[0-9])?)'
    m=re.fullmatch(r'(?:is )?(above|over|below|under|>|<) '+number+r'(?: ?°?c| degrees(?: celsius)?)?(?: then)? (.+)',text)
    if m:
        op,value,command=m.groups()
    else:
        m=re.fullmatch(r'(?:අංශක )?'+number+r'(?: ?°?c)?(?: ?ta| ?ට)? (wadi|wedi|adu|වැඩි|අඩු) (?:nam|nan|නම්|වුණොත්|වුනොත්) (.+)',text)
        if not m:
            return
        value,op,command=m.groups()
    high=op in ('above','over','>','wadi','wedi','වැඩි')
    action='ON' if high else 'OFF'
    if second and command in ACTIONS[action]:
        command='fan '+command
    if direct(command)!=(0,action) or not 1<=float(value)<=50:
        return
    return dict(sensor='Temperature',operator='>' if high else '<',threshold=float(value),
                unit='°C',device='Y0_FAN',action=action)


def parse(text):
    text=normal(text)
    if not text or len(text)>500:
        return {'kind':'clarify'}
    manual=direct(text)
    if manual:
        return dict(kind='confirm',channel=manual[0],state=manual[1]=='ON')
    parts=re.split(r'\s+(?:and|saha|සහ)\s+|[.;]\s+|[.](?=[^\d])',text)
    if len(parts)<=2:
        rules=[clause(' '.join(s.replace(',',' ').split()),i>0) for i,s in enumerate(parts)]
        if all(rules):
            limits={r['operator']:r['threshold'] for r in rules}
            if len(rules)==1 or (len(limits)==2 and limits['<']<limits['>']):
                return dict(kind='draft',rules=rules)
    if re.search(r'fan|ෆෑන්|පංකා|pump|පොම්ප|වතුර|fert|පොහොර|light|ලයිට්|aux|නම්|වුණොත්|\b(if|when|nam|nan)\b|[<>]',text):
        return {'kind':'clarify'}
    if any(w in text for w in ('temperature','status','report','how','what','උෂ්ණත්ව','කොහොම','කීයද','ushnath','kiyada')):
        return {'kind':'status'}
    return {'kind':'advice'}
