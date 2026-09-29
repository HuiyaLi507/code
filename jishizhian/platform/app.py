"""稷视智安 — 物联网平台 Web 主应用

全新独立应用，提供设备管理、实时监控、告警系统、录像查看、
AI 模型管理、系统日志等功能。运行于 5005 端口。
不依赖其他后端服务。
"""

from __future__ import annotations

import os
import random
import subprocess
import threading
import time
from datetime import datetime
from typing import Any

from flask import Flask, jsonify, render_template, request, Response, send_from_directory
from flask_cors import CORS

import config
from iot_models import (
    AlarmRuleStore,
    AlarmStore,
    DeviceStore,
    LogStore,
    MonitorStore,
)

# ── 数据存储 ────────────────────────────────────────────────────────── #

device_store = DeviceStore(config.DEVICES_FILE)
alarm_store = AlarmStore(config.ALARMS_FILE)
rule_store = AlarmRuleStore(config.ALARM_RULES_FILE)
log_store = LogStore(config.LOGS_FILE)
monitor_store = MonitorStore(config.MONITOR_SETTINGS_FILE)

# ── 实时流管理器（RTSP → MJPEG） ───────────────────────────────────── #

_streams: dict[str, dict[str, Any]] = {}
_streams_lock = threading.Lock()


def _build_rtsp_url(setting: dict[str, Any]) -> str:
    """根据监控设置拼接 RTSP URL。
    如果用户填了完整的 stream_url 则直接使用，否则从 ip/port 拼接。
    """
    stream_url = setting.get("stream_url", "").strip()
    if stream_url:
        return stream_url

    ip = setting.get("ip", "")
    port = setting.get("port", 554)
    stream_type = setting.get("stream_type", "rtsp")
    username = setting.get("username", "")
    password = setting.get("password", "")

    if stream_type == "rtsp":
        if username and password:
            return f"rtsp://{username}:{password}@{ip}:{port}/live/stream"
        return f"rtsp://{ip}:{port}/live/stream"
    elif stream_type == "rtmp":
        return f"rtmp://{ip}:{port}/live/stream"
    elif stream_type == "hls":
        return f"http://{ip}:{port}/live/stream.m3u8"
    elif stream_type == "http-flv":
        return f"http://{ip}:{port}/live/stream.flv"
    return f"rtsp://{ip}:{port}/live/stream"


def _start_stream(setting_id: str) -> dict[str, Any]:
    """启动 RTSP 拉流，用 FFmpeg 读取并缓存最新帧"""
    setting = monitor_store.get(setting_id)
    if setting is None:
        return {"ok": False, "error": "设置不存在"}

    with _streams_lock:
        if setting_id in _streams:
            return {"ok": True, "status": "already_running"}

    rtsp_url = _build_rtsp_url(setting)

    frame_holder: dict[str, Any] = {
        "frame": None,
        "running": True,
        "error": None,
        "process": None,
        "ffmpeg_log": [],  # 捕获 ffmpeg stderr
        "got_first_frame": False,
    }

    def _reader():
        """后台线程：用 FFmpeg 拉 RTSP 流并解析 JPEG 帧"""
        try:
            from imageio_ffmpeg import get_ffmpeg_exe
            ffmpeg_path = get_ffmpeg_exe()
        except ImportError:
            frame_holder["error"] = "缺少 imageio-ffmpeg，无法解析视频流"
            frame_holder["running"] = False
            return

        if rtsp_url == 'demo://testcard':
            source_args = ['-re', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=15']
        elif rtsp_url.lower().startswith('rtsp://'):
            source_args = ['-rtsp_transport', 'tcp', '-timeout', '15000000', '-i', rtsp_url]
        else:
            source_args = ['-rw_timeout', '15000000', '-i', rtsp_url]
        cmd = [
            ffmpeg_path,
            "-fflags", "+genpts",
            "-analyzeduration", "10000000",
            "-probesize", "10000000",
            *source_args,
            "-f", "image2pipe",
            "-vcodec", "mjpeg",
            "-q:v", "5",
            "-an",
            "-sn",
            "-threads", "1",
            "-",
        ]

        try:
            proc = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,  # ← 关键：捕获 stderr！
                bufsize=2**20,
            )
            frame_holder["process"] = proc
        except Exception as e:
            frame_holder["error"] = f"启动 FFmpeg 失败: {e}"
            frame_holder["running"] = False
            return

        # 后台读 stderr（不阻塞 stdout）
        def _read_stderr():
            try:
                for line in iter(proc.stderr.readline, b""):
                    if not frame_holder["running"]:
                        break
                    text = line.decode("utf-8", errors="replace").strip()
                    if text:
                        frame_holder["ffmpeg_log"].append(text)
                        # 只保留最近 50 行
                        if len(frame_holder["ffmpeg_log"]) > 50:
                            frame_holder["ffmpeg_log"].pop(0)
            except Exception:
                pass

        stderr_thread = threading.Thread(target=_read_stderr, daemon=True)
        stderr_thread.start()

        JPEG_SOI = b"\xff\xd8"
        buf = b""
        no_data_count = 0

        while frame_holder["running"] and proc.poll() is None:
            try:
                chunk = proc.stdout.read(65536)
                if not chunk:
                    no_data_count += 1
                    if no_data_count > 5:  # 约 0.5 秒无数据就检查一下状态
                        # 如果有错误日志，提前报告
                        err_logs = [l for l in frame_holder["ffmpeg_log"]
                                    if any(w in l.lower() for w in
                                           ["error", "invalid", "refused", "failed",
                                            "timeout", "401", "403", "404", "500",
                                            "connection", "not found"])]
                        if err_logs:
                            frame_holder["error"] = err_logs[-1]
                            break
                        no_data_count = 0
                    time.sleep(0.05)
                    continue

                no_data_count = 0
                buf += chunk

                while True:
                    start = buf.find(JPEG_SOI)
                    if start == -1:
                        buf = buf[-2:] if len(buf) > 2 else buf
                        break

                    next_start = buf.find(JPEG_SOI, start + 2)
                    if next_start == -1:
                        break

                    jpeg_data = buf[start:next_start]
                    buf = buf[next_start:]
                    frame_holder["frame"] = jpeg_data
                    if not frame_holder["got_first_frame"]:
                        frame_holder["got_first_frame"] = True
            except Exception:
                break

        # 检查 ffmpeg 退出码
        if proc.poll() is not None and not frame_holder.get("frame"):
            exit_code = proc.returncode
            # 收集 stderr 中最后几行有用信息
            err_lines = [l for l in frame_holder["ffmpeg_log"]][-3:]
            err_msg = "; ".join(err_lines) if err_lines else f"FFmpeg 退出 (code={exit_code})"
            frame_holder["error"] = err_msg

        # 清理
        if proc.poll() is None:
            try:
                proc.terminate()
                proc.wait(timeout=3)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass

    t = threading.Thread(target=_reader, daemon=True, name=f"stream-{setting_id}")
    t.start()

    # 等一会，给 ffmpeg 一点时间启动
    time.sleep(2)

    stream_info = {
        "setting_id": setting_id,
        "thread": t,
        "holder": frame_holder,
        "rtsp_url": rtsp_url,
        "started_at": time.time(),
    }

    with _streams_lock:
        _streams[setting_id] = stream_info

    proc = frame_holder.get("process")
    if proc is None:
        return {"ok": False, "error": frame_holder.get("error", "FFmpeg 启动失败")}
    if proc.poll() is not None:
        err = frame_holder.get("error") or f"FFmpeg 进程已退出(code={proc.returncode})"
        return {"ok": False, "error": err}

    return {"ok": True, "status": "streaming", "rtsp_url": rtsp_url, "stream_id": setting_id}


