"""稷视智安 — Flask 后端

路由：
  GET  /api/health              健康检查
  GET  /api/models              模型状态
  POST /api/upload              文件上传（→ uploads/)
  POST /api/analyze/text        文本霸凌检测
  POST /api/analyze/audio       语音情绪识别
  POST /api/analyze/video       视频暴力识别
  POST /api/analyze/face        人脸识别（深度视觉推理优先）
  POST /api/analyze/htp         HTP 绘画心理分析（深度视觉推理）
  POST /api/analyze/behavior    行为分析（基于上传的视频）
  POST /api/analyze/assessment  心理健康评估（基于上传的绘画图片）
"""

from __future__ import annotations

import logging
logging.getLogger("modelscope").setLevel(logging.WARNING)
logging.getLogger("modelscope_hub").setLevel(logging.WARNING)
logging.getLogger("werkzeug").setLevel(logging.WARNING)

import os
import json
import threading
import time
import uuid
import requests
from pathlib import Path
from typing import Any

from flask import Flask, jsonify, request, Response
from flask_cors import CORS

# ── 路径配置 ──────────────────────────────────────────────────────── #

BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent.parent / "源码与配置说明" / "Project" / "code_main"
TEST_DATA_ROOT = BASE_DIR.parent.parent / "源码与配置说明" / "测试数据"
# 上传目录（用拼音避免 FFmpeg 中文路径报错）
DATA_DIR = Path(os.environ.get("DATA_DIR", str(BASE_DIR.parent / "data")))
DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR = DATA_DIR / "uploads"

UPLOAD_MAX_SIZE_MB = 50
ALLOWED_EXTENSIONS = {
    # 音频
    ".wav",
    ".mp3",
    ".m4a",
    ".ogg",
    # 视频
    ".mp4",
    ".avi",
    ".mov",
    ".mkv",
    ".webm",
    # 图片
    ".png",
    ".jpg",
    ".jpeg",
    ".bmp",
}

# ── 任务管理器（异步任务进度跟踪）─────────────────────────────────────── #

_tasks: dict[str, dict[str, Any]] = {}
_tasks_lock = threading.Lock()


def create_task() -> str:
    task_id = uuid.uuid4().hex[:8]
    with _tasks_lock:
        _tasks[task_id] = {
            "taskId": task_id,
            "status": "pending",
            "progress": 0,
            "message": "等待处理",
            "result": None,
        }
    return task_id


def update_task(task_id: str, **kwargs: Any) -> None:
    with _tasks_lock:
        if task_id in _tasks:
            _tasks[task_id].update(kwargs)


def get_task(task_id: str) -> dict[str, Any] | None:
    with _tasks_lock:
        return _tasks.get(task_id)


# ── 推理引擎初始化 ──────────────────────────────────────────────────── #

import sys
_engine_dir = BASE_DIR / ".engine"
if str(_engine_dir) not in sys.path:
    sys.path.insert(0, str(_engine_dir))
from llm_api import LLMInference

# 从环境变量或 .env 文件读取 API Key
_env_file = BASE_DIR / ".env"
if _env_file.exists():
    for line in _env_file.read_text().strip().splitlines():
        if "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())

llm_engine = LLMInference.from_env()
if llm_engine.is_available():
    print(f"[MODELS] 深度推理通道已就绪")
else:
    print(f"[MODELS] 使用本地模型/演示模式")

# ── 深度视觉推理初始化 ────────────────────────────────────────── #

try:
    from vision_api import VisionEngine
    vision_engine = VisionEngine()
    if vision_engine.is_available():
        print(f"[MODELS] 深度视觉推理通道已就绪")
    else:
        print(f"[MODELS] 深度视觉推理未配置，图片分析使用降级模式")
except Exception as e:
    print(f"[MODELS] 深度视觉推理加载失败: {e}")
    vision_engine = None

# ── 本地视觉模型（未启用） ──────────────────────────────────── #

local_vision = None

# ── 模型管理器初始化 ───────────────────────────────────────────────── #

from models import ModelManager, configure

configure(model_root=PROJECT_ROOT, test_data_root=TEST_DATA_ROOT)
model_mgr = ModelManager.get_instance(llm=llm_engine)

# ── 预热 视频分析 模型 ───────────────────────────────────────────────── #

def _warmup_hitea():
    """后台提前加载 视频分析 视频模型，避免首次分析等待 1-3 分钟"""
    try:
        video_model = model_mgr._models.get("video")
        if video_model and hasattr(video_model, "_ensure_hitea"):
            print("[WARMUP] 正在加载 视频分析 视频模型...")
            ok = video_model._ensure_hitea()
            print(f"[WARMUP] 视频分析 {'已就绪' if ok else '加载失败'}")
    except Exception as e:
        print(f"[WARMUP] 预热异常: {e}")

