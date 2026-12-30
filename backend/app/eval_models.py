from __future__ import annotations

from pydantic import BaseModel, Field


class CompareRequest(BaseModel):
    original_prompt: str = Field(min_length=1, max_length=30000, description="原版提示词")
    optimized_prompt: str = Field(min_length=1, max_length=30000, description="优化版提示词")
    test_input: str = Field(min_length=1, max_length=30000, description="喂给两个提示词的真实题目/输入")
    rubric: str = Field(default="", max_length=5000, description="评分标准或关注点（可选）")
    runner_model_id: str = Field(min_length=1, description="执行测试题的目标模型")
    judge_model_id: str = Field(default="", description="评委模型，留空则复用执行模型")
    use_judge: bool = Field(default=True, description="是否启用 LLM 评委匿名对比打分")
    use_bridge: bool = True


class TestCaseIn(BaseModel):
    id: str = Field(default="", max_length=64)
    label: str = Field(default="", max_length=120)
    input: str = Field(min_length=1, max_length=20000, description="测试输入（用户题目/素材）")
    expected: str = Field(default="", max_length=10000, description="期望要点/参考答案/评分标准")
    is_val: bool = Field(default=False, description="指定固定划入验证集（不喂给改写模型）")


class IterateRequest(BaseModel):
    initial_prompt: str = Field(min_length=1, max_length=30000, description="待优化的初始提示词")
    test_cases: list[TestCaseIn] = Field(min_length=1, max_length=30)
    rounds: int = Field(default=3, ge=1, le=6, description="总评估轮数（第 1 轮为原版基线，其余轮为自动改写）")
    runner_model_id: str = Field(min_length=1, description="执行测试集的目标模型")
    optimizer_model_id: str = Field(default="", description="反思改写提示词的模型，留空复用执行模型")
    judge_model_id: str = Field(default="", description="逐条评分的评委模型，留空复用执行模型")
    use_judge: bool = Field(default=True, description="False 时使用本地期望要点覆盖粗评（省钱，精度有限）")
    concurrency: int = Field(default=3, ge=1, le=5)
    target_score: float = Field(default=95.0, ge=50.0, le=100.0, description="平均分达到该值提前停止")
    extra_instruction: str = Field(default="", max_length=5000, description="额外改写要求，如保持极简/面向某模型")
    val_ratio: float = Field(default=0.0, ge=0.0, le=0.5, description="自动留出为验证集的比例（0 表示不切分）")
    pareto: bool = Field(default=True, description="多候选非支配前沿（Pareto）父代选择，避免只沿单一路径局部优化")
    use_bridge: bool = True


class ArenaVariantIn(BaseModel):
    label: str = Field(default="", max_length=60, description="变体名称，如 极简版 / 标准版")
    prompt: str = Field(min_length=1, max_length=30000, description="提示词内容")


class ArenaRequest(BaseModel):
    variants: list[ArenaVariantIn] = Field(min_length=1, max_length=6, description="参与对比的提示词变体（1~6 个）")
    model_ids: list[str] = Field(min_length=1, max_length=8, description="参与竞技的目标模型 id 列表（1~8 个）")
    test_input: str = Field(min_length=1, max_length=30000, description="统一测试题目/输入")
    rubric: str = Field(default="", max_length=5000, description="评分标准或关注点")
    judge_model_id: str = Field(default="", description="统一评委模型，留空用第一个执行模型")
    use_judge: bool = Field(default=True)
    concurrency: int = Field(default=3, ge=1, le=6)
    use_bridge: bool = True