def _stop_stream(setting_id: str) -> None:
    """停止指定流"""
    with _streams_lock:
        info = _streams.pop(setting_id, None)
    if info:
        info["holder"]["running"] = False
        # 杀掉 FFmpeg 进程
        proc = info["holder"].get("process")
        if proc and proc.poll() is None:
            try:
                proc.terminate()
                proc.wait(timeout=3)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass


def _get_stream_frame(setting_id: str) -> bytes | None:
    """获取最新一帧 JPEG 数据"""
    with _streams_lock:
        info = _streams.get(setting_id)
    if info:
        return info["holder"]["frame"]
    return None

# ── AI 模型数据由 ai-backend（端口 5003）提供真实推理 ─────────────── #


# ── Flask 应用 ──────────────────────────────────────────────────────── #

app = Flask(__name__, static_folder="static", template_folder="templates")
CORS(app)


# ── 辅助函数 ────────────────────────────────────────────────────────── #


def _log(user: str, action: str, detail: str, log_type: str = "operation") -> None:
    log_store.add_log(user, action, detail, log_type)


# ══════════════════════════════════════════════════════════════════════ #
#  页面路由（SPA 入口）
# ══════════════════════════════════════════════════════════════════════ #


@app.route("/")
@app.route("/<path:path>")
def index(path: str = "") -> str:
    return render_template("index.html")


# ══════════════════════════════════════════════════════════════════════ #
#  健康检查
# ══════════════════════════════════════════════════════════════════════ #


@app.get("/api/health")
def health() -> Any:
    return jsonify({"ok": True, "app": "稷视智安物联网平台", "service": "iot-platform", "version": "1.0.0"})


@app.get('/api/local-recordings')
def local_recordings():
    directory = config.RECORDINGS_DIR
    return jsonify([dict(id=p.name, name=p.stem, url='/recordings/' + p.name,
                         size_mb=round(p.stat().st_size/1048576, 2),
                         recorded_at=datetime.fromtimestamp(p.stat().st_mtime).isoformat(timespec='seconds'),
                         demo=p.name == 'local-demo.mp4')
                    for p in sorted(directory.glob('*.mp4'))])


@app.get('/recordings/<path:name>')
def recording_file(name):
    return send_from_directory(config.RECORDINGS_DIR, name, conditional=True)


# ══════════════════════════════════════════════════════════════════════ #
#  仪表盘
# ══════════════════════════════════════════════════════════════════════ #


