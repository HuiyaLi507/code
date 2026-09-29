"""模型包装器基类 — 所有模型包装器继承此类"""

from __future__ import annotations

from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any


class BaseModelWrapper(ABC):
    """模型包装器抽象基类

    每个模型包装器负责：
    1. 扫描模型目录，查找 checkpoint 权重文件
    2. 尝试加载真实模型（有权重时）
    3. 提供统一的 predict() 接口
    4. 返回状态信息供 /api/models 使用
    """

    def __init__(self, name: str, model_path: Path, display_name: str = "") -> None:
        self.name = name
        self.model_path = model_path
        self.display_name = display_name or name
        self._available = False
        self._checkpoint_paths = self._find_checkpoints()
        self._note = ""
        self._init_model()

    # ------------------------------------------------------------------ #
    #  子类需实现的抽象方法
    # ------------------------------------------------------------------ #

    @abstractmethod
    def _init_model(self) -> None:
        """初始化模型：尝试加载 checkpoint，设置 _available 和 _note"""
        ...

    @abstractmethod
    def predict(self, **kwargs: Any) -> dict[str, Any]:
        """执行推理，返回结果字典（结构因模型而异）"""
        ...

    # ------------------------------------------------------------------ #
    #  公共方法
    # ------------------------------------------------------------------ #

    def status(self) -> dict[str, Any]:
        return {
            "name": self.display_name,
            "engine": self.name,
            "available": self._available,
            "checkpoint_count": len(self._checkpoint_paths),
            "checkpoint_files": [p.name for p in self._checkpoint_paths],
            "path": str(self.model_path),
            "note": self._note,
        }

    def is_available(self) -> bool:
        return self._available

    # ------------------------------------------------------------------ #
    #  内部工具
    # ------------------------------------------------------------------ #

    def _find_checkpoints(self, patterns: tuple[str, ...] | None = None) -> list[Path]:
        """在模型目录下递归查找 checkpoint 文件"""
        patterns = patterns or ("**/*.pth", "**/*.tar", "**/*.pt", "**/*.ckpt", "**/*.bin")
        found: list[Path] = []
        if not self.model_path.exists():
            return found
        for pattern in patterns:
            found.extend(self.model_path.glob(pattern))
        return found
