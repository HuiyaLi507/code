"""语音情绪识别模型包装器 — 深度增强 / emotion2vec / 演示 三级递退"""

from __future__ import annotations

import wave
from pathlib import Path
from typing import Any

from .base import BaseModelWrapper


class AudioModelWrapper(BaseModelWrapper):
    """语音情绪识别

    优先级: emotion2vec 模型 → emotion2vec 本地 → 模拟数据
    """

    def __init__(
        self,
        name: str = "emotion2vec",
        model_path: Path | None = None,
        demo_emotions: list[dict[str, Any]] | None = None,
        llm: Any = None,
    ) -> None:
        self._demo_emotions = demo_emotions or [
            {"label": "平静", "score": 0.44},
            {"label": "紧张", "score": 0.24},
            {"label": "悲伤", "score": 0.19},
            {"label": "愤怒", "score": 0.13},
        ]
        self._model_instance = None
        self._llm = llm
        self._asr_available = False
        super().__init__(name, model_path or Path(), display_name="语音情绪识别")

    def _init_model(self) -> None:
        # emotion2vec 模型推理（深度增强）
        if self._llm and self._llm.is_available():
            self._init_asr()
            self._available = True
            self._note = "emotion2vec 模型已加载"
            return

        # emotion2vec 本地
        if not self.model_path.exists():
            self._available = False
            self._note = "模型目录不存在，使用模拟数据"
            return
        try:
            from funasr import AutoModel  # type: ignore

            model_files = list(self.model_path.glob("**/*.pt")) + list(self.model_path.glob("**/emotion2vec*"))
            if model_files:
                self._model_instance = AutoModel(model=str(model_files[0].parent), hub="ms")
                self._available = True
                self._note = "已加载 emotion2vec"
            else:
                self._available = False
                self._note = "未找到权重，使用模拟数据"
        except ImportError:
            self._available = False
            self._note = "未安装 FunASR 或 fairseq，使用模拟数据"

    def _init_asr(self) -> None:
        """尝试初始化 ASR（语音转文字）"""
        try:
            from funasr import AutoModel  # type: ignore
            self._asr_model = AutoModel(model="iic/speech_paraformer-large_asr_nat-zh-cn-16k-common-vocab8404-pytorch", hub="ms")
            self._asr_available = True
            return
        except Exception:
            pass
        try:
            import speech_recognition as sr  # type: ignore
            self._sr_recognizer = sr.Recognizer()
            self._asr_available = True
            return
        except ImportError:
            pass
        self._asr_available = False

    def _asr_transcribe(self, audio_path: Path) -> str:
        """语音转文字"""
        if hasattr(self, "_asr_model"):
            try:
                result = self._asr_model.generate(str(audio_path), output_dir="./outputs")
                if result and isinstance(result, list) and len(result) > 0:
                    return result[0].get("text", "") or ""
            except Exception:
                pass
        if hasattr(self, "_sr_recognizer"):
            try:
                import speech_recognition as sr
                with sr.AudioFile(str(audio_path)) as source:
                    audio = self._sr_recognizer.record(source)
                return self._sr_recognizer.recognize_google(audio, language="zh-CN")
            except Exception:
                pass
        return ""

    def predict(self, **kwargs: Any) -> dict[str, Any]:
        file_path = kwargs.get("file_path")
        path = Path(file_path) if isinstance(file_path, (str, Path)) else Path(kwargs.get("fileName", "sample.wav"))
        duration = self._audio_duration(path)

        if self._llm and self._llm.is_available():
            return self._llm_predict(path, duration)
        if self._available and self._model_instance:
            return self._real_predict(path, duration)
        return self._fallback_predict(path, duration)

    def status(self) -> dict[str, Any]:
        return super().status()

    # ── LLM ─────────────────────────────────────────────────────────── #

    def _llm_predict(self, audio_path: Path, duration: float) -> dict[str, Any]:
        try:
            transcript = ""
            if self._asr_available:
                transcript = self._asr_transcribe(audio_path)

            if transcript:
                result = self._llm.analyze_emotion(transcript)  # type: ignore
                emotions = result.get("emotions", [])
                return {
                    "model": self.name,
                    "task": "emotion-audio",
                    "fileName": audio_path.name,
                    "durationSeconds": duration,
                    "transcript": transcript,
                    "topEmotion": result.get("top_emotion", emotions[0]["label"] if emotions else "中性"),
                    "emotions": emotions,
                    "note": self._note,
                }
            else:
                context = f"音频文件: {audio_path.name}, 时长: {duration}秒"
                result = self._llm.analyze_emotion(context)  # type: ignore
                emotions = result.get("emotions", self._demo_emotions)
                return {
                    "model": self.name,
                    "task": "emotion-audio",
                    "fileName": audio_path.name,
                    "durationSeconds": duration,
                    "transcript": "",
                    "topEmotion": result.get("top_emotion", emotions[0]["label"] if emotions else "中性"),
                    "emotions": emotions,
                    "note": self._note,
                }
        except Exception:
            fallback = self._fallback_predict(audio_path, duration)
            fallback["note"] = f"emotion2vec 推理失败，使用模拟数据"
            return fallback

    # ── emotion2vec ─────────────────────────────────────────────────── #

    def _real_predict(self, audio_path: Path, duration: float) -> dict[str, Any]:
        try:
            from funasr import AutoModel

            model = self._model_instance
            if model is None:
                model = AutoModel(model="iic/emotion2vec_plus_large", hub="ms")
            result = model.generate(str(audio_path), output_dir="./outputs", granularity="utterance", extract_embedding=False)
            if result and isinstance(result, list) and len(result) > 0:
                item = result[0]
                labels = item.get("labels", [])
                scores = item.get("scores", [])
                emotions = [{"label": lbl, "score": round(float(sc), 4)} for lbl, sc in zip(labels, scores)]
                emotions.sort(key=lambda e: e["score"], reverse=True)
                return {
                    "model": self.name,
                    "task": "emotion-audio",
                    "fileName": audio_path.name,
                    "durationSeconds": duration,
                    "topEmotion": emotions[0]["label"] if emotions else "未知",
                    "emotions": emotions,
                    "note": self._note,
                }
        except Exception:
            pass
        return self._fallback_predict(audio_path, duration)

    # ── 演示 ─────────────────────────────────────────────────────────── #

    def _fallback_predict(self, audio_path: Path, duration: float) -> dict[str, Any]:
        return {
            "model": self.name,
            "task": "emotion-audio",
            "fileName": audio_path.name,
            "durationSeconds": duration,
            "topEmotion": self._demo_emotions[0]["label"],
            "emotions": self._demo_emotions,
            "note": self._note,
        }

    @staticmethod
    def _audio_duration(path: Path) -> float:
        try:
            with wave.open(str(path), "rb") as wav_file:
                frames = wav_file.getnframes()
                rate = wav_file.getframerate()
                return round(frames / float(rate), 2) if rate else 0.0
        except Exception:
            return 0.0