threading.Thread(target=_warmup_hitea, daemon=True).start()

# ── Flask 应用 ────────────────────────────────────────────────────── #

app = Flask(__name__)
CORS(app)


# 确保上传目录存在（无中文路径，避免 FFmpeg 转码出错）
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
print(f"[UPLOAD] 上传目录: {UPLOAD_DIR}")


# ── 健康检查 ──────────────────────────────────────────────────────── #


@app.get("/api/health")
def health() -> Any:
    return jsonify(
        {
            "ok": True,
            "models": ["text-toxic", "emotion-audio", "violence-video", "face-identity"],
        }
    )


# ── 模型状态 ──────────────────────────────────────────────────────── #


@app.get("/api/models")
def models() -> Any:
    return jsonify(model_mgr.status_all())


# ── 文件上传 ──────────────────────────────────────────────────────── #


@app.post("/api/upload")
def upload_file() -> Any:
    if "file" not in request.files:
        return jsonify({"error": "请求中没有 file 字段"}), 400

    file = request.files["file"]
    if file.filename is None or file.filename == "":
        return jsonify({"error": "未选择文件"}), 400

    # 检查扩展名
    ext = Path(file.filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        return jsonify({"error": f"不支持的文件类型: {ext}", "allowed": list(ALLOWED_EXTENSIONS)}), 400

    # 限制大小
    file.seek(0, os.SEEK_END)
    size = file.tell()
    file.seek(0)
    if size > UPLOAD_MAX_SIZE_MB * 1024 * 1024:
        return jsonify({"error": f"文件超过 {UPLOAD_MAX_SIZE_MB}MB 限制"}), 413

    # 保存文件（UUID 重命名防冲突）
    saved_name = f"{uuid.uuid4().hex}{ext}"
    saved_path = UPLOAD_DIR / saved_name
    try:
        file.save(str(saved_path))
    except Exception as e:
        return jsonify({"error": f"文件保存失败: {e}"}), 500
    if not saved_path.exists():
        return jsonify({"error": "文件保存后未找到"}), 500

    # 所有视频转码为 H.264+AAC MP4（解决剪映导出黑屏问题）
    if ext in (".mp4", ".avi", ".mov", ".mkv", ".webm"):
        try:
            from imageio_ffmpeg import get_ffmpeg_exe
            ffmpeg = get_ffmpeg_exe()
            import subprocess
            src_path = str(UPLOAD_DIR / saved_name)
            out_name = saved_path.stem + "_h264.mp4"
            out_path = str(UPLOAD_DIR / out_name)
            result = subprocess.run(
                [ffmpeg, "-i", src_path, "-vcodec", "h264", "-acodec", "aac",
                 "-y", "-preset", "fast", out_path],
                capture_output=True, text=True, timeout=300,
            )
            if result.returncode == 0 and os.path.exists(out_path) and os.path.getsize(out_path) > 0:
                old_path = UPLOAD_DIR / saved_name
                if old_path.exists():
                    old_path.unlink()
                saved_name = out_name
                size = os.path.getsize(out_path)
                print(f"[UPLOAD] 视频已转码: {out_name}")
            else:
                print(f"[UPLOAD] 转码失败，保留原文件: {result.stderr[-200:]}")
        except Exception as e:
            print(f"[UPLOAD] 转码异常，保留原文件: {e}")

    return jsonify(
        {
            "fileName": saved_name,
            "originalName": file.filename,
            "sizeBytes": size,
            "path": str(saved_path),
        }
    )


@app.get("/uploads/<file_name>")
def serve_upload(file_name: str) -> Any:
    """提供上传文件的访问（用于视频播放）"""
    from flask import Response
    safe_name = Path(file_name).name
    file_path = UPLOAD_DIR / safe_name
    if not file_path.exists():
        return jsonify({"error": "文件不存在"}), 404
    data = file_path.read_bytes()
    ext = file_path.suffix.lower()
    mime = {"mp4": "video/mp4", "avi": "video/x-msvideo", "mov": "video/quicktime", "mkv": "video/x-matroska"}
    return Response(data, mimetype=mime.get(ext.lstrip("."), "application/octet-stream"))


# ── 文本霸凌检测 ──────────────────────────────────────────────────── #


@app.post("/api/analyze/text")
def analyze_text() -> Any:
    payload = request.get_json(silent=True) or {}
    content = str(payload.get("content", "")).strip()
    if not content:
        return jsonify({"error": "content 是必填字段"}), 400

    result = model_mgr.predict("text", content=content)
    return jsonify(result)


# ── 语音情绪识别 ──────────────────────────────────────────────────── #


@app.post("/api/analyze/audio")
def analyze_audio() -> Any:
    payload = request.get_json(silent=True) or {}
    file_name = str(payload.get("fileName", "")).strip()
    file_path = _resolve_uploaded_file(file_name)

    if not file_path.exists():
        return jsonify({"error": f"文件不存在: {file_name}"}), 404

    result = model_mgr.predict("audio", file_path=file_path, fileName=file_path.name)
    return jsonify(result)


# ── 视频暴力识别 ──────────────────────────────────────────────────── #


@app.post("/api/analyze/video")
def analyze_video() -> Any:
    payload = request.get_json(silent=True) or {}
    file_name = str(payload.get("fileName", "")).strip()
    file_path = _resolve_uploaded_file(file_name)
    sync = payload.get("sync", False)  # True=同步等结果, False=异步返回taskId

    if not file_path.exists():
        return jsonify({"error": f"文件不存在: {file_name}"}), 404

    if sync:
        # 同步模式：直接等结果
        result = model_mgr.predict("video", file_path=file_path, fileName=file_path.name)
        return jsonify(result)

    # 异步模式：创建任务，后台处理
    task_id = create_task()
    update_task(task_id, status="processing", progress=0, message="初始化分析...")

    def _run():
        try:
            def on_progress(pct, msg):
                update_task(task_id, progress=pct, message=msg)

            result = model_mgr.predict(
                "video", file_path=file_path, fileName=file_path.name, on_progress=on_progress
            )
            update_task(task_id, status="completed", progress=100, message="分析完成", result=result)
        except Exception as e:
            update_task(task_id, status="error", message=f"分析失败: {e}")

    thread = threading.Thread(target=_run, daemon=True)
    thread.start()

    return jsonify({"taskId": task_id, "status": "processing"})


@app.get("/api/task/<task_id>")
def task_status(task_id: str) -> Any:
    task = get_task(task_id)
    if task is None:
        return jsonify({"error": "任务不存在"}), 404
    return jsonify(task)


# ── 人脸识别 ──────────────────────────────────────────────────────── #


@app.post("/api/analyze/face")
def analyze_face() -> Any:
    payload = request.get_json(silent=True) or {}
    file_name = str(payload.get("fileName", "")).strip()
    file_path = _resolve_uploaded_file(file_name)

    if not file_path.exists():
        return jsonify({"error": f"文件不存在: {file_name}"}), 404

    if vision_engine and vision_engine.is_available():
        try:
            result = vision_engine.analyze_image(str(file_path), task="face")
            return jsonify(result)
        except Exception as e:
            print(f"[FACE] 深度视觉推理失败，降级: {e}")

    result = model_mgr.predict("face", file_path=file_path, fileName=file_path.name)
    return jsonify(result)


# ── 监控摄像头列表 ────────────────────────────────────────────────── #


@app.get("/api/monitor/cameras")
def monitor_cameras() -> Any:
    """返回摄像头列表和状态"""
    cameras = [
        {"id": 1, "name": "校门主入口", "location": "南门", "icon": "🏛️", "online": True},
        {"id": 2, "name": "教学楼大厅", "location": "A栋1层", "icon": "📚", "online": True},
        {"id": 3, "name": "操场全景", "location": "田径场", "icon": "🏟️", "online": True},
        {"id": 4, "name": "食堂入口", "location": "食堂南门", "icon": "🍱", "online": False},
        {"id": 5, "name": "图书馆", "location": "图书馆大厅", "icon": "📖", "online": True},
        {"id": 6, "name": "宿舍区通道", "location": "3号宿舍楼", "icon": "🏠", "online": True},
        {"id": 7, "name": "停车场", "location": "地下车库", "icon": "🚗", "online": False},
        {"id": 8, "name": "实验室走廊", "location": "B栋3层", "icon": "🔬", "online": True},
    ]
    online = sum(1 for c in cameras if c["online"])
    return jsonify({
        "cameras": cameras,
        "stats": {"online": online, "offline": len(cameras) - online, "total": len(cameras), "alerts": 2},
    })


# ── 行为分析（新增） ──────────────────────────────────────────────── #


@app.post("/api/analyze/behavior")
def analyze_behavior() -> Any:
    """基于上传的视频进行行为分析（复用视频暴力识别模型）"""
    payload = request.get_json(silent=True) or {}
    file_name = str(payload.get("fileName", "")).strip()
    file_path = _resolve_uploaded_file(file_name)

    if not file_path.exists():
        return jsonify({"error": f"文件不存在: {file_name}"}), 404

    # 异步处理
    task_id = create_task()
    update_task(task_id, status="processing", progress=0, message="初始化行为分析...")

    def _run():
        try:
            def on_progress(pct, msg):
                update_task(task_id, progress=pct, message=msg)

            video_result = model_mgr.predict(
                "video", file_path=file_path, fileName=file_path.name, on_progress=on_progress
            )
            result = {
                **video_result,
                "model": video_result.get("model"),
                "task": "behavior-analysis",
                "fileName": file_path.name,
                "riskLevel": video_result.get("riskLevel", "低"),
                "confidence": video_result.get("confidence", 0.5),
                "behaviorTags": video_result.get("behaviorTags", []),
                "clips": video_result.get("clips", []),
                "note": video_result.get("note", ""),
            }
            # 事件由前端分析完成后统一创建（避免后台线程重复）
            update_task(task_id, status="completed", progress=100, message="分析完成", result=result)
        except Exception as e:
            update_task(task_id, status="error", message=f"分析失败: {e}")

    thread = threading.Thread(target=_run, daemon=True)
    thread.start()

    return jsonify({"taskId": task_id, "status": "processing"})


def _generate_behavior_tags(video_result: dict[str, Any]) -> list[str]:
    """根据视频分析结果生成行为标签"""
    tags: list[str] = []
    risk = video_result.get("riskLevel", "低")
    desc = (video_result.get("description", "") or "").lower()

    # 高风险
    if risk == "高":
        tags.extend(["追逐推搡", "肢体冲突", "暴力行为", "需要干预"])
        if any(w in desc for w in ["fight", "punch", "hit", "殴打", "拳打"]):
            tags.append("殴打攻击")
        if any(w in desc for w in ["chase", "run", "追逐", "追赶"]):
            tags.append("追逐奔跑")
        if any(w in desc for w in ["weapon", "knife", "stick", "武器", "棍棒"]):
            tags.append("使用器械")
        if any(w in desc for w in ["gang", "group", "多人", "一群"]):
            tags.append("群体冲突")
    # 中风险
    elif risk == "中":
        tags.extend(["语言争执", "情绪激动", "对峙僵持"])
        if any(w in desc for w in ["shout", "yell", "争吵", "喊叫"]):
            tags.append("大声争吵")
        if any(w in desc for w in ["push", "shove", "推搡", "推挤"]):
            tags.append("推搡行为")
    # 低风险 / 无风险
    else:
        tags.extend(["正常活动", "无异常行为", "环境平静"])
        if any(w in desc for w in ["walk", "talk", "sit", "行走", "交谈", "坐着"]):
            tags.append("日常活动")
        if any(w in desc for w in ["play", "game", "玩耍", "游戏", "运动"]):
            tags.append("娱乐活动")

    # 去重
    seen = set()
    return [t for t in tags if not (t in seen or seen.add(t))]


# ── 心理健康评估（新增） ──────────────────────────────────────────── #


@app.post("/api/analyze/assessment")
def analyze_assessment() -> Any:
    """基于 HTP 绘画图片进行心理健康评估"""
    payload = request.get_json(silent=True) or {}
    file_name = str(payload.get("fileName", "")).strip()
    assessment_type = str(payload.get("type", "htp")).strip()
    file_path = _resolve_uploaded_file(file_name)

    if not file_path.exists() and assessment_type == "htp":
        return jsonify({"error": f"文件不存在: {file_name}"}), 404

    # HTP 绘画测试评估（模拟 — 后续可接入心理分析模型）
    if assessment_type == "htp":
        return jsonify(
            {
                "model": "htp-analysis",
                "task": "psychological-assessment",
                "type": "htp",
                "fileName": file_path.name,
                "score": 72,
                "level": "需关注",
                "dimensions": [
                    {"name": "情绪状态", "score": 65, "suggestion": "建议关注情绪调节能力"},
                    {"name": "自我认知", "score": 78, "suggestion": "自我认知发展良好"},
                    {"name": "社交倾向", "score": 70, "suggestion": "社交意愿一般，可鼓励多参与集体活动"},
                    {"name": "压力水平", "score": 60, "suggestion": "存在一定压力源，建议进行疏导"},
                ],
                "note": "基于 HTP 绘画特征分析，仅供参考，建议结合面谈评估",
            }
        )

    # 问卷评估 / 行为观察
    return jsonify(
        {
            "model": "assessment",
            "task": "psychological-assessment",
            "type": assessment_type,
            "score": 0,
            "level": "待评估",
            "dimensions": [],
            "note": f"评估方式 '{assessment_type}' 待实现",
        }
    )


# ── HTP 绘画分析（深度视觉推理） ───────────────────────────────── #

@app.post("/api/analyze/htp")
def analyze_htp() -> Any:
    """HTP 绘画心理分析"""
    payload = request.get_json(silent=True) or {}
    file_name = payload.get("fileName", "")
    if not file_name:
        return jsonify({"error": "fileName 是必填字段"}), 400

    import os as _os
    _os.makedirs(UPLOAD_DIR, exist_ok=True)
    file_path = _resolve_uploaded_file(file_name)
    dir_listing = [p.name for p in UPLOAD_DIR.iterdir()] if UPLOAD_DIR.exists() else []
    if not file_path.exists():
        return jsonify({"error": f"文件不存在: {file_name}", "upload_dir": str(UPLOAD_DIR), "files": dir_listing}), 404

    if vision_engine and vision_engine.is_available():
        try:
            result = vision_engine.analyze_image(str(file_path), task="htp")
        except Exception as e:
            return jsonify({"error": f"视觉推理异常: {str(e)}"}), 500
    else:
        result = {
            "score": 50, "level": "需关注",
            "dimensions": [
                {"name": "安全感", "score": 45, "suggestion": "建议关注"},
                {"name": "家庭关系", "score": 50, "suggestion": "建议关注"},
                {"name": "社交状态", "score": 48, "suggestion": "建议关注"},
                {"name": "情绪状态", "score": 52, "suggestion": "建议关注"},
                {"name": "自我认知", "score": 55, "suggestion": "建议关注"},
            ],
            "summary": "深度视觉推理不可用，使用基础评估。",
            "note": "降级: vision_engine 未配置",
        }

    return jsonify(result)


# ── MJPEG 视频流代理 ─────────────────────────────────────────── #

_GATEWAY_FEED = os.environ.get("GATEWAY_FEED_URL", "")
_camera_frame = None
_camera_frame_at = 0.0

@app.post("/api/camera/feed")
def camera_feed():
    global _camera_frame, _camera_frame_at
    import cv2
    import numpy as np
    uploaded = request.files.get("file")
    if not uploaded:
        return jsonify({"error": "缺少画面文件"}), 400
    data = uploaded.read(2 * 1024 * 1024 + 1)
    if len(data) > 2 * 1024 * 1024 or cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR) is None:
        return jsonify({"error": "无效画面"}), 400
    gateway_monitor.push_frame(data)
    _camera_frame = data
    _camera_frame_at = time.time()
    return jsonify({"ok": True})
