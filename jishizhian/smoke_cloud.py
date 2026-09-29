"""Check the deployable entry point without a cloud account or API charges."""
import os
import secrets
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import cv2
import numpy as np
import requests


def main():
    root = Path(__file__).resolve().parent
    password = secrets.token_urlsafe(24)
    env = {**os.environ, 'APP_PASSWORD': password, 'PORT': '15000', 'INTERNAL_PORT': '15006', 'GATEWAY_FEED_URL': ''}
    for name in ('MOONSHOT_API_KEY', 'VISION_API_KEY', 'KIMI_API_KEY', 'DEEPSEEK_API_KEY'):
        env.pop(name, None)
    with tempfile.TemporaryDirectory(prefix='jishi_smoke_') as folder:
        env['DATA_DIR'] = folder
        with open(Path(folder) / 'server.log', 'w+', encoding='utf-8') as log:
            child = subprocess.Popen([sys.executable, '-u', str(root / 'cloud.py')], cwd=root, env=env, stdout=log, stderr=log)
            session = requests.Session()
            session.auth = ('admin', password)
            base = 'http://127.0.0.1:15000'
            try:
                for _ in range(40):
                    try:
                        if requests.get(base + '/healthz', timeout=1).status_code == 200:
                            break
                    except requests.RequestException:
                        pass
                    if child.poll() is not None:
                        log.seek(0)
                        raise RuntimeError(log.read())
                    time.sleep(.25)
                else: raise TimeoutError('cloud entry point did not start')
                assert requests.get(base + '/', timeout=5).status_code == 401
                assert requests.get(base + '/analysis/api/health', timeout=5).status_code == 401
                for route in ('/', '/static/css/style.css', '/api/health', '/api/devices', '/api/ai-backend/health', '/analysis/api/health', '/analysis/api/models'):
                    response = session.get(base + route, timeout=10)
                    assert response.status_code == 200, (route, response.status_code)
                _, jpg = cv2.imencode('.jpg', np.full((32,32,3), 127, np.uint8))
                response = session.post(base + '/api/ai-backend/upload', files={'file': ('test.jpg', jpg.tobytes(), 'image/jpeg')}, timeout=10)
                assert response.ok and response.json().get('fileName'), response.text
                assert session.post(base + '/analysis/api/realtime/start', timeout=5).ok
                assert session.post(base + '/analysis/api/camera/feed', files={'file': ('test.jpg', jpg.tobytes(), 'image/jpeg')}, timeout=5).ok
                snapshot = session.get(base + '/analysis/api/camera/snapshot', timeout=5)
                assert snapshot.ok and snapshot.content == jpg.tobytes()
                assert session.get(base + '/analysis/api/realtime/status', timeout=5).json()['online']
                assert session.post(base + '/analysis/api/realtime/stop', timeout=5).ok
                assert session.post(base + '/analysis/api/analyze/video', json={'fileName': '../../cloud.py'}, timeout=5).status_code == 400
                print('PASS: public authentication, HTML, assets, API proxy, upload, gateway relay and invalid file path checks')
            finally:
                child.terminate()
                child.wait(timeout=10)


if __name__ == '__main__':
    main()
