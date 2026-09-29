"""Serve the web platform and mini-program API under one authenticated origin."""
import importlib.util
import os
import secrets
import sys
import threading
from pathlib import Path

from flask import send_from_directory
from waitress import create_server, serve
from werkzeug.middleware.dispatcher import DispatcherMiddleware
from werkzeug.wrappers import Request, Response

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get('DATA_DIR', str(ROOT / 'data'))).resolve()
os.environ['DATA_DIR'] = str(DATA)
os.environ.setdefault('GATEWAY_FEED_URL', '')
INTERNAL_PORT = int(os.environ.get('INTERNAL_PORT', '5006'))
os.environ['AI_BACKEND'] = f'http://127.0.0.1:{INTERNAL_PORT}'
for name in ('platform', 'uploads', 'recordings'):
    (DATA / name).mkdir(parents=True, exist_ok=True)


def load_app(name, directory):
    sys.path.insert(0, str(directory))
    spec = importlib.util.spec_from_file_location(name, directory / 'app.py')
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


class AccessControl:
    def __init__(self, app, username, password):
        self.app, self.username, self.password = app, username, password

    def __call__(self, environ, start_response):
        req = Request(environ)
        if req.path == '/healthz' and req.method in ('GET', 'HEAD'):
            return Response('{"ok":true}', content_type='application/json')(environ, start_response)
        auth = req.authorization
        valid = auth and auth.type == 'basic' and secrets.compare_digest((auth.username or '').encode(), self.username.encode()) and secrets.compare_digest((auth.password or '').encode(), self.password.encode())
        if not valid:
            return Response('Login required', status=401, headers={'WWW-Authenticate': 'Basic realm="Jishi Zhian", charset="UTF-8"'})(environ, start_response)
        return self.app(environ, start_response)


def main():
    password = os.environ.get('APP_PASSWORD', '')
    if not password or password == 'replace-with-a-strong-password':
        raise SystemExit('Set APP_PASSWORD before starting the public server.')
    backend = load_app('analysis_application', ROOT / 'backend')
    web = load_app('web_application', ROOT / 'platform')
    backend.app.config['MAX_CONTENT_LENGTH'] = 52 * 1024 * 1024
    web.app.config['MAX_CONTENT_LENGTH'] = 52 * 1024 * 1024

    @web.app.get('/uploads/<path:name>')
    def uploaded_file(name):
        return send_from_directory(backend.UPLOAD_DIR, name, conditional=True)

    internal = create_server(backend.app, host='127.0.0.1', port=INTERNAL_PORT, threads=8)
    threading.Thread(target=internal.run, daemon=True).start()
    application = DispatcherMiddleware(web.app, {'/analysis': backend.app})
    secured = AccessControl(application, os.environ.get('APP_USERNAME', 'admin'), password)
    serve(secured, host='0.0.0.0', port=int(os.environ.get('PORT', '10000')), threads=16,
          channel_timeout=300, max_request_body_size=52 * 1024 * 1024)


if __name__ == '__main__':
    main()