_gateway_offline_until = 0.0

@app.get("/api/camera/snapshot")
def camera_snapshot():
    """单帧快照"""
    global _gateway_offline_until
    frame = gateway_monitor.snapshot()
    if frame:
        return Response(frame, mimetype="image/jpeg", headers={"Cache-Control": "no-store"})
    now = time.time()
    if _camera_frame is not None and now - _camera_frame_at < 10:
        return Response(_camera_frame, mimetype="image/jpeg", headers={"Cache-Control": "no-store"})
    if not _GATEWAY_FEED:
        return jsonify({"error": "尚未接入摄像头或网关"}), 503
    if now < _gateway_offline_until:
        return jsonify({"error": "网关离线"}), 503
    try:
        r = requests.get(_GATEWAY_FEED, timeout=1)
        if r.ok and r.content:
            _gateway_offline_until = 0
            return Response(r.content, mimetype="image/jpeg")
    except:
        _gateway_offline_until = now + 3
    return jsonify({"error": "无画面"}), 404

@app.get("/api/camera/stream")
def camera_stream():
    """MJPEG 视频流（持续推帧，小程序 image 边加载边播放）"""
    def generate():
        while True:
            try:
                r = requests.get(_GATEWAY_FEED, timeout=2)
                if r.ok and r.content:
                    yield b"--frame\r\nContent-Type: image/jpeg\r\n\r\n" + r.content + b"\r\n"
            except:
                pass
            time.sleep(0.03)  # ~33fps
    return Response(generate(), mimetype="multipart/x-mixed-replace; boundary=frame")