@app.get("/api/dashboard/stats")
def dashboard_stats() -> Any:
    device_stats = device_store.get_stats()
    alarms = alarm_store.all()
    today_alarms = sum(
        1 for a in alarms if a.get("created_at", "").startswith(datetime.now().strftime('%Y-%m-%d'))
    )

    # 获取 AI 模型真实状态
    ai_models = _call_ai_backend("/api/models", method="GET")
    model_status = {}
    if isinstance(ai_models, dict) and "error" not in ai_models:
        for key, val in ai_models.items():
            v = val if isinstance(val, dict) else {}
            model_status[key] = v.get("available", False)
    else:
        model_status = {"text": False, "audio": False, "video": False, "face": False}

    return jsonify({
        "devices": device_stats,
        "alarms": {
            "today": today_alarms,
            "unconfirmed": sum(1 for a in alarms if a.get("status") == "unconfirmed"),
        },
        "models": model_status,
        "recent_alarms": sorted(alarms, key=lambda x: x.get("created_at", ""), reverse=True)[:5],
    })


# ══════════════════════════════════════════════════════════════════════ #
#  设备管理
# ══════════════════════════════════════════════════════════════════════ #


@app.get("/api/devices")
def list_devices() -> Any:
    device_type = request.args.get("type")
    status = request.args.get("status")
    keyword = request.args.get("keyword", "").strip().lower()
    devices = device_store.all()
    if device_type:
        devices = [d for d in devices if d.get("type") == device_type]
    if status:
        devices = [d for d in devices if d.get("status") == status]
    if keyword:
        devices = [d for d in devices if keyword in d.get("name", "").lower() or keyword in d.get("location", "").lower() or keyword in d.get("ip", "").lower()]
    return jsonify(devices)


@app.get("/api/devices/<device_id>")
def get_device(device_id: str) -> Any:
    device = device_store.get(device_id)
    if device is None:
        return jsonify({"error": "设备不存在"}), 404
    return jsonify(device)


@app.post("/api/devices")
def create_device() -> Any:
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    device_type = str(data.get("type", "")).strip()
    ip = str(data.get("ip", "")).strip()
    location = str(data.get("location", "")).strip()
    if not name or not device_type or not ip:
        return jsonify({"error": "name, type, ip 是必填字段"}), 400
    if device_type not in ("camera", "audio", "gateway"):
        return jsonify({"error": "type 必须是 camera/audio/gateway"}), 400
    device = device_store.add_device(name=name, device_type=device_type, ip=ip, location=location,
                                     stream_url=str(data.get("stream_url", "")),
                                     firmware=str(data.get("firmware", "v1.0.0")))
    _log(config.SYSTEM_USER, "设备管理", f"添加了新设备 {name}({device['id']})")
    return jsonify(device), 201


@app.put("/api/devices/<device_id>")
def update_device(device_id: str) -> Any:
    data = request.get_json(silent=True) or {}
    updated = device_store.update(device_id, data)
    if updated is None:
        return jsonify({"error": "设备不存在"}), 404
    _log(config.SYSTEM_USER, "设备管理", f"更新了设备 {updated['name']}({device_id}) 配置")
    return jsonify(updated)


@app.delete("/api/devices/<device_id>")
def delete_device(device_id: str) -> Any:
    device = device_store.get(device_id)
    if device is None:
        return jsonify({"error": "设备不存在"}), 404
    device_store.delete(device_id)
    _log(config.SYSTEM_USER, "设备管理", f"删除了设备 {device['name']}({device_id})")
    return jsonify({"ok": True})


@app.get("/api/devices/<device_id>/status")
def device_status(device_id: str) -> Any:
    device = device_store.get(device_id)
    if device is None:
        return jsonify({"error": "设备不存在"}), 404
    return jsonify({
        "id": device_id,
        "status": device.get("status", "offline"),
        "cpu_usage": round(random.uniform(10, 90), 1),
        "memory_usage": round(random.uniform(20, 80), 1),
        "last_heartbeat": "2026-07-01 11:00:00",
        "uptime_hours": round(random.uniform(100, 2000), 1),
    })


# ══════════════════════════════════════════════════════════════════════ #
#  实时监控
# ══════════════════════════════════════════════════════════════════════ #


@app.get("/api/monitor/overview")
def monitor_overview() -> Any:
    devices = device_store.filter(status="online")
    return jsonify([
        {"id": d["id"], "name": d["name"], "type": d["type"],
         "location": d["location"], "stream_url": d.get("stream_url", ""), "status": "online"}
        for d in devices
    ])


# ── 监控设置（新增） ──────────────────────────────────────────────────── #


@app.get("/api/monitor/settings")
def list_monitor_settings() -> Any:
    """获取所有监控连接设置"""
    return jsonify(monitor_store.all())


@app.get("/api/monitor/settings/<setting_id>")
def get_monitor_setting(setting_id: str) -> Any:
    setting = monitor_store.get(setting_id)
    if setting is None:
        return jsonify({"error": "设置不存在"}), 404
    return jsonify(setting)


@app.post("/api/monitor/settings")
def create_monitor_setting() -> Any:
    """新增监控连接设置"""
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    ip = str(data.get("ip", "")).strip()
    stream_type = str(data.get("stream_type", "rtsp")).strip()
    port = int(data.get("port", 554))
    username = str(data.get("username", "")).strip()
    password = str(data.get("password", "")).strip()
    stream_url = str(data.get("stream_url", "")).strip()

    if not name:
        return jsonify({"error": "名称(name)是必填字段"}), 400
    if not ip and not stream_url:
        return jsonify({"error": "IP地址和视频流地址至少填一个"}), 400

    setting = monitor_store.add_setting(
        name=name, ip=ip, stream_type=stream_type,
        port=port, username=username, password=password,
        stream_url=stream_url,
    )
    _log(config.SYSTEM_USER, "监控设置", f"新增了监控连接 {name}({setting['id']})")
    return jsonify(setting), 201


