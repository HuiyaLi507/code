"""Run on a computer in the gateway LAN to send frames to the deployed service."""
import os
import time
from urllib.parse import urlparse
import requests


def main():
    cloud = os.environ['CLOUD_URL'].rstrip('/')
    if urlparse(cloud).scheme != 'https':
        raise SystemExit('CLOUD_URL must use HTTPS.')
    password = os.environ['APP_PASSWORD']
    feed = os.environ.get('GATEWAY_FEED_URL', 'http://10.65.242.175:5004/feed.jpg')
    local = requests.Session()
    local.trust_env = False
    remote = requests.Session()
    remote.auth = (os.environ.get('APP_USERNAME', 'admin'), password)
    print('Gateway relay started; stop with Ctrl+C.', flush=True)
    while True:
        try:
            with local.get(feed, timeout=5, stream=True) as response:
                response.raise_for_status()
                data = bytearray()
                for chunk in response.iter_content(65536):
                    data.extend(chunk)
                    if len(data) > 2 * 1024 * 1024:
                        raise ValueError('Gateway image exceeds 2MB')
            result = remote.post(cloud + '/analysis/api/camera/feed', files={'file': ('frame.jpg', bytes(data), 'image/jpeg')}, timeout=10)
            if result.status_code == 401:
                raise SystemExit('Cloud credentials were rejected. Check APP_USERNAME and APP_PASSWORD.')
            result.raise_for_status()
        except (requests.RequestException, ValueError) as exc:
            print('Relay unavailable:', type(exc).__name__, flush=True)
            time.sleep(3)
        time.sleep(.25)


if __name__ == '__main__':
    main()