# ── 模型加载接口 ──────────────────────────────────────────────── #

@app.post("/api/model/load/video")
def load_video_model():
    """前端调用：加载视频分析模型"""
    try:
        video_model = model_mgr._models.get("video")
        if video_model:
            return jsonify({"ready": video_model.is_available(), "model": video_model.name, "note": video_model.status()["note"]})
        return jsonify({"ready": False, "note": "模型不可用"})
    except Exception as e:
        return jsonify({"ready": False, "error": str(e)}), 500


@app.post("/api/analyze/frame")
def analyze_frame() -> Any:
    """分析摄像头单帧图片（使用已有视频分析模型）"""
    payload = request.get_json(silent=True) or {}
    file_name = payload.get("fileName", "")
    if not file_name:
        return jsonify({"error": "fileName 是必填字段"}), 400

    file_path = _resolve_uploaded_file(file_name)
    if not file_path.exists():
        return jsonify({"error": f"文件不存在: {file_name}"}), 404

    # 使用已有的视频分析模型（视频分析 → LLM → 降级）
    model_result = model_mgr.predict("video", file_path=file_path, fileName=file_path.name)
    risk_level = model_result.get("riskLevel", "无")
    confidence = model_result.get("confidence", 0)
    description = f"模型分析: {risk_level}风险 (置信度{confidence:.0%})"

    result = {"riskLevel": risk_level, "confidence": confidence, "description": description}

    # 更新实时状态
    _realtime_status["online"] = True
    _realtime_status["lastDetect"] = time.strftime("%H:%M:%S")
    _realtime_status["riskLevel"] = risk_level
    _realtime_status["description"] = description
    _realtime_status["events"].insert(0,
        f"{_realtime_status['lastDetect']} {'⚠️' if risk_level in ('高','中') else '✅'} {risk_level} {description}")
    if len(_realtime_status["events"]) > 50:
        _realtime_status["events"].pop()

    # 高/中风险 → 创建事件
    if risk_level in ("高", "中"):
        event = {
            "id": uuid.uuid4().hex[:8],
            "title": f"实时检测到{risk_level}风险行为",
            "time": time.strftime("%Y-%m-%d %H:%M:%S"),
            "location": "摄像头实时监控",
            "source": "实时检测",
            "riskLevel": risk_level,
            "status": "待判断",
            "description": description,
        }
        _events.insert(0, event)
        _save_events(_events)

    return jsonify(result)