@app.put("/api/monitor/settings/<setting_id>")
def update_monitor_setting(setting_id: str) -> Any:
    """更新监控连接设置"""
    data = request.get_json(silent=True) or {}
    allowed = {"name", "ip", "stream_type", "port", "username", "password", "stream_url"}
    updates = {k: v for k, v in data.items() if k in allowed}
    if not updates:
        return jsonify({"error": "没有可更新的字段"}), 400
    if "port" in updates:
        updates["port"] = int(updates["port"])
    updated = monitor_store.update(setting_id, updates)
    if updated is None:
        return jsonify({"error": "设置不存在"}), 404
    _log(config.SYSTEM_USER, "监控设置", f"更新了监控连接 {setting_id}")
    return jsonify(updated)


@app.delete("/api/monitor/settings/<setting_id>")
def delete_monitor_setting(setting_id: str) -> Any:
    """删除监控连接设置"""
    setting = monitor_store.get(setting_id)
    if setting is None:
        return jsonify({"error": "设置不存在"}), 404
    monitor_store.delete(setting_id)
    _log(config.SYSTEM_USER, "监控设置", f"删除了监控连接 {setting['name']}({setting_id})")
    return jsonify({"ok": True})


@app.post("/api/monitor/settings/<setting_id>/connect")
def connect_monitor(setting_id: str) -> Any:
    """连接监控设备 —— 用 OpenCV 拉 RTSP 流，提供 MJPEG 实时画面"""
    setting = monitor_store.get(setting_id)
    if setting is None:
        return jsonify({"error": "设置不存在"}), 404

    # 如有旧流先清理
    _stop_stream(setting_id)

    # 启动真正的 RTSP 拉流
    result = _start_stream(setting_id)
    if result["ok"]:
        monitor_store.update(setting_id, {"status": "connected"})
        _log(config.SYSTEM_USER, "监控设置", f"连接监控设备成功 {setting['name']}")
        return jsonify({
            "ok": True,
            "status": "streaming",
            "mjpeg_url": f"/api/stream/{setting_id}/mjpeg",
            "device_name": setting["name"],
            "message": "流已启动",
        })
    else:
        monitor_store.update(setting_id, {"status": "error"})
        _log(config.SYSTEM_USER, "监控设置", f"连接监控设备失败 {setting['name']}: {result.get('error')}")
        return jsonify({
            "ok": False,
            "status": "error",
            "mjpeg_url": None,
            "message": result.get("error", "连接失败"),
        })


@app.post("/api/monitor/settings/<setting_id>/disconnect")
def disconnect_monitor(setting_id: str) -> Any:
    """断开监控设备连接"""
    _stop_stream(setting_id)
    monitor_store.update(setting_id, {"status": "disconnected"})
    setting = monitor_store.get(setting_id)
    _log(config.SYSTEM_USER, "监控设置", f"断开了监控连接 {setting['name']}" if setting else f"断开连接 {setting_id}")
    return jsonify({"ok": True, "status": "disconnected"})


# ── MJPEG 实时流 ───────────────────────────────────────────────────── #

@app.route("/api/stream/<setting_id>/mjpeg")
def stream_mjpeg(setting_id: str) -> Response:
    """MJPEG 实时画面流，浏览器 <img> 可直接显示"""
    def generate():
        with _streams_lock:
            info = _streams.get(setting_id)
        if not info:
            yield b""
            return

        holder = info["holder"]
        connecting_shown = False
        empty_frame_count = 0

        while holder.get('running', False):
            proc = holder.get("process")

            if proc and proc.poll() is not None and not holder.get("frame"):
                err = _get_ffmpeg_error(holder) or f"FFmpeg 退出(code={proc.returncode})"
                yield _mjpeg_frame(_make_error_image(err[:200]))
                return

            frame = holder.get("frame")
            if frame is not None:
                break

            if not connecting_shown:
                connecting_img = _make_error_image("正在连接摄像头，请稍候...")
                yield _mjpeg_frame(connecting_img)
                connecting_shown = True

            empty_frame_count += 1
            if empty_frame_count > 120:
                err = _get_ffmpeg_error(holder) or "连接超时 (60s)，请检查摄像头"
                yield _mjpeg_frame(_make_error_image(err[:200]))
                return

            time.sleep(0.5)

        while holder.get('running', False):
            proc = holder.get("process")
            if proc and proc.poll() is not None:
                break
            frame = holder.get("frame")
            if frame is not None and frame[:2] == b"\xff\xd8":
                yield _mjpeg_frame(frame)
                time.sleep(1 / 15)
            else:
                time.sleep(0.03)

    return Response(
        generate(),
        mimetype="multipart/x-mixed-replace; boundary=frame",
    )


def _mjpeg_frame(jpeg_data: bytes) -> bytes:
    """生成标准 MJPEG 帧（含 Content-Length）"""
    if not jpeg_data:
        return b""
    return (
        b"--frame\r\n"
        b"Content-Type: image/jpeg\r\n"
        b"Content-Length: " + str(len(jpeg_data)).encode() + b"\r\n"
        b"\r\n" + jpeg_data + b"\r\n"
    )

    return Response(
        generate(),
        mimetype="multipart/x-mixed-replace; boundary=frame",
    )


