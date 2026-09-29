import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory

import cv2
import numpy as np
from gateway_monitor import GatewayMonitor
from models.violence_model import normalize_result


class Tests(unittest.TestCase):
    def test_normal_is_not_alert(self):
        result = normalize_result(dict(classification='non_violent', confidence=.8, description='走路', clips=[dict(start=0,end=1)]), 4)
        self.assertIs(result['isViolent'], False)
        self.assertEqual(result['clips'], [])

    def test_uncertain_is_not_normal(self):
        result = normalize_result(dict(classification='uncertain', confidence=.3, description='遮挡'), 4)
        self.assertIsNone(result['isViolent'])
        self.assertEqual(result['riskLevel'], '待复核')

    def test_bad_result_fails(self):
        for raw in [{}, dict(classification='violent',confidence=float('nan'),description='冲突'), dict(classification='violent',confidence=.9)]:
            with self.assertRaises(ValueError):
                normalize_result(raw, 4)

    def test_out_of_range_timestamp_is_not_shown(self):
        result = normalize_result(dict(classification='violent',confidence=.9,description='踢打',clips=[dict(start=27,end=30),dict(start=1,end=2)]),4)
        self.assertEqual(len(result['clips']),1)

    def test_gateway_capture_analyze_stop(self):
        _, encoded = cv2.imencode('.jpg', np.full((64,64,3),128,np.uint8))
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200); self.send_header('Content-Type','image/jpeg'); self.end_headers(); self.wfile.write(encoded.tobytes())
            def log_message(self,*args): pass
        server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        called=threading.Event()
        class Model:
            def predict(self, file_path):
                cap=cv2.VideoCapture(str(file_path))
                try:
                    assert cap.get(cv2.CAP_PROP_FRAME_COUNT)>=16
                    assert cap.read()[0]
                finally: cap.release()
                called.set()
                return normalize_result(dict(classification='non_violent',confidence=.9,description='测试画面'),6)
        monitor=GatewayMonitor(f'http://127.0.0.1:{server.server_port}/feed.jpg',Model())
        try:
            monitor.start()
            self.assertTrue(called.wait(12),'clip was not delivered to model')
            time.sleep(.2)
            self.assertTrue(monitor.snapshot())
            self.assertEqual(monitor.status()['classification'],'non_violent')
            monitor.stop()
            self.assertFalse(monitor.status()['running'])
            self.assertIsNone(monitor.snapshot())
        finally:
            monitor.stop(); server.shutdown(); server.server_close()

if __name__=='__main__': unittest.main()