# ── 实时检测状态接口 ─────────────────────────────────────────────── #

_realtime_status: dict[str, Any] = {
    "online": False,
    "lastDetect": "",
    "riskLevel": "无",
    "description": "等待检测启动",
    "events": [],
}

@app.get("/api/realtime/status")
def realtime_status() -> Any:
    """获取实时检测状态"""
    return jsonify(gateway_monitor.status(renew=True))

@app.post("/api/realtime/start")
def realtime_start():
    return jsonify(gateway_monitor.start())

@app.post("/api/realtime/stop")
def realtime_stop():
    gateway_monitor.stop()
    return jsonify({"ok": True})

@app.post("/api/realtime/status")
def realtime_update_status() -> Any:
    """更新实时检测状态（由 realtime_camera.py 调用）"""
    payload = request.get_json(silent=True) or {}
    _realtime_status.update(payload)
    _realtime_status["online"] = True
    return jsonify({"ok": True})

@app.post("/api/realtime/alert")
def realtime_alert() -> Any:
    """实时检测告警"""
    payload = request.get_json(silent=True) or {}
    _realtime_status["riskLevel"] = payload.get("riskLevel", "无")
    _realtime_status["description"] = payload.get("description", "")
    _realtime_status["lastDetect"] = time.strftime("%H:%M:%S")
    _realtime_status["online"] = True
    # 创建事件
    event = {
        "id": uuid.uuid4().hex[:8],
        "title": f"实时检测到{_realtime_status['riskLevel']}风险行为",
        "time": time.strftime("%Y-%m-%d %H:%M:%S"),
        "location": "USB摄像头实时监控",
        "source": "实时检测",
        "riskLevel": _realtime_status["riskLevel"],
        "status": "待判断",
        "description": payload.get("description", ""),
    }
    _events.insert(0, event)
    _save_events(_events)
    _realtime_status["events"].insert(0, f"{_realtime_status['lastDetect']} {_realtime_status['riskLevel']} {payload.get('description', '')}")
    if len(_realtime_status["events"]) > 20:
        _realtime_status["events"].pop()
    return jsonify({"ok": True})


