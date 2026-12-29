"""Read-only status questions. Never infer an actuator action."""
import re

FIELDS = {
    'temperature': ('temperature','උෂ්ණත්වය',' °C'),
    'light': ('light','ආලෝකය',' lx'),
    'fan': ('fan relay','පංකා රිලේ',''),
    'water': ('water level','ජල මට්ටම','%'),
}
QUESTIONS = {
    'fan': ('fan status','is the fan on','fan eka on da','ෆෑන් එක ඔන් ද','පංකාව ක්‍රියාත්මකද'),
    'light': ('light level','light status','how bright is it','light eka kiyada','ආලෝකය කීයද'),
    'water': ('water level','water level eka kiyada','ජල මට්ටම කීයද'),
}


def topic(text, kind):
    q = ' '.join(text.lower().strip().rstrip('?.!').split())
    for key, phrases in QUESTIONS.items():
        if q in phrases:
            return key
    if kind == 'status' and re.search('temperature|උෂ්ණත්ව|ushnath',q):
        return 'temperature'
    return 'status' if kind == 'status' else None


def reply(name, key, st, assigned):
    keys = list(FIELDS) if key == 'status' else [key]
    result = {'topic':key, 'ok':False, 'available':False}
    for i,lang in enumerate(('en','si')):
        labels = ', '.join(FIELDS[k][i] for k in keys)
        if not assigned:
            answer = (f'Live hardware is disabled or unassigned. No reading for {labels}.',
                      f'සජීවී පාලකය සක්‍රිය කර හෝ සම්බන්ධ කර නැහැ. {labels} සඳහා දත්ත නැහැ.')[i]
        elif not st.get('online'):
            answer = (f'PLC offline. Cannot read {labels} right now.',
                      f'PLC සම්බන්ධතාව නැහැ. {labels} දැන් ලබාගන්න බැහැ.')[i]
        else:
            parts=[]
            for k in keys:
                value=st.get({'light':'light_lux','water':'water_level'}.get(k,k))
                unit=FIELDS[k][2]
                if k=='fan':
                    bit=st.get('relays',{}).get('Y0_FAN')
                    value=None if bit is None else ('ON' if bit else 'OFF')
                if k=='light' and value is None:
                    value,unit=st.get('light_state'),''
                if value is None:
                    value,unit=('unavailable','දත්ත නැහැ')[i],''
                else:
                    result['ok']=result['available']=True
                parts.append(f'{FIELDS[k][i]} {value}{unit}')
            answer=' · '.join(parts)
        result['message_'+lang]=f'{name} — {answer}'
    if key == 'temperature' and result['available']:
        import math
        value = st.get('temperature')
        if type(value) not in (float, int) or not math.isfinite(value):
            return reply(name, key, {'online': True}, assigned)
        result['temperature_c'] = value
    return result
