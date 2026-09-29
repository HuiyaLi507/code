"""文本霸凌检测模型包装器 — 深度增强 / BERT / 词典降级 三级递退"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from .base import BaseModelWrapper


class TextModelWrapper(BaseModelWrapper):
    """文本霸凌检测

    优先级: ToxiCN 模型 → BERT 本地推理 → 词典规则降级
    """

    FALLBACK_TRIGGER_WORDS = ["打你", "滚", "废物", "欺负", "霸凌", "揍你"]

    def __init__(
        self,
        name: str = "bert/ToxiCN_ex",
        model_path: Path | None = None,
        lexicon_path: Path | None = None,
        sample_path: Path | None = None,
        llm: Any = None,
    ) -> None:
        self._lexicon_path = lexicon_path
        self._sample_path = sample_path
        self._bullytest_fn = None
        self._llm = llm
        super().__init__(name, model_path or Path())

    def _init_model(self) -> None:
        # ToxiCN 模型推理（深度增强）
        if self._llm and self._llm.is_available():
            self._available = True
            self._note = "ToxiCN 模型已加载"
            return

        # 尝试 BERT 本地
        if not self.model_path.exists():
            self._available = False
            self._note = "模型目录不存在，使用词典规则降级"
            return
        try:
            model_dir = str(self.model_path)
            if model_dir not in sys.path:
                sys.path.append(model_dir)
            ckpt = list(self.model_path.glob("**/*.tar"))
            if not ckpt:
                self._available = False
                self._note = "未找到 checkpoint 权重，使用词典规则降级"
                return
            from run import bullytest  # type: ignore

            self._bullytest_fn = bullytest
            self._available = True
            self._note = f"已加载 BERT 模型，checkpoint: {ckpt[0].name}"
        except Exception as e:
            self._available = False
            self._note = f"BERT 加载失败 ({e})，使用词典规则降级"

    def predict(self, **kwargs: Any) -> dict[str, Any]:
        content = str(kwargs.get("content", "")).strip()
        if not content:
            return {"error": "content is required"}

        if self._llm and self._llm.is_available():
            return self._llm_predict(content)
        if self._available and self._bullytest_fn:
            return self._real_predict(content)
        return self._fallback_predict(content)

    def status(self) -> dict[str, Any]:
        return super().status()

    # ── LLM ─────────────────────────────────────────────────────────── #

    def _llm_predict(self, content: str) -> dict[str, Any]:
        try:
            result = self._llm.analyze_text(content)  # type: ignore
            is_risky = result.get("is_risky", False)
            risk_score = result.get("risk_score", 0)
            keywords = result.get("matchedKeywords", [])
            return {
                "model": self.name,
                "task": "text-toxic",
                "input": content,
                "result": "疑似存在霸凌迹象" if is_risky else "未检测到存在霸凌迹象",
                "riskScore": round(max(0.0, min(1.0, risk_score)), 2),
                "matchedKeywords": keywords,
                "referenceSample": None,
                "note": self._note,
            }
        except Exception:
            fallback = self._fallback_predict(content)
            fallback["note"] = f"ToxiCN 模型推理失败，使用词典规则降级"
            return fallback

    # ── BERT ────────────────────────────────────────────────────────── #

    def _real_predict(self, content: str) -> dict[str, Any]:
        assert self._bullytest_fn is not None
        try:
            result = self._bullytest_fn(content)
            return {"model": self.name, "task": "text-toxic", "result": result, "note": self._note}
        except Exception as e:
            fallback = self._fallback_predict(content)
            fallback["note"] = f"BERT 推理失败 ({e})，使用词典规则"
            return fallback

    # ── 词典降级 ────────────────────────────────────────────────────── #

    def _fallback_predict(self, content: str) -> dict[str, Any]:
        lexicon_hits = self._match_keywords(content)
        sample = self._load_sample()
        sample_hits = self._match_keywords(str(sample.get("content", "")))
        sample_toxic = int(sample.get("toxic", 0)) if sample else 0
        risk_score = min(
            0.98, 0.18 + len(lexicon_hits) * 0.18 + (0.16 if len(content) > 20 else 0) + (0.08 if sample_toxic else 0)
        )
        bullied = bool(lexicon_hits or any(w in content for w in self.FALLBACK_TRIGGER_WORDS))
        return {
            "model": self.name,
            "task": "text-toxic",
            "input": content,
            "result": "疑似存在霸凌迹象" if bullied else "未检测到存在霸凌迹象",
            "riskScore": round(risk_score if bullied else max(0.05, risk_score - 0.32), 2),
            "matchedKeywords": lexicon_hits,
            "referenceSample": {
                "content": sample.get("content", ""),
                "topic": sample.get("topic", ""),
                "toxic": sample_toxic,
                "matchedKeywords": sample_hits,
            },
            "note": self._note,
        }

    def _match_keywords(self, content: str) -> list[str]:
        if not content or not self._lexicon_path or not self._lexicon_path.exists():
            return []
        keywords: list[str] = []
        for path in sorted(self._lexicon_path.glob("*.json")):
            try:
                words = json.loads(path.read_text(encoding="utf-8"))
            except Exception:
                continue
            for word in words:
                if isinstance(word, str) and word and word in content:
                    keywords.append(word)
                    if len(keywords) >= 8:
                        return keywords
        return keywords

    def _load_sample(self) -> dict[str, Any]:
        if not self._sample_path or not self._sample_path.exists():
            return {}
        try:
            data = json.loads(self._sample_path.read_text(encoding="utf-8"))
        except Exception:
            return {}
        if isinstance(data, list) and data:
            return data[0]
        return {}