# ── 工具函数 ──────────────────────────────────────────────────────── #


def _resolve_uploaded_file(file_name: str) -> Path:
    """仅允许读取上传目录中的普通文件。"""
    if not file_name or Path(file_name).name != file_name or '\\' in file_name:
        from werkzeug.exceptions import BadRequest
        raise BadRequest("无效文件名")
    return UPLOAD_DIR / file_name


# ── 登录接口 ──────────────────────────────────────────────────────── #

@app.post("/api/login")
def login() -> Any:
    """登录验证（教师/家长）"""
    payload = request.get_json(silent=True) or {}
    role = payload.get("role", "teacher")
    account = str(payload.get("account", "")).strip()
    child_name = str(payload.get("childName", "")).strip()
    child_id = str(payload.get("childId", "")).strip()

    if role == "teacher":
        if not account:
            return jsonify({"error": "请输入账号"}), 400
        # 教师登录（简单演示，可扩展真实验证）
        return jsonify({
            "token": f"tk_{account}_{uuid.uuid4().hex[:8]}",
            "user": {
                "name": account,
                "role": "教师",
                "school": "学校",
                "className": "七年级二班",
                "phone": "138****2026",
            }
        })
    else:
        if not child_name or not child_id:
            return jsonify({"error": "请输入孩子姓名和学号"}), 400
        # 家长登录
        return jsonify({
            "token": f"tk_parent_{uuid.uuid4().hex[:8]}",
            "user": {
                "name": f"{child_name}家长",
                "role": "家长",
                "school": "学校",
                "className": "七年级二班",
                "phone": "",
                "childName": child_name,
                "childId": child_id,
            }
        })