def _get_ffmpeg_error(holder: dict) -> str:
    """从 FFmpeg 日志中提取真正的错误信息"""
    err = holder.get("error")
    if err:
        return err[:200]

    log = holder.get("ffmpeg_log", [])
    # 找包含真正错误关键词的行
    error_keywords = ["error", "invalid", "refused", "failed", "timeout",
                      "401", "403", "404", "500", "connection",
                      "not found", "cannot", "unable", "could not"]
    for line in reversed(log):
        lower = line.lower()
        if any(kw in lower for kw in error_keywords):
            return line[:200]

    # 如果没有真正的错误行，返回最后一条有用信息
    for line in reversed(log):
        # 跳过版本信息行
        if any(skip in line for skip in ["lib", "built with", "configuration",
                                          "ffmpeg version", "copyright"]):
            continue
        return line[:200]

    return "FFmpeg 进程异常退出"

    return Response(
        generate(),
        mimetype="multipart/x-mixed-replace; boundary=frame",
    )


def _make_error_image(text: str) -> bytes:
    """生成一张包含错误文字的小 JPEG 图片"""
    try:
        from PIL import Image, ImageDraw, ImageFont
        img = Image.new("RGB", (640, 180), (10, 18, 37))
        draw = ImageDraw.Draw(img)
        try:
            font = ImageFont.truetype("msyh.ttc", 20)
        except Exception:
            font = ImageFont.load_default()
        draw.text((20, 30), text, fill=(244, 100, 100), font=font)
        import io
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=70)
        return buf.getvalue()
    except ImportError:
        return b""


@app.get("/api/stream/<setting_id>/status")
def stream_status(setting_id: str) -> Any:
    """获取流状态和诊断信息"""
    with _streams_lock:
        info = _streams.get(setting_id)
    if not info:
        return jsonify({"active": False})

    holder = info["holder"]
    proc = holder.get("process")

    return jsonify({
        "active": True,
        "has_frame": holder["frame"] is not None,
        "got_first_frame": holder["got_first_frame"],
        "process_alive": proc is not None and proc.poll() is None,
        "process_returncode": proc.poll() if proc else None,
        "error": holder.get("error"),
        "ffmpeg_log": holder.get("ffmpeg_log", [])[-5:],
        "uptime": round(time.time() - info["started_at"], 1),
    })


# ── 视频源（本地摄像头 / FFmpeg 测试图案） ────────────────────────── #

_webcam_frame: bytes | None = None
_webcam_running = False
_webcam_thread: threading.Thread | None = None
_webcam_lock = threading.Lock()


def _stop_webcam():
    global _webcam_running
    _webcam_running = False


@app.route("/api/webcam/mjpeg")
def webcam_mjpeg() -> Response:
    """摄像头 MJPEG 流 — OpenCV 读取，亮度检测；太暗就自动用测试图案"""
    ok, black = _try_start_webcam(timeout=8)
    if not ok:
        # 摄像头不可用 → 用测试图案代替
        return _testcard_response("摄像头不可用，已切换测试图案")
    if black:
        # 摄像头全黑 → 用测试图案代替
        return _testcard_response("摄像头画面全黑（可能被遮挡），已切换测试图案")

    def generate():
        waited = 0
        while _webcam_running:
            frame = _webcam_frame
            if frame is not None:
                yield _mjpeg_frame(frame)
            else:
                waited += 1
                if waited > 300:
                    break
                time.sleep(0.1)

    return Response(generate(), mimetype="multipart/x-mixed-replace; boundary=frame")


def _try_start_webcam(timeout: float = 5) -> tuple[bool, bool]:
    """尝试打开摄像头（自动试索引 0~2）。返回 (可用, 是否全黑)"""
    global _webcam_running, _webcam_thread, _webcam_frame
    with _webcam_lock:
        if _webcam_running:
            return (True, False)
        _webcam_running = True
        _webcam_frame = None

    detected_black = False

    def _reader():
        nonlocal detected_black
        global _webcam_frame, _webcam_running
        try:
            import cv2
            cap = None
            for idx in (1, 0, 2):
                c = cv2.VideoCapture(idx)
                if c.isOpened():
                    ret, frame = c.read()
                    if ret and frame is not None and frame.mean() > 5:
                        cap = c
                        break
                    c.release()
            if cap is None:
                _webcam_running = False
                return

            cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 360)

            # 检查前几帧是否全黑
            black_count = 0
            for _ in range(5):
                ret, frame = cap.read()
                if ret and frame is not None:
                    b = frame.mean()
                    if b < 5:
                        black_count += 1
                time.sleep(0.1)

            if black_count >= 3:
                detected_black = True
                # 全黑也继续输出（让用户看到是黑屏）
                # 但标记已检测到，端点会切测试图案

            while _webcam_running:
                ret, frame = cap.read()
                if not ret:
                    time.sleep(0.1)
                    continue
                ret, jpeg = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 60])
                if ret:
                    _webcam_frame = jpeg.tobytes()
                time.sleep(0.03)
            cap.release()
        except Exception:
            _webcam_running = False

    _webcam_thread = threading.Thread(target=_reader, daemon=True)
    _webcam_thread.start()

    for _ in range(int(timeout / 0.2)):
        if _webcam_frame is not None:
            return (True, detected_black)
        time.sleep(0.2)
    return (_webcam_frame is not None, detected_black)


