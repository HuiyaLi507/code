"""大语言模型推理引擎 — 基于 DeepSeek API

通过 LLM 实现文本霸凌检测、语音情绪分析、视频内容审核。
配置 DEEPSEEK_API_KEY 环境变量后自动启用。

使用方式:
    from llm_api import LLMInference
    llm = LLMInference.from_env()
    if llm.is_available():
        result = llm.analyze_text("检测内容")
"""

from __future__ import annotations

import json
import os
import re
from typing import Any

from openai import OpenAI


class LLMInference:
    """LLM 推理引擎

    使用 DeepSeek API（兼容 OpenAI 格式）进行内容分析。
    支持文本霸凌检测、情绪分析、视频风险审核。
    """

    DEEPSEEK_BASE_URL = "https://api.deepseek.com"

    def __init__(
        self,
        api_key: str = "",
        base_url: str = "",
        model: str = "deepseek-chat",
    ) -> None:
        self.api_key = api_key or os.environ.get("DEEPSEEK_API_KEY", "")
        self.base_url = base_url or os.environ.get("DEEPSEEK_BASE_URL", self.DEEPSEEK_BASE_URL)
        self.model = model or os.environ.get("DEEPSEEK_MODEL", "deepseek-chat")
        self._client: OpenAI | None = None
        self._available = bool(self.api_key)

    # ── 工厂方法 ────────────────────────────────────────────────────── #

    @classmethod
    def from_env(cls) -> LLMInference:
        """从环境变量读取凭证"""
        return cls(
            api_key=os.environ.get("DEEPSEEK_API_KEY", ""),
            base_url=os.environ.get("DEEPSEEK_BASE_URL", cls.DEEPSEEK_BASE_URL),
            model=os.environ.get("DEEPSEEK_MODEL", "deepseek-chat"),
        )

    # ── 可用性 ──────────────────────────────────────────────────────── #

    def is_available(self) -> bool:
        return self._available

    # ── 客户端 ──────────────────────────────────────────────────────── #

    @property
    def client(self) -> OpenAI:
        if self._client is None:
            self._client = OpenAI(
                api_key=self.api_key,
                base_url=f"{self.base_url}/v1",
            )
        return self._client

    # ── 通用调用 ────────────────────────────────────────────────────── #

    def _call(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.1,
        response_format: dict | None = None,
    ) -> str:
        """调用 DeepSeek API"""
        kwargs = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temperature,
        }
        if response_format:
            kwargs["response_format"] = response_format
        resp = self.client.chat.completions.create(**kwargs)
        return resp.choices[0].message.content or ""

    def _call_json(self, system_prompt: str, user_prompt: str, temperature: float = 0.1) -> dict[str, Any]:
        """调用 DeepSeek API 并解析 JSON 结果"""
        content = self._call(
            system_prompt,
            user_prompt,
            temperature=temperature,
            response_format={"type": "json_object"},
        )
        # 提取 JSON（兼容模型可能返回 markdown 包裹）
        json_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", content, re.DOTALL)
        if json_match:
            content = json_match.group(1)
        try:
            return json.loads(content)
        except json.JSONDecodeError:
            return {"error": f"LLM 返回格式异常", "raw": content}

    # ═══════════════════════════════════════════════════════════════════ #
    #  文本霸凌检测
    # ═══════════════════════════════════════════════════════════════════ #

    SYSTEM_TEXT = """You are a campus safety content auditor. Analyze whether the text contains bullying, violence, harassment, discrimination, or other harmful content.

Return a valid JSON object with these fields:
- is_risky (bool): whether harmful/toxic content is detected
- risk_score (float): risk score 0.0-1.0
- reason (str): explanation in Chinese
- matched_keywords (list[str]): matched keywords (empty list if none)

Output ONLY valid JSON, no other text."""

    def analyze_text(self, content: str) -> dict[str, Any]:
        """文本霸凌检测"""
        if not content or not content.strip():
            return {"is_risky": False, "risk_score": 0.0, "reason": "文本为空", "matchedKeywords": []}
        result = self._call_json(self.SYSTEM_TEXT, f"请分析以下文本是否包含霸凌或不良内容：\n{content}")
        return {
            "is_risky": result.get("is_risky", False),
            "risk_score": max(0.0, min(1.0, float(result.get("risk_score", 0)))),
            "reason": result.get("reason", ""),
            "matchedKeywords": result.get("matched_keywords", []),
        }

    # ═══════════════════════════════════════════════════════════════════ #
    #  情绪分析（基于文本）
    # ═══════════════════════════════════════════════════════════════════ #

    SYSTEM_EMOTION = """You are a psychological emotion analysis assistant. Analyze the emotional state expressed in the text.

Return a valid JSON object with these fields:
- top_emotion (str): dominant emotion label in Chinese, e.g. 平静, 高兴, 悲伤, 愤怒, 恐惧, 惊讶, 厌恶, 中性
- emotions (list[dict]): emotion distribution, each item has label (Chinese) and score (0.0-1.0), sorted by score descending
- explanation (str): brief analysis in Chinese

Include at least 3 emotion items. Output ONLY valid JSON."""

    def analyze_emotion(self, text: str) -> dict[str, Any]:
        """从文本分析情绪"""
        if not text or not text.strip():
            return {"top_emotion": "中性", "emotions": [{"label": "中性", "score": 1.0}], "explanation": "无文本内容"}
        result = self._call_json(self.SYSTEM_EMOTION, f"请分析以下文本体现的情绪：\n{text}")
        emotions = result.get("emotions", [])
        if not emotions:
            emotions = [{"label": "中性", "score": 1.0}]
        return {
            "top_emotion": result.get("top_emotion", emotions[0]["label"]),
            "emotions": sorted(emotions, key=lambda e: e.get("score", 0), reverse=True),
            "explanation": result.get("explanation", ""),
        }

    # ═══════════════════════════════════════════════════════════════════ #
    #  视频暴力风险审核
    # ═══════════════════════════════════════════════════════════════════ #

    SYSTEM_VIDEO = """You are a video content safety auditor. Based on the video information (file name, size, possible scene description), determine whether it contains violent, dangerous or prohibited content.

Return a valid JSON object with these fields:
- risk_level (str): "高" / "中" / "低"
- confidence (float): confidence score 0.0-1.0
- reason (str): judgment reason in Chinese
- risk_clips (list[dict]): potential risk segments, each with time, level, summary

Output ONLY valid JSON."""

    def analyze_video(self, file_name: str, file_size_mb: float, duration: float = 0, context: str = "") -> dict[str, Any]:
        """视频暴力风险审核"""
        info = f"文件名: {file_name}\n文件大小: {file_size_mb:.2f}MB\n时长: {duration:.1f}秒\n"
        if context:
            info += f"额外信息: {context}\n"
        result = self._call_json(self.SYSTEM_VIDEO, f"请根据以下视频信息判断风险等级：\n{info}")
        return {
            "risk_level": result.get("risk_level", "低"),
            "confidence": max(0.0, min(1.0, float(result.get("confidence", 0)))),
            "reason": result.get("reason", ""),
            "risk_clips": result.get("risk_clips", []),
        }

    # ═══════════════════════════════════════════════════════════════════ #
    #  人脸嫌疑分析
    # ═══════════════════════════════════════════════════════════════════ #

    SYSTEM_FACE = """You are a campus security face analysis expert. Based on facial feature data detected from surveillance images, assess whether the person appears suspicious or threatening.

Return a valid JSON object with these fields:
- isSuspect (bool): whether the person appears suspicious based on facial features
- matchScore (float): suspicion match score 0.0-1.0
- riskLevel (str): "高" / "中" / "低" / "无"
- description (str): analysis description in Chinese

Consider: facial expression tension, face proportion anomalies, presence of multiple faces, and any indicators of abnormal behavior. Output ONLY valid JSON."""

    def analyze_face(self, feature_desc: str) -> dict[str, Any]:
        """人脸嫌疑分析 — 基于面部特征数据判断风险"""
        result = self._call_json(self.SYSTEM_FACE, f"请分析以下面部特征数据：\n{feature_desc}")
        return {
            "isSuspect": result.get("isSuspect", False),
            "matchScore": max(0.0, min(1.0, float(result.get("matchScore", 0)))),
            "riskLevel": result.get("riskLevel", "无"),
            "description": result.get("description", ""),
        }