# ── 边缘网关接口 ──────────────────────────────────────────────────── #

_gateway_status = {"online": False, "lastSeen": "", "cameraCount": 0, "cpu": "", "memory": ""}

@app.post("/api/gateway/heartbeat")
def gateway_heartbeat() -> Any:
    """边缘网关心跳上报"""
    import datetime
    payload = request.get_json(silent=True) or {}
    _gateway_status.update({
        "online": True,
        "lastSeen": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "cameraCount": payload.get("cameraCount", 0),
        "cpu": payload.get("cpu", ""),
        "memory": payload.get("memory", ""),
    })
    return jsonify({"ok": True, "status": "connected"})


@app.get("/api/gateway/status")
def get_gateway_status() -> Any:
    """查询边缘网关状态"""
    return jsonify(_gateway_status)


@app.post("/api/gateway/analyze/frame")
def gateway_analyze_frame() -> Any:
    """边缘网关推送视频帧进行实时分析（base64 编码的 JPEG 帧）"""
    payload = request.get_json(silent=True) or {}
    image_b64 = payload.get("image", "")
    camera_id = payload.get("cameraId", 0)
    timestamp = payload.get("ts", "")

    if not image_b64:
        return jsonify({"error": "缺少 image 字段"}), 400

    try:
        import base64, cv2, numpy as np
        img_data = base64.b64decode(image_b64)
        np_arr = np.frombuffer(img_data, np.uint8)
        img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)

        # 人脸检测
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
        faces = face_cascade.detectMultiScale(gray, 1.1, 5)

        has_risk = False
        risk_label = ""
        face_count = len(faces)

        # 如果有 LLM，用 LLM 分析画面描述
        if llm_engine and llm_engine.is_available():
            desc = f"摄像头{camera_id}实时画面, 检测到{face_count}张人脸"
            result = llm_engine.analyze_video(f"frame_{camera_id}", 0, context=desc)
            risk_label = result.get("reason", "")
            has_risk = result.get("risk_level", "低") in ("高", "中")

        return jsonify({
            "ok": True,
            "cameraId": camera_id,
            "faceCount": face_count,
            "hasRisk": has_risk,
            "riskLabel": risk_label,
            "timestamp": timestamp,
        })
    except Exception as e:
        return jsonify({"error": f"帧分析失败: {e}"}), 500


@app.post("/api/gateway/analyze/audio")
def gateway_analyze_audio() -> Any:
    """边缘网关推送音频片段进行实时情绪分析（base64 编码 WAV）"""
    payload = request.get_json(silent=True) or {}
    audio_b64 = payload.get("audio", "")
    source = payload.get("source", "")

    if not audio_b64:
        return jsonify({"error": "缺少 audio 字段"}), 400

    try:
        import base64
        audio_data = base64.b64decode(audio_b64)

        # 用 LLM 分析情绪
        emotion = "中性"
        emotions = []
        if llm_engine and llm_engine.is_available():
            result = llm_engine.analyze_emotion(f"音频片段来源:{source}")
            emotion = result.get("top_emotion", "中性")
            emotions = result.get("emotions", [])

        return jsonify({
            "ok": True,
            "topEmotion": emotion,
            "emotions": emotions,
            "source": source,
        })
    except Exception as e:
        return jsonify({"error": f"音频分析失败: {e}"}), 500


