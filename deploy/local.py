"""Single-machine ThuruNet research edition. Run from any folder."""
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'frontend' / 'dist'
sys.path.insert(0, str(ROOT))


def create(data, audio=False, plans=False):
    from dotenv import dotenv_values
    from fastapi.responses import FileResponse
    from fastapi.staticfiles import StaticFiles
    from starlette.middleware.trustedhost import TrustedHostMiddleware
    if not (WEB / 'index.html').is_file():
        raise SystemExit('Missing UI. Build with VITE_API_BASE_URL=same-origin first.')
    data.mkdir(parents=True, exist_ok=True)
    os.chdir(data)
    config = dotenv_values(ROOT / '.env', interpolate=False) if audio or plans else {}
    key = (os.getenv('GEMINI_API_KEY') or config.get('GEMINI_API_KEY') or '') if audio else ''
    model = os.getenv('GEMINI_MODEL') or config.get('GEMINI_MODEL') or ''
    os.environ.update(PYTHON_DOTENV_DISABLED='1', LIVE_HARDWARE='false',
        ENABLE_FAN='false', ENABLE_SERVO='false', ENABLE_ML_MODEL='false',
        ENABLE_LOCAL_CNN='false', LIVE_GREENHOUSE_ID='', VISION_GREENHOUSE_ID='',
        VISION_SCHEDULER_ENABLED='false', CORS_ORIGINS='', PLC_PORT='502',
        PLC_DEVICE_ID='0', PLC_IP='127.0.0.1', PLC_BACKUP_IP='',
        GEMINI_API_KEY='', GEMINI_MODEL=model, TN_AUDIO_KEY=key, TN_PLAN_KEY=(os.getenv('GEMINI_API_KEY') or config.get('GEMINI_API_KEY') or '') if plans else '', APP_SECRET_KEY='')
    from backend import main
    if main.LIVE_HARDWARE or main.ENABLED_CHANNELS or main.ENABLE_SERVO:
        raise RuntimeError('Unexpected physical controller configuration')
    app = main.app
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=['127.0.0.1','localhost','testserver'])
    app.mount('/assets', StaticFiles(directory=WEB / 'assets'), name='release_assets')

    @app.middleware('http')
    async def home(request, call_next):
        if request.method in ('GET','HEAD') and request.url.path in ('/','/favicon.svg'):
            path = WEB / ('index.html' if request.url.path == '/' else 'favicon.svg')
            if path.is_file():
                return FileResponse(path, headers={'Cache-Control':'no-store'})
        return await call_next(request)

    @app.get('/healthz')
    def health():
        from contextlib import closing
        with closing(main._db()) as db:
            db.execute('SELECT 1 FROM users LIMIT 1')
        return {'mode':'local-research','hardware':False,'audio_configured':bool(key and model)}
    return app


def smoke(folder):
    from fastapi.testclient import TestClient
    import secrets
    with TestClient(create(folder)) as client:
        def check(path, method='GET', **kwargs):
            r=client.request(method,path,**kwargs)
            r.raise_for_status()
            return r
        assert 'id="root"' in check('/').text
        assert check('/healthz').json()['hardware'] is False
        for asset in (WEB/'assets').glob('*.js'):
            check('/assets/'+asset.name)
        auth={'username':'demo_test','password':secrets.token_urlsafe(24)}
        check('/api/v1/auth/register','POST',json={**auth,'full_name':'Test User'})
        token=check('/api/v1/auth/login','POST',json=auth).json()['token']
        client.headers['Authorization']='Bearer '+token
        base='/api/v1/greenhouses'
        gh=check(base,'POST',json={'name':'Research','crop':'Strawberry'}).json()['greenhouse']
        path=base+'/'+str(gh['id'])
        assert check(path+'/telemetry').json()['online'] is False
        check(path+'/telemetry/history')
        draft=check(path+'/expo/draft','POST',json={'text':'If temperature is above 30 turn fan on'})
        assert draft.json()['rules'][0]['threshold']==30
        assert client.post(path+'/expo/draft',json={'text':'fan on'}).status_code==422
        assert client.post(base+'/999999/expo/draft',json={'text':'fan on'}).status_code==404
        assert check(path+'/voice','POST',json={'transcript':'temperature'}).json()['available'] is False
        assert not check(path+'/network').json()['assigned']
        assert client.post(path+'/voice/transcribe',content=b'bad',headers={'Content-Type':'audio/wav'}).status_code==400
    print('Release smoke checks passed')


if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument('--smoke', action='store_true')
    parser.add_argument('--audio', action='store_true')
    parser.add_argument('--plans', action='store_true')
    parser.add_argument('--port', type=int, default=8767)
    args=parser.parse_args()
    if args.smoke:
        with tempfile.TemporaryDirectory() as temp:
            try:
                smoke(Path(temp))
            finally:
                os.chdir(ROOT)
    else:
        import uvicorn
        data=Path(os.environ.get('LOCALAPPDATA',Path.home()/'.local/share'))/'ThuruNetResearch'
        uvicorn.run(create(data,args.audio,args.plans),host='127.0.0.1',port=args.port)
