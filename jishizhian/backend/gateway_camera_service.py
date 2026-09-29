"""Run on the Orange Pi: python3 gateway_camera_service.py (port 5004)."""
import os
import threading
import time

import cv2
from flask import Flask, Response, jsonify

app = Flask(__name__)
latest = None
updated_at = 0
lock = threading.Lock()


def capture():
    global latest, updated_at
    while True:
        cap = cv2.VideoCapture(int(os.environ.get('CAMERA_ID', '0')))
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
        try:
            while cap.isOpened():
                ok, frame = cap.read()
                if not ok:
                    break
                ok, jpeg = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 75])
                if ok:
                    with lock:
                        latest, updated_at = jpeg.tobytes(), time.monotonic()
                time.sleep(.1)
        finally:
            cap.release()
        time.sleep(2)


@app.get('/feed.jpg')
def feed():
    with lock:
        if latest is None or time.monotonic() - updated_at > 3:
            return jsonify(error='camera unavailable'), 503
        return Response(latest, mimetype='image/jpeg', headers={'Cache-Control': 'no-store'})


@app.get('/health')
def health():
    return jsonify(ok=True, cameraOnline=latest is not None and time.monotonic() - updated_at < 3)


if __name__ == '__main__':
    threading.Thread(target=capture, daemon=True).start()
    app.run(host='0.0.0.0', port=5004, threaded=True, debug=False)