def _testcard_response(_msg: str = "") -> Response:
    """生成测试图案 MJPEG 响应"""
    result = _make_testcard_stream()
    if isinstance(result, tuple):
        return Response(result[0], status=result[1])
    return result


@app.route("/api/testcard/mjpeg")
def testcard_mjpeg() -> Response:
    """FFmpeg testsrc2 测试图案 MJPEG 流（不需要摄像头）"""
    result = _make_testcard_stream()
    if isinstance(result, tuple):
        return Response(result[0], status=result[1])
    return result


def _make_testcard_stream() -> Response | tuple[str, int]:
    """内部：启动 FFmpeg 并返回 MJPEG 流 —— 优先用本地视频文件模拟摄像头"""
    try:
        from imageio_ffmpeg import get_ffmpeg_exe
        ffmpeg_path = get_ffmpeg_exe()
    except ImportError:
        return ("FFmpeg 不可用", 503)

    # 找可用的视频文件
    import glob as _glob
    video_dirs = [
        "d:/daima/稷视智安/新建文件夹/*.mp4",
        "d:/daima/miniprogram-uploads/*.mp4",
    ]
    video_path = ""
    for pattern in video_dirs:
        files = sorted(_glob.glob(pattern))
        if files:
            video_path = files[0]
            break

    if video_path and __import__("os").path.exists(video_path):
        # 有视频文件 → 用视频文件模拟摄像头
        src = video_path
        print(f"[STREAM] 使用视频文件: {src}")
        cmd = [
            ffmpeg_path, "-re", "-stream_loop", "-1",
            "-i", src,
            "-f", "image2pipe", "-vcodec", "mjpeg",
            "-q:v", "5", "-",
        ]
    else:
        # 没有视频文件 → 用 testsrc2 测试图案
        print(f"[STREAM] 无视频文件，使用 testsrc2 测试图案")
        cmd = [
            ffmpeg_path, "-re", "-f", "lavfi",
            "-i", "testsrc2=size=640x360:rate=15",
            "-f", "image2pipe", "-vcodec", "mjpeg",
            "-q:v", "8", "-",
        ]

    try:
        proc = subprocess.Popen(
            cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=2**20,
        )
    except Exception:
        return ("启动 FFmpeg 失败", 503)

    JPEG_SOI = b"\xff\xd8"
    buf = b""
    for _ in range(10):
        if proc.poll() is not None:
            return ("FFmpeg 已退出", 503)
        chunk = proc.stdout.read(65536)
        if chunk:
            buf += chunk
            if JPEG_SOI in buf:
                break
        time.sleep(0.2)

    if JPEG_SOI not in buf:
        return ("FFmpeg 无输出", 503)

    def generate():
        local_buf = buf
        try:
            while proc.poll() is None:
                chunk = proc.stdout.read(65536)
                if not chunk:
                    break
                local_buf += chunk
                while True:
                    start = local_buf.find(JPEG_SOI)
                    if start == -1:
                        local_buf = local_buf[-2:]
                        break
                    next_start = local_buf.find(JPEG_SOI, start + 2)
                    if next_start == -1:
                        break
                    yield _mjpeg_frame(local_buf[start:next_start])
                    local_buf = local_buf[next_start:]
        finally:
            try:
                proc.terminate()
            except Exception:
                pass

    return Response(generate(), mimetype="multipart/x-mixed-replace; boundary=frame")

    return Response(
        generate(),
        mimetype="multipart/x-mixed-replace; boundary=frame",
    )


# ── AI 模型分析（对接小程序后端推理引擎） ──────────────────────────── #

# 小程序后端地址（model inference engine on port 5003）
AI_BACKEND = os.environ.get("AI_BACKEND", "http://127.0.0.1:5006")


def _call_ai_backend(path: str, data: dict | None = None, method: str = "POST") -> dict:
    """调用小程序后端的 AI 模型接口"""
    import requests as req
    try:
        url = f"{AI_BACKEND}{path}"
        if method == "POST":
            resp = req.post(url, json=data, timeout=120)
        else:
            resp = req.get(url, params=data, timeout=30)
        if not resp.ok:
            try:
                return resp.json()
            except ValueError:
                return {"error": f"分析后端返回 HTTP {resp.status_code}，请检查后端日志"}
        return resp.json()
    except req.exceptions.ConnectionError:
        return {"error": f"AI 后端未连接（{AI_BACKEND}），请先启动 miniprogram-rebuild/backend"}
    except req.exceptions.Timeout:
        return {"error": "AI 后端请求超时"}
    except Exception as e:
        return {"error": f"AI 后端调用失败: {e}"}


@app.get("/api/ai-backend/health")
def ai_backend_health() -> Any:
    """检查 AI 推理后端状态"""
    result = _call_ai_backend("/api/health", method="GET")
    return jsonify(result)


@app.get("/api/ai-backend/models")
def ai_backend_models() -> Any:
    """获取 AI 模型状态"""
    result = _call_ai_backend("/api/models", method="GET")
    return jsonify(result)


