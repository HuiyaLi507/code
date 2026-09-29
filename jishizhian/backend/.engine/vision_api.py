"""深度视觉推理引擎 — 图片分析（HTP绘画 / 嫌疑人识别）

使用大模型视觉理解能力分析图片内容。
配置 VISION_API_KEY 环境变量后自动启用。

用法:
    from vision_api import VisionEngine
    ve = VisionEngine(api_key="sk-xxx")
    if ve.is_available():
        result = ve.analyze_image("path/to/image.jpg", task="htp")
"""

from __future__ import annotations

import base64
import json
import os
import re
from io import BytesIO
from pathlib import Path
from typing import Any

from openai import OpenAI


class VisionEngine:
    """深度视觉推理引擎"""

    BASE_URL = "https://api.moonshot.cn/v1"
    VISION_MODEL = "kimi-k2.7-code-highspeed"

    PROMPTS = {
        "htp": """快速分析这张房树人绘画，按以下JSON格式返回：
{
    "score": 0-100,
    "dimensions": [
        {"name":"安全感","score":0-100,"suggestion":"建议"},
        {"name":"家庭关系","score":0-100,"suggestion":"建议"},
        {"name":"社交状态","score":0-100,"suggestion":"建议"},
        {"name":"情绪状态","score":0-100,"suggestion":"建议"},
        {"name":"自我认知","score":0-100,"suggestion":"建议"}
    ],
    "summary": "结论",
    "details": {
        "overall": {"title":"一、整体画面特征","items":["特征"]},
        "house": {"title":"二、房屋部分","items":["分析"]},
        "tree": {"title":"三、树木部分","items":["分析"]},
        "figure": {"title":"四、人物部分","items":["分析"]},
        "suggestion": {"title":"五、综合参考建议","items":["建议"]}
    }
}""",

        "face": """你是一位校园安全分析专家，擅长通过面部特征分析判断人员风险。
请分析这张图片中的人物面部特征，从以下角度评估：

1. 面部表情特征（紧张/自然/回避等）
2. 是否佩戴遮挡物（口罩/帽子/墨镜等）
3. 整体风险判断
4. 人员识别建议

请以JSON格式返回：
{
    "isSuspect": true/false,
    "matchScore": 匹配度(0-1),
    "riskLevel": "高/中/低/无",
    "description": "详细分析描述",
    "features": ["面部特征1", "面部特征2"]
}""",

        "frame": """你是一位校园安全监控分析专家。请分析这张监控摄像头拍摄的图片，判断是否存在校园霸凌行为。

请从以下方面判断：
1. 是否有推搡、拉扯、踢打等肢体冲突
2. 是否有多人围堵一人
3. 是否有人倒地或被压制
4. 是否有抢夺物品行为
5. 整体场景是否紧张/异常

请以JSON格式返回：
{
    "riskLevel": "高/中/低/无",
    "confidence": 置信度0-1,
    "description": "简要分析描述"
}

注意：没有异常时返回"无"，不要过度解读正常的学生互动。""",
    }

    def __init__(
        self,
        api_key: str = "",
        base_url: str = "",
        model: str = "",
    ) -> None:
        self.api_key = api_key or os.environ.get("MOONSHOT_API_KEY") or os.environ.get("VISION_API_KEY") or os.environ.get("KIMI_API_KEY", "")
        self.base_url = base_url or os.environ.get("VISION_BASE_URL", self.BASE_URL)
        self.model = model or os.environ.get("VISION_MODEL", self.VISION_MODEL)
        self._client: OpenAI | None = None
        self._available = bool(self.api_key)
        if self._available:
            try:
                self._client = OpenAI(api_key=self.api_key, base_url=self.base_url)
            except Exception:
                self._available = False

    def is_available(self) -> bool:
        return self._available

    def analyze_image(self, image_path: str | Path, task: str = "htp") -> dict[str, Any]:
        path = Path(image_path)
        if not path.exists():
            return self._fallback(task, f"图片不存在: {image_path}")
        if not self._available or not self._client:
            return self._fallback(task, "深度视觉推理未配置")

        image_data = self._encode_image(path)
        if not image_data:
            return self._fallback(task, "图片读取失败")

        # 第一轮：完整 JSON 格式
        result = self._call_api(image_data, self._get_ext(path), self.PROMPTS.get(task, ""), task)
        if result.get("_parsed"):
            del result["_parsed"]
            return result

        # 第二轮：简化提示，只要关键数据
        simple_prompt = (
            "请直接输出JSON，不要用markdown包裹：\n"
            if task == "htp"
            else "请直接输出JSON，不要用markdown包裹：\n"
        )
        simple_prompt += (
            '{"score":0-100,"level":"正常/需关注/预警","summary":"一句话结论","dimensions":[{"name":"维度名","score":0-100,"suggestion":"建议"}]}'
            if task == "htp"
            else '{"isSuspect":false,"riskLevel":"低","description":"一句话分析"}'
        )
        result2 = self._call_api(image_data, self._get_ext(path), simple_prompt, task)
        if result2.get("_parsed"):
            del result2["_parsed"]
            return result2

        # 第三轮：只要有分数就返回，文本也保留
        raw = result.get("_raw") or result2.get("_raw") or ""
        return self._extract_from_text(raw, task)

    def _call_api(self, image_data: str, ext: str, prompt: str, task: str) -> dict[str, Any]:
        """调用视觉模型"""
        try:
            response = self._client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": "你是 Kimi。"},
                    {
                        "role": "user",
                        "content": [
                            {"type": "image_url", "image_url": {"url": f"data:image/{ext};base64,{image_data}"}},
                            {"type": "text", "text": prompt},
                        ],
                    },
                ],
                temperature=1.0, max_tokens=4096,
            )
            msg = response.choices[0].message
            content = msg.content or ""
            # 推理模型可能把答案放在 reasoning_content 里
            if not content and hasattr(msg, "reasoning_content"):
                content = msg.reasoning_content or ""
            result = self._parse_json(content, task)
            result["_raw"] = content
            # 判断是否真正解析成功（fallback 有 note 字段）
            result["_parsed"] = "note" not in result
            return result
        except Exception as e:
            err = str(e)
            print(f"[VisionEngine] API error: {err}")
            return {"_parsed": False, "_raw": err}

    def _extract_from_text(self, text: str, task: str) -> dict[str, Any]:
        """从非JSON文本中尽可能提取数据"""
        scores = re.findall(r'(\d{1,3})\s*分', text)
        if task == "htp":
            result = {
                "score": int(scores[0]) if scores else 50,
                "level": "需关注",
                "summary": text[:200],
                "dimensions": [],
                "details": {},
            }
            for level_word in ["重度", "预警", "需关注", "轻度", "正常", "良好"]:
                if level_word in text:
                    result["level"] = level_word
                    break
            return result
        else:
            risk = "低"
            for r in ["高", "中"]:
                if r in text:
                    risk = r
                    break
            return {
                "isSuspect": "可疑" in text or "嫌疑" in text,
                "riskLevel": risk,
                "description": text[:300],
                "features": [],
            }

    def _encode_image(self, path: Path) -> str | None:
        try:
            # 压缩图片：最长边不超过 1024px，减小传输大小
            from PIL import Image
            img = Image.open(path)
            w, h = img.size
            if max(w, h) > 1024:
                ratio = 1024 / max(w, h)
                img = img.resize((int(w * ratio), int(h * ratio)), Image.LANCZOS)
            buf = BytesIO()
            ext = self._get_ext(path)
            save_format = "JPEG" if ext in ("jpg", "jpeg") else "PNG"
            img.save(buf, format=save_format, quality=85)
            return base64.b64encode(buf.getvalue()).decode("utf-8")
        except ImportError:
            # 没有 PIL 时直接读原图
            with open(path, "rb") as f:
                return base64.b64encode(f.read()).decode("utf-8")
        except Exception:
            return None

    def _get_ext(self, path: Path) -> str:
        ext = path.suffix.lower().lstrip(".")
        return ext if ext in ("png", "jpg", "jpeg", "gif", "webp") else "jpeg"

    def _parse_json(self, content: str, task: str) -> dict[str, Any]:
        content = content.strip()
        if content.startswith("```"):
            lines = content.split("\n")
            content = "\n".join(lines[1:-1]) if len(lines) > 2 else lines[-1]
            content = content.strip()
        try:
            return json.loads(content)
        except json.JSONDecodeError:
            pass
        m = re.search(r"\{.*\}", content, re.DOTALL)
        if m:
            try:
                return json.loads(m.group())
            except json.JSONDecodeError:
                pass
        return self._fallback(task, "JSON解析失败: " + content[:200])

    def _fallback(self, task: str, reason: str = "") -> dict[str, Any]:
        if task == "htp":
            return {
                "score": 50, "level": "需关注",
                "dimensions": [
                    {"name": "安全感", "score": 45, "suggestion": "建议关注"},
                    {"name": "家庭关系", "score": 50, "suggestion": "建议关注"},
                    {"name": "社交状态", "score": 48, "suggestion": "建议关注"},
                    {"name": "情绪状态", "score": 52, "suggestion": "建议关注"},
                    {"name": "自我认知", "score": 55, "suggestion": "建议关注"},
                ],
                "summary": f"（基础分析）{reason}",
                "details": {"overall": {"title": "分析说明", "items": [f"深度视觉推理不可用：{reason}"]}},
                "note": f"降级: {reason}",
            }
        return {
            "isSuspect": False, "matchScore": 0.0, "riskLevel": "低",
            "description": f"深度视觉推理不可用（{reason}），使用基础分析",
            "features": [], "note": f"降级: {reason}",
        }
