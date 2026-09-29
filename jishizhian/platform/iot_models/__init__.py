"""物联网平台 — 数据存储层

基于 JSON 文件的简易数据管理，后续可升级为数据库。
提供设备、告警、日志的 CRUD 操作。
"""

from __future__ import annotations

import json
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any


# ── 工具函数 ────────────────────────────────────────────────────────── #


def _now() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:6].upper()}"


def _load_json(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []


def _save_json(path: Path, data: list[dict[str, Any]]) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


# ── 数据管理基类 ────────────────────────────────────────────────────── #


class JsonStore:
    """JSON 文件存储基类"""

    def __init__(self, file_path: Path) -> None:
        self._path = file_path

    def all(self) -> list[dict[str, Any]]:
        return _load_json(self._path)

    def get(self, item_id: str) -> dict[str, Any] | None:
        for item in self.all():
            if item.get("id") == item_id:
                return item
        return None

    def _save(self, items: list[dict[str, Any]]) -> None:
        _save_json(self._path, items)

    def add(self, item: dict[str, Any]) -> dict[str, Any]:
        items = self.all()
        items.append(item)
        self._save(items)
        return item

    def update(self, item_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
        items = self.all()
        for i, item in enumerate(items):
            if item.get("id") == item_id:
                items[i].update(updates)
                items[i]["updated_at"] = _now()
                self._save(items)
                return items[i]
        return None

    def delete(self, item_id: str) -> bool:
        items = self.all()
        new_items = [i for i in items if i.get("id") != item_id]
        if len(new_items) == len(items):
            return False
        self._save(new_items)
        return True

    def filter(self, **kwargs: Any) -> list[dict[str, Any]]:
        items = self.all()
        for key, value in kwargs.items():
            if value is not None and value != "":
                items = [i for i in items if i.get(key) == value]
        return items


# ── 设备管理 ────────────────────────────────────────────────────────── #


class DeviceStore(JsonStore):
    def __init__(self, file_path: Path) -> None:
        super().__init__(file_path)

    def add_device(
        self,
        name: str,
        device_type: str,
        ip: str,
        location: str,
        stream_url: str = "",
        firmware: str = "v1.0.0",
    ) -> dict[str, Any]:
        type_prefix = {"camera": "CAM", "audio": "AUD", "gateway": "GW"}
        prefix = type_prefix.get(device_type, "DEV")
        device = {
            "id": _new_id(prefix),
            "name": name,
            "type": device_type,
            "ip": ip,
            "location": location,
            "status": "online",
            "stream_url": stream_url,
            "firmware": firmware,
            "created_at": _now(),
            "updated_at": _now(),
        }
        return self.add(device)

    def get_stats(self) -> dict[str, Any]:
        devices = self.all()
        total = len(devices)
        online = sum(1 for d in devices if d.get("status") == "online")
        offline = sum(1 for d in devices if d.get("status") == "offline")
        by_type: dict[str, int] = {}
        for d in devices:
            t = d.get("type", "unknown")
            by_type[t] = by_type.get(t, 0) + 1
        return {
            "total": total,
            "online": online,
            "offline": offline,
            "online_rate": round(online / total * 100, 1) if total else 0,
            "by_type": by_type,
        }


# ── 告警管理 ────────────────────────────────────────────────────────── #


class AlarmStore(JsonStore):
    def __init__(self, file_path: Path) -> None:
        super().__init__(file_path)

    def add_alarm(
        self,
        device_id: str,
        device_name: str,
        device_type: str,
        level: str,
        alarm_type: str,
        description: str,
    ) -> dict[str, Any]:
        alarm = {
            "id": _new_id("ALM"),
            "device_id": device_id,
            "device_name": device_name,
            "device_type": device_type,
            "level": level,
            "type": alarm_type,
            "description": description,
            "status": "unconfirmed",
            "created_at": _now(),
            "resolved_at": None,
        }
        return self.add(alarm)

    def confirm(self, alarm_id: str) -> dict[str, Any] | None:
        return self.update(alarm_id, {"status": "confirmed"})

    def resolve(self, alarm_id: str) -> dict[str, Any] | None:
        return self.update(alarm_id, {"status": "resolved", "resolved_at": _now()})

    def get_stats(self) -> dict[str, Any]:
        alarms = self.all()
        return {
            "total": len(alarms),
            "unconfirmed": sum(1 for a in alarms if a.get("status") == "unconfirmed"),
            "confirmed": sum(1 for a in alarms if a.get("status") == "confirmed"),
            "resolved": sum(1 for a in alarms if a.get("status") == "resolved"),
            "high": sum(1 for a in alarms if a.get("level") == "high"),
            "medium": sum(1 for a in alarms if a.get("level") == "medium"),
            "low": sum(1 for a in alarms if a.get("level") == "low"),
        }


# ── 告警规则管理 ────────────────────────────────────────────────────── #


class AlarmRuleStore(JsonStore):
    def add_rule(
        self,
        name: str,
        device_type: str,
        condition: str,
        level: str,
    ) -> dict[str, Any]:
        rule = {
            "id": _new_id("RULE"),
            "name": name,
            "device_type": device_type,
            "condition": condition,
            "level": level,
            "enabled": True,
            "created_at": _now(),
        }
        return self.add(rule)


# ── 日志管理 ────────────────────────────────────────────────────────── #


# ── 监控设置管理 ─────────────────────────────────────────────────────── #


class MonitorStore(JsonStore):
    """监控设备连接设置存储"""

    def add_setting(
        self,
        name: str,
        ip: str,
        stream_type: str,
        port: int,
        username: str,
        password: str,
        stream_url: str = "",
    ) -> dict[str, Any]:
        setting = {
            "id": _new_id("MS"),
            "name": name,
            "ip": ip,
            "stream_type": stream_type,
            "port": port,
            "username": username,
            "password": password,
            "stream_url": stream_url,
            "status": "disconnected",
            "created_at": _now(),
            "updated_at": _now(),
        }
        return self.add(setting)


class LogStore(JsonStore):
    def add_log(
        self,
        user: str,
        action: str,
        detail: str,
        log_type: str = "operation",
    ) -> dict[str, Any]:
        log_entry = {
            "id": _new_id("LOG"),
            "time": _now(),
            "user": user,
            "action": action,
            "detail": detail,
            "type": log_type,
        }
        items = self.all()
        items.append(log_entry)
        # 只保留最近 500 条
        if len(items) > 500:
            items = items[-500:]
        self._save(items)
        return log_entry