@app.post("/api/ai-backend/analyze/text")
def ai_analyze_text() -> Any:
    """文本霸凌检测 — 对接小程序后端"""
    data = request.get_json(silent=True) or {}
    content = str(data.get("content", "")).strip()
    if not content:
        return jsonify({"error": "content 是必填字段"}), 400
    result = _call_ai_backend("/api/analyze/text", {"content": content})
    return jsonify(result)


@app.post("/api/ai-backend/analyze/video-frame")
def ai_analyze_video_frame() -> Any:
    """视频帧实时分析 — 对接小程序边缘网关帧分析接口"""
    data = request.get_json(silent=True) or {}
    image_b64 = data.get("image", "")
    camera_id = data.get("cameraId", 0)
    if not image_b64:
        return jsonify({"error": "缺少 image 字段（base64 编码的帧数据）"}), 400
    result = _call_ai_backend("/api/gateway/analyze/frame", {
        "image": image_b64, "cameraId": camera_id, "ts": data.get("ts", ""),
    })
    return jsonify(result)


@app.post("/api/ai-backend/analyze/face")
def ai_analyze_face() -> Any:
    """人脸识别 — 对接小程序后端（需先上传图片到 AI 后端）"""
    data = request.get_json(silent=True) or {}
    file_name = str(data.get("fileName", "")).strip()
    if not file_name:
        return jsonify({"error": "fileName 是必填字段"}), 400
    result = _call_ai_backend("/api/analyze/face", {"fileName": file_name})
    return jsonify(result)


@app.post("/api/ai-backend/analyze/video")
def ai_analyze_video() -> Any:
    """视频暴力分析 — 对接小程序后端（异步，需先上传视频到 AI 后端）"""
    data = request.get_json(silent=True) or {}
    file_name = str(data.get("fileName", "")).strip()
    if not file_name:
        return jsonify({"error": "fileName 是必填字段"}), 400
    sync = data.get("sync", False)
    result = _call_ai_backend("/api/analyze/video", {"fileName": file_name, "sync": sync})
    return jsonify(result)


@app.get("/api/ai-backend/task/<task_id>")
def ai_task_status(task_id: str) -> Any:
    """查询 AI 异步任务进度"""
    result = _call_ai_backend(f"/api/task/{task_id}", method="GET")
    return jsonify(result)


@app.post("/api/ai-backend/upload")
def ai_upload_file() -> Any:
    """上传文件到 AI 后端（转发 multipart 表单）"""
    import requests as req
    try:
        if "file" not in request.files:
            return jsonify({"error": "请求中没有 file 字段"}), 400
        files = {"file": (request.files["file"].filename, request.files["file"].read(),
                          request.files["file"].content_type)}
        resp = req.post(f"{AI_BACKEND}/api/upload", files=files, timeout=300)
        return jsonify(resp.json())
    except req.exceptions.ConnectionError:
        return jsonify({"error": f"AI 后端未连接（{AI_BACKEND}），请先启动 miniprogram-rebuild/backend"})
    except Exception as e:
        return jsonify({"error": f"上传失败: {e}"})


# ══════════════════════════════════════════════════════════════════════ #
#  告警管理
# ══════════════════════════════════════════════════════════════════════ #


@app.get("/api/alarms")
def list_alarms() -> Any:
    level = request.args.get("level")
    status = request.args.get("status")
    alarms = alarm_store.filter(level=level, status=status)
    alarms.sort(key=lambda x: x.get("created_at", ""), reverse=True)
    return jsonify(alarms)


@app.put("/api/alarms/<alarm_id>")
def update_alarm(alarm_id: str) -> Any:
    data = request.get_json(silent=True) or {}
    action = data.get("action", "").strip()
    updated = None
    if action == "confirm":
        updated = alarm_store.confirm(alarm_id)
        _log(config.SYSTEM_USER, "告警管理", f"确认了告警 {alarm_id}")
    elif action == "resolve":
        updated = alarm_store.resolve(alarm_id)
        _log(config.SYSTEM_USER, "告警管理", f"处理了告警 {alarm_id}")
    else:
        allowed = {"status", "level", "description"}
        updates = {k: v for k, v in data.items() if k in allowed}
        if updates:
            updated = alarm_store.update(alarm_id, updates)
    if updated is None:
        return jsonify({"error": "告警不存在"}), 404
    return jsonify(updated)


# ── 告警规则 ────────────────────────────────────────────────────────── #


@app.get("/api/alarms/rules")
def list_alarm_rules() -> Any:
    return jsonify(rule_store.all())


@app.post("/api/alarms/rules")
def create_alarm_rule() -> Any:
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    device_type = str(data.get("device_type", "")).strip()
    condition = str(data.get("condition", "")).strip()
    level = str(data.get("level", "medium")).strip()
    if not name or not condition:
        return jsonify({"error": "name, condition 是必填字段"}), 400
    rule = rule_store.add_rule(name, device_type, condition, level)
    _log(config.SYSTEM_USER, "告警管理", f"添加了告警规则 {name}")
    return jsonify(rule), 201


