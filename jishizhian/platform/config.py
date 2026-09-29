"""稷视智安 — 物联网平台 配置"""

import os
from pathlib import Path

# ── 路径 ────────────────────────────────────────────────────────────── #

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.environ.get("DATA_DIR", str(BASE_DIR.parent / "data"))) / "platform"
DATA_DIR.mkdir(parents=True, exist_ok=True)
RECORDINGS_DIR = DATA_DIR.parent / "recordings"

# ── 服务器 ──────────────────────────────────────────────────────────── #

HOST = "127.0.0.1"
PORT = 5005
DEBUG = False

# ── 数据文件 ────────────────────────────────────────────────────────── #

DEVICES_FILE = DATA_DIR / "devices.json"
ALARMS_FILE = DATA_DIR / "alarms.json"
LOGS_FILE = DATA_DIR / "logs.json"
ALARM_RULES_FILE = DATA_DIR / "alarm_rules.json"
MONITOR_SETTINGS_FILE = DATA_DIR / "monitor_settings.json"

# ── 日志 ────────────────────────────────────────────────────────────── #

SYSTEM_USER = "admin"
