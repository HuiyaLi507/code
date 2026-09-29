"""ModelManager — 统一管理所有模型包装器的加载、降级、推理"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from .audio_model import AudioModelWrapper
from .base import BaseModelWrapper
from .face_model import FaceModelWrapper
from .text_model import TextModelWrapper
from .violence_model import VideoModelWrapper

# 项目关键路径（由 app.py 在初始化时设置）
PROJECT_ROOT: Path | None = None
TEST_DATA_ROOT: Path | None = None


def configure(model_root: Path, test_data_root: Path | None = None) -> None:
    """供 app.py 在启动时调用，传入实际路径"""
    global PROJECT_ROOT, TEST_DATA_ROOT
    PROJECT_ROOT = model_root
    TEST_DATA_ROOT = test_data_root


class ModelManager:
    """模型管理器 — 单例模式

    用法:
        ModelManager.get_instance().predict("text", content="...")
    优先级: 深度增强 → 本地 checkpoint → 演示降级
    """

    _instance: ModelManager | None = None

    def __init__(self, llm: Any = None) -> None:
        self._llm = llm
        self._models: dict[str, BaseModelWrapper] = {}
        self._init_all()

    # ---- 单例 -------------------------------------------------------- #

    @classmethod
    def get_instance(cls, llm: Any = None) -> ModelManager:
        if cls._instance is None:
            cls._instance = cls(llm=llm)
        return cls._instance

    @classmethod
    def reset_instance(cls) -> None:
        cls._instance = None

    # ---- 初始化 ------------------------------------------------------ #

    def _init_all(self) -> None:
        root = PROJECT_ROOT or Path()
        test_data = TEST_DATA_ROOT

        # 文本 — ToxiCN
        text_path = root / "bert" / "ToxiCN_ex"
        lexicon_path = text_path / "ToxiCN" / "lexicon"
        sample_path = test_data / "toxic1.json" if test_data else None
        self._models["text"] = TextModelWrapper(
            name="bert/ToxiCN_ex",
            model_path=text_path,
            lexicon_path=lexicon_path if lexicon_path.exists() else None,
            sample_path=sample_path,
            llm=self._llm,
        )

        # 语音 — emotion2vec
        audio_path = root / "emotion2vec"
        self._models["audio"] = AudioModelWrapper(model_path=audio_path, llm=self._llm)

        # 视频 — Uni-AdaFocus
        video_path = (
            root
            / "Uni-AdaFocus"
            / "Uni-AdaFocus with Experiments on ActivityNet, FCVID and Mini-Kinetics"
        )
        self._models["video"] = VideoModelWrapper(model_path=video_path, llm=self._llm)

        # 人脸 — face-vit
        face_path = root / "face-vit"
        self._models["face"] = FaceModelWrapper(model_path=face_path, llm=self._llm)

    # ---- 公共接口 ---------------------------------------------------- #

    def predict(self, model_key: str, **kwargs: Any) -> dict[str, Any]:
        model = self._models.get(model_key)
        if model is None:
            return {"error": f"未知模型: {model_key}"}
        return model.predict(**kwargs)

    def status_all(self) -> dict[str, Any]:
        return {key: model.status() for key, model in self._models.items()}

    def get_model(self, model_key: str) -> BaseModelWrapper | None:
        return self._models.get(model_key)
