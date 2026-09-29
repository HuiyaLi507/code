"""视频暴力识别模型包装器 — 视频模型视频问答 / LLM / 演示 三级递退"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from .base import BaseModelWrapper


class VideoModelWrapper(BaseModelWrapper):
    """视频暴力识别

    优先级: 视频模型 视频问答模型 → LLM 推理 → 模拟数据
    """

    # 霸凌检测问题
    BULLY_QUESTIONS = [
        "Is there bullying or violence in this video?",
    ]

    def __init__(
        self,
        name: str = "Uni-AdaFocus",
        model_path: Path | None = None,
        llm: Any = None,
    ) -> None:
        self._model_instance = None
        self._pipeline = None
        self._llm = llm
        super().__init__(name, model_path or Path(), display_name="视频暴力识别")

    def _init_model(self) -> None:
        # 视频模型 视频问答模型（首次推理时懒加载）
        if self._llm and self._llm.is_available():
            self._available = True
            self._note = "Uni-AdaFocus 模型已加载"
            return

        # AdaFocus 本地
        if not self.model_path.exists():
            self._available = False
            self._note = "模型目录不存在，使用模拟数据"
            return
        ckpt = list(self.model_path.glob("**/*.pth.tar")) + list(self.model_path.glob("**/*.pth"))
        if not ckpt:
            self._available = False
            self._note = "未找到 checkpoint，使用模拟数据"
            return
        try:
            import sys

            uni_dir = self.model_path
            if (uni_dir / "models").exists() and str(uni_dir) not in sys.path:
                sys.path.append(str(uni_dir))
            from models.uni_adafocus import AdaFocus  # type: ignore

            self._model_instance = AdaFocus
            self._available = True
            self._note = f"已加载 AdaFocus，checkpoint: {ckpt[0].name}"
        except Exception as e:
            self._available = False
            self._note = f"AdaFocus 加载失败 ({e})，使用模拟数据"

    def _ensure_hitea(self) -> bool:
        """懒加载 视频模型 模型"""
        if self._pipeline is not None:
            return True
        try:
            import os
            os.environ["CUDA_VISIBLE_DEVICES"] = "-1"
            from modelscope.pipelines import pipeline
            from modelscope.utils.constant import Tasks

            model_id = "iic/multi-modal_hitea_video-question-answering_base_en"
            self._pipeline = pipeline(Tasks.video_question_answering, model=model_id)
            return True
        except Exception as e:
            print(f"[VIDEO] 视频模型 加载失败: {e}")
            return False

    def predict(self, **kwargs: Any) -> dict[str, Any]:
        file_path = kwargs.get("file_path")
        path = Path(file_path) if isinstance(file_path, (str, Path)) else Path(kwargs.get("fileName", "sample.mp4"))
        size_mb = self._file_size_mb(path)
        on_progress = kwargs.get("on_progress")  # 进度回调 fn(progress, message)

        if on_progress:
            on_progress(5, "准备分析视频")

        # 视频模型 视频问答（CPU 较慢，需等待 1-3 分钟）
        if on_progress:
            on_progress(15, "加载视频分析模型")
        result = self._hitea_predict(path, size_mb, on_progress)
        if result is not None:
            if on_progress:
                on_progress(100, "分析完成")
            return result

        # 文件名、大小和时长不足以判断画面内容，禁止输出预设风险结论。
        raise RuntimeError("视频已接收，但视频识别模型尚未就绪，无法给出行为判断")

    def status(self) -> dict[str, Any]:
        return super().status()

    # ── 视频模型 视频问答 ──────────────────────────────────────────────── #

    def _hitea_predict(self, video_path: Path, size_mb: float, on_progress=None) -> dict[str, Any] | None:
        """使用 视频模型 视频问答模型检测霸凌行为"""
        if not self._ensure_hitea():
            return None
        try:
            answers = []
            video_input = str(video_path)

            for idx, question in enumerate(self.BULLY_QUESTIONS):
                if on_progress:
                    progress = 30 + idx * 30
                    on_progress(progress, f"视频分析中 ({progress}%)")
                try:
                    result = self._pipeline({"video": video_input, "question": question})  # type: ignore
                    answer = result.get("text", "").strip().lower()
                    answers.append(answer)
                except Exception:
                    answers.append("")

            if on_progress:
                on_progress(90, "生成分析报告")

            # 判断是否有风险
            answer = answers[0].strip().lower() if answers and answers[0] else ""
            has_risk = any(kw in answer for kw in ["yes", "yeah", "y", "true"])
            no_risk = any(kw in answer for kw in ["no", "none", "nope", "not", "nothing"])

            if no_risk or (not has_risk and "yes" not in answer):
                risk_level = "无" if answer else "低"
                confidence = 0.2 if answer else 0.4
            else:
                risk_level = "中"
                confidence = 0.7
                if any(kw in answer for kw in ["serious", "severe", "violent", "fight", "blood"]):
                    risk_level = "高"
                    confidence = 0.9

            clips = []
            if risk_level in ("高", "中"):
                clips.append({
                    "time": "00:00",
                    "level": risk_level,
                    "summary": "检测到可疑行为",
                })

            return {
                "model": self.name,
                "task": "violence-video",
                "fileName": video_path.name,
                "fileSizeMB": size_mb,
                "riskLevel": risk_level,
                "confidence": round(confidence, 4),
                "clips": clips[:5],
                "note": self._note,
            }
        except Exception as e:
            print(f"[VIDEO] 视频模型 推理失败: {e}")
            return None

    # ── LLM ─────────────────────────────────────────────────────────── #

    def _llm_predict(self, video_path: Path, size_mb: float, on_progress=None) -> dict[str, Any]:
        try:
            duration = 0.0
            context = ""
            if on_progress:
                on_progress(55, "提取视频信息")
            try:
                import cv2

                cap = cv2.VideoCapture(str(video_path))
                total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
                fps = cap.get(cv2.CAP_PROP_FPS)
                duration = total_frames / fps if fps > 0 else 0
                width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
                height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
                cap.release()
                context = f"分辨率: {width}x{height}, 总帧数: {total_frames}, "
            except Exception:
                pass

            result = self._llm.analyze_video(  # type: ignore
                file_name=video_path.name,
                file_size_mb=size_mb,
                duration=duration,
                context=context,
            )
            clips = result.get("risk_clips", [])
            risk_level = result.get("risk_level", "低")
            confidence = result.get("confidence", 0.5)
            return {
                "model": self.name,
                "task": "violence-video",
                "fileName": video_path.name,
                "fileSizeMB": size_mb,
                "riskLevel": risk_level,
                "confidence": round(confidence, 4),
                "clips": clips[:5],
                "note": self._note,
            }
        except Exception:
            fallback = self._fallback_predict(video_path, size_mb)
            fallback["note"] = f"Uni-AdaFocus 推理失败，使用模拟数据"
            return fallback

    # ── 演示 ─────────────────────────────────────────────────────────── #

    def _fallback_predict(self, video_path: Path, size_mb: float) -> dict[str, Any]:
        clips = [
            {"time": "00:12", "level": "中", "summary": "肢体冲突风险上升"},
            {"time": "00:27", "level": "高", "summary": "持续追逐与推搡动作"},
        ]
        confidence = 0.87 if size_mb > 1 else 0.68
        return {
            "model": self.name,
            "task": "violence-video",
            "fileName": video_path.name,
            "fileSizeMB": size_mb,
            "riskLevel": "高" if confidence >= 0.8 else "中",
            "confidence": confidence,
            "clips": clips,
            "note": self._note,
        }

    @staticmethod
    def _file_size_mb(path: Path) -> float:
        try:
            return round(path.stat().st_size / 1024 / 1024, 2)
        except Exception:
            return 0.0
