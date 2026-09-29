"""Pull gateway JPEG frames and classify short temporal clips on demand."""
import threading
import time
import tempfile
from collections import deque
from pathlib import Path

import cv2
import numpy as np
import requests


class GatewayMonitor:
    def __init__(self, url, model, on_alert=None):
        self.url, self.model, self.on_alert = url, model, on_alert
        self.lock = threading.RLock()
        self.frames = deque(maxlen=24)
        self.jpeg = None
        self.frame_at = 0
        self.deadline = 0
        self.generation = 0
        self.last_alert_at = 0
        self.state = {"online": False, "running": False, "riskLevel": "", "description": "尚未开始检测", "events": []}
        threading.Thread(target=self._capture, daemon=True).start()
        threading.Thread(target=self._analyze, daemon=True).start()

    def start(self):
        with self.lock:
            if not self._active():
                self.generation += 1
                self.frames.clear()
                self.jpeg = None
                self.frame_at = 0
                self.state = {"online": False, "running": True, "riskLevel": "", "description": "正在连接网关", "events": []}
            self.deadline = time.monotonic() + 20
        return self.status()

    def stop(self):
        with self.lock:
            self.deadline = 0
            self.generation += 1
            self.frames.clear()
            self.state.update(running=False, riskLevel="", description="检测已停止")

    def _active(self):
        return time.monotonic() < self.deadline

    def status(self, renew=False):
        with self.lock:
            if renew and self._active():
                self.deadline = time.monotonic() + 20
            running = self._active()
            online = time.monotonic() - self.frame_at < 3
            result = {**self.state, "running": running, "online": online, "gatewayUrl": self.url}
            if running and not online:
                result.update(riskLevel="", description="网关画面未连接，请检查网关5004端口的摄像头服务")
            return result

    def snapshot(self):
        with self.lock:
            return self.jpeg if self._active() and time.monotonic() - self.frame_at < 3 else None

    def _capture(self):
        session = requests.Session()
        session.trust_env = False
        while True:
            if not self._active() or not self.url:
                time.sleep(0.25)
                continue
            generation = self.generation
            try:
                response = session.get(self.url, timeout=(2, 3), stream=True)
                with response:
                    response.raise_for_status()
                    data = bytearray()
                    for chunk in response.iter_content(65536):
                        data.extend(chunk)
                        if len(data) > 2 * 1024 * 1024:
                            raise ValueError("gateway frame too large")
                self.push_frame(data, generation)
            except (requests.RequestException, ValueError):
                pass
            time.sleep(0.25)

    def push_frame(self, data, generation=None):
        if len(data) > 2 * 1024 * 1024:
            raise ValueError("gateway frame too large")
        frame = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        if frame is None:
            raise ValueError("invalid gateway JPEG")
        with self.lock:
            if not self._active() or (generation is not None and generation != self.generation):
                return
            if time.monotonic() - self.frame_at > 3:
                self.frames.clear()
                self.state.update(classification=None, riskLevel="", label="", description="正在接收网关画面")
            self.frame_at = time.monotonic()
            self.jpeg = bytes(data)
            self.frames.append((self.frame_at, cv2.resize(frame, (640, 480))))

    def _analyze(self):
        while True:
            time.sleep(0.5)
            with self.lock:
                if not self._active() or len(self.frames) < 16 or time.monotonic() - self.frame_at > 3:
                    continue
                frames = list(self.frames)
                if frames[-1][0] - frames[0][0] > 10:
                    self.frames.clear()
                    continue
                generation = self.generation
                self.state.update(riskLevel="检测中", description="正在分析网关连续画面")
            try:
                with tempfile.TemporaryDirectory(prefix="jishi_gateway_") as folder:
                    video = Path(folder) / "gateway.mp4"
                    fps = (len(frames) - 1) / max(frames[-1][0] - frames[0][0], 0.1)
                    writer = cv2.VideoWriter(str(video), cv2.VideoWriter_fourcc(*"mp4v"), fps, (640, 480))
                    if not writer.isOpened():
                        raise RuntimeError("无法编码网关视频")
                    try:
                        for _, frame in frames:
                            writer.write(frame)
                    finally:
                        writer.release()
                    result = self.model.predict(file_path=video)
                with self.lock:
                    if generation != self.generation or not self._active():
                        continue
                    stamp = time.strftime("%H:%M:%S")
                    self.state.update(result, lastDetect=stamp)
                    self.state["events"] = [f"{stamp} {result['label']} {result['description']}", *self.state["events"]][:30]
                    if result.get("isViolent") is True and time.monotonic() - self.last_alert_at > 60:
                        if self.on_alert:
                            self.on_alert(result)
                        self.last_alert_at = time.monotonic()
            except Exception as exc:
                with self.lock:
                    if generation == self.generation:
                        self.state.update(riskLevel="", classification="error", description=str(exc))
            # Bound API usage; capture continues independently at ~4fps.
            for _ in range(30):
                time.sleep(0.5)
                if generation != self.generation or not self._active():
                    break