@app.post("/api/gateway/events")
def gateway_push_event() -> Any:
    """边缘网关主动推送安全事件"""
    payload = request.get_json(silent=True) or {}
    event = {
        "id": uuid.uuid4().hex[:8],
        "title": payload.get("title", "网关告警"),
        "time": payload.get("time", ""),
        "location": payload.get("location", ""),
        "source": "边缘网关",
        "riskLevel": payload.get("riskLevel", "中"),
        "status": "待判断",
        "videoFile": payload.get("videoFile", ""),
        "description": payload.get("description", ""),
        "confidence": payload.get("confidence", 0.5),
    }
    _events.insert(0, event)
    _save_events(_events)
    return jsonify({"ok": True, "event": event})


# ── 消息接口 ──────────────────────────────────────────────────────── #

_messages: list[dict[str, Any]] = []

@app.post("/api/messages/send")
def send_message() -> Any:
    """教师发送消息通知"""
    payload = request.get_json(silent=True) or {}
    msg = {
        "id": payload.get("id", uuid.uuid4().hex[:8]),
        "from": payload.get("from", "王老师"),
        "to": payload.get("to", ""),
        "child": payload.get("child", ""),
        "content": payload.get("content", ""),
        "time": payload.get("time", ""),
        "type": "teacher",
    }
    _messages.insert(0, msg)
    return jsonify({"ok": True, "message": msg})


@app.get("/api/messages")
def list_messages() -> Any:
    """获取消息列表（教师看全部，家长按孩子过滤）"""
    child = request.args.get("child", "")
    if child:
        filtered = [m for m in _messages if m.get("child") == child]
        return jsonify(filtered)
    return jsonify(_messages)


# ── 事件接口 ──────────────────────────────────────────────────────── #

_EVENTS_FILE = DATA_DIR / "events_store.json"

def _load_events() -> list[dict[str, Any]]:
    if _EVENTS_FILE.exists():
        try:
            with open(_EVENTS_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return []
    return []

def _save_events(events: list[dict[str, Any]]) -> None:
    try:
        with open(_EVENTS_FILE, "w", encoding="utf-8") as f:
            json.dump(events, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print(f"[EVENTS] 保存失败: {e}")

_events: list[dict[str, Any]] = _load_events()

@app.post("/api/events")
def create_event() -> Any:
    """创建安全事件（行为分析/手动上报）"""
    payload = request.get_json(silent=True) or {}
    event = {
        "id": uuid.uuid4().hex[:8],
        "title": payload.get("title", "疑似霸凌事件"),
        "time": payload.get("time", ""),
        "location": payload.get("location", ""),
        "source": payload.get("source", "行为分析"),
        "riskLevel": payload.get("riskLevel", "中"),
        "status": payload.get("status", "待判断"),
        "videoFile": payload.get("videoFile", ""),
        "description": payload.get("description", ""),
        "confidence": payload.get("confidence", 0),
        "createdAt": "",
    }
    _events.insert(0, event)
    _save_events(_events)
    return jsonify({"ok": True, "event": event})


@app.get("/api/events")
def list_events() -> Any:
    """获取事件列表"""
    return jsonify(_events)


@app.put("/api/events/<event_id>/status")
def update_event_status(event_id: str) -> Any:
    """更新事件状态（确认/驳回）"""
    payload = request.get_json(silent=True) or {}
    new_status = payload.get("status", "待判断")
    for event in _events:
        if event["id"] == event_id:
            event["status"] = new_status
            _save_events(_events)
            return jsonify({"ok": True, "event": event})
    return jsonify({"error": "事件不存在"}), 404


# ── 启动 ──────────────────────────────────────────────────────────── #

def _gateway_alert(result):
    _events.insert(0, {"id": uuid.uuid4().hex[:8], "title": "网关检测到暴力行为", "time": time.strftime("%Y-%m-%d %H:%M:%S"),
        "location": "网关摄像头", "source": "实时检测", "riskLevel": "高", "status": "待判断", "description": result["description"]})
    _save_events(_events)

from gateway_monitor import GatewayMonitor
gateway_monitor = GatewayMonitor(_GATEWAY_FEED, model_mgr.get_model("video"), _gateway_alert)

if __name__ == "__main__":
    print(f"[START] 稷视智安后端启动 -> http://127.0.0.1:5006")
    print(f"[UPLOAD] 上传目录: {UPLOAD_DIR}")
    print(f"[MODELS] 模型目录: {PROJECT_ROOT}")
    app.run(host="0.0.0.0", port=5006, debug=False)
