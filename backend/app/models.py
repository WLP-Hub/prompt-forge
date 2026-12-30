from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

ProviderType = Literal["openai_compatible", "ollama", "anthropic", "gemini"]


class ModelProfileIn(BaseModel):
    id: str = Field(default="", description="留空则自动生成")
    name: str = Field(min_length=1, max_length=80)
    provider: ProviderType = "openai_compatible"
    base_url: str = Field(min_length=1, max_length=500)
    model: str = Field(min_length=1, max_length=200)
    api_key: str | None = Field(default=None, description="留空或掩码时保留原 Key")
    temperature: float = Field(default=0.3, ge=0.0, le=2.0)
    max_tokens: int = Field(default=4096, ge=256, le=32768)
    timeout: float = Field(default=120.0, ge=5.0, le=600.0)


class ModelProfileOut(BaseModel):
    id: str
    name: str
    provider: ProviderType
    base_url: str
    model: str
    api_key_masked: str
    has_api_key: bool
    temperature: float
    max_tokens: int
    timeout: float


class OptimizeRequest(BaseModel):
    text: str = Field(min_length=1, max_length=50000)
    scenario: str = Field(default="auto", description="auto/coding/writing/office/image/video/agent/general")
    detail_level: str = Field(default="fast", description="fast/pro/deep")
    tiers: list[str] = Field(default_factory=lambda: ["minimal", "standard", "professional"])
    target_models: list[str] = Field(default_factory=list, description="gpt/claude/doubao/qwen/deepseek/local")
    language: str = Field(default="auto", description="auto/zh/en")
    model_id: str = Field(default="", description="设置面板里配置的模型 id")
    use_bridge: bool = True


class ChangeItem(BaseModel):
    issue: str = ""
    rewrite: str = ""
    why: str = ""


class TierItem(BaseModel):
    tier: str
    label: str
    content: str
    char_count: int
    char_limit: int | None = None
    within_limit: bool | None = None


class OptimizeResult(BaseModel):
    tiers: list[TierItem]
    changes: list[ChangeItem] = Field(default_factory=list)
    placeholders: list[str] = Field(default_factory=list)
    optional_question: str | None = None
    model_adaptations: dict[str, str] = Field(default_factory=dict)
    protection: dict[str, Any] = Field(default_factory=dict)
    scores: dict[str, Any] | None = None
    meta: dict[str, Any] = Field(default_factory=dict)


class GuardRequest(BaseModel):
    ai_output: str = Field(min_length=1, max_length=100000, description="AI 返回的代码或回复全文")
    original_task: str = Field(default="", max_length=10000, description="原本让它完成的任务（用于判断是否范围蔓延）")
    model_id: str = Field(default="", description="填写后用 LLM 做深度语义复核；留空只做本地规则体检")
    use_llm: bool = False