@app.put("/api/alarms/rules/<rule_id>")
def update_alarm_rule(rule_id: str) -> Any:
    data = request.get_json(silent=True) or {}
    allowed = {"name", "device_type", "condition", "level", "enabled"}
    updates = {k: v for k, v in data.items() if k in allowed}
    updated = rule_store.update(rule_id, updates)
    if updated is None:
        return jsonify({"error": "规则不存在"}), 404
    _log(config.SYSTEM_USER, "告警管理", f"更新了告警规则 {rule_id}")
    return jsonify(updated)


@app.delete("/api/alarms/rules/<rule_id>")
def delete_alarm_rule(rule_id: str) -> Any:
    rule = rule_store.get(rule_id)
    if rule is None:
        return jsonify({"error": "规则不存在"}), 404
    rule_store.delete(rule_id)
    _log(config.SYSTEM_USER, "告警管理", f"删除了告警规则 {rule['name']}")
    return jsonify({"ok": True})


# ══════════════════════════════════════════════════════════════════════ #
#  录像查看
# ══════════════════════════════════════════════════════════════════════ #


@app.get("/api/videos")
def list_videos() -> Any:
    device_id = request.args.get("device_id")
    date_from = request.args.get("from")
    date_to = request.args.get("to")
    devices = device_store.filter(type="camera") if not device_id else device_store.filter(id=device_id)
    if not devices:
        return jsonify([])
    videos = []
    for d in devices:
        for day_offset in range(7):
            for hour in [8, 10, 14, 16, 20]:
                videos.append({
                    "id": f"VID-{d['id']}-{day_offset}-{hour}",
                    "device_id": d["id"],
                    "device_name": d["name"],
                    "location": d["location"],
                    "recorded_at": f"2026-06-{24+day_offset:02d} {hour:02d}:00:00",
                    "duration_seconds": random.randint(300, 3600),
                    "size_mb": round(random.uniform(50, 500), 1),
                    "thumbnail": None, "type": "scheduled",
                })
    if date_from:
        videos = [v for v in videos if v["recorded_at"] >= date_from]
    if date_to:
        videos = [v for v in videos if v["recorded_at"] <= date_to]
    if device_id:
        videos = [v for v in videos if v["device_id"] == device_id]
    videos.sort(key=lambda x: x["recorded_at"], reverse=True)
    return jsonify(videos)


# ══════════════════════════════════════════════════════════════════════ #
#  AI 模型管理（对接小程序后端推理引擎）
# ══════════════════════════════════════════════════════════════════════ #


@app.get("/api/ai-models")
def list_ai_models() -> Any:
    """获取 AI 模型列表（从 AI 推理后端获取真实状态）"""
    result = _call_ai_backend("/api/models", method="GET")
    if isinstance(result, dict):
        models = []
        for key, val in result.items():
            if key == "error" or val is None:
                continue
            v = val if isinstance(val, dict) else {}
            models.append({
                "key": key,
                "name": v.get("display_name", v.get("name", key)),
                "model": v.get("name", ""),
                "description": v.get("note", ""),
                "available": v.get("available", False),
                "engine": v.get("engine", "real"),
                "note": v.get("note", ""),
            })
        return jsonify(models)
    return jsonify([])


@app.post("/api/ai-models/<model_key>/test")
def test_ai_model(model_key: str) -> Any:
    """调用真实 AI 模型进行推理测试"""
    data = request.get_json(silent=True) or {}
    model_key = model_key.lower().strip()

    if model_key not in ("text", "audio", "video", "face"):
        return jsonify({"error": f"未知模型: {model_key}"}), 400

    api_map = {
        "text": "/api/analyze/text",
        "audio": "/api/analyze/audio",
        "video": "/api/analyze/video",
        "face": "/api/analyze/face",
    }

    result = _call_ai_backend(api_map[model_key], data)
    if isinstance(result, dict) and "error" not in result:
        _log(config.SYSTEM_USER, "AI模型", f"调用了{model_key}模型进行推理")
    else:
        _log(config.SYSTEM_USER, "AI模型", f"调用{model_key}模型失败")
    return jsonify(result)


# ══════════════════════════════════════════════════════════════════════ #
#  系统日志
# ══════════════════════════════════════════════════════════════════════ #


@app.get("/api/logs")
def list_logs() -> Any:
    log_type = request.args.get("type")
    page = int(request.args.get("page", 1))
    size = int(request.args.get("size", 20))
    logs = log_store.filter(type=log_type) if log_type else log_store.all()
    logs.sort(key=lambda x: x.get("time", ""), reverse=True)
    total = len(logs)
    start = (page - 1) * size
    end = start + size
    return jsonify({
        "items": logs[start:end], "total": total,
        "page": page, "size": size,
        "pages": (total + size - 1) // size if total else 0,
    })


# ══════════════════════════════════════════════════════════════════════ #
#  启动
# ══════════════════════════════════════════════════════════════════════ #

if __name__ == "__main__":
    print(f"{'='*50}")
    print(f"  稷视智安 - 物联网平台")
    print(f"  http://{config.HOST}:{config.PORT}")
    print(f"{'='*50}")
    print(f"  [数据目录] {config.DATA_DIR}")
    print(f"  [设备数量] {device_store.get_stats()['total']} 台")
    print(f"  [告警数量] {alarm_store.get_stats()['total']} 条")
    print(f"  独立运行，无需依赖其他服务")
    print(f"{'='*50}")
    app.run(host=config.HOST, port=config.PORT, debug=config.DEBUG, threaded=True)
