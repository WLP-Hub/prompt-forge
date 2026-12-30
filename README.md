# PromptForge · 提示词锻造工坊

一个自研融合型 AI 提示词优化工作台：**一句话想法进，极简 / 标准 / 专业三档提示词出**，附带大白话改动解释、原意保护核对、「同题盲测对比」、「测试集自动跑分迭代」，以及独创的「AI 编码回答体检」。

## 核心特点

1. **三档成品 + 大白话改动说明**
   - 极简版（≤80 字）、标准版（角色/任务/步骤/输出格式/约束五要素）、专业版（含边界兜底与验收七栏）一次产出，Tab 一键切换。
   - 每处关键改动按「原稿问题 → 改后写法 → 为什么更好」解释；缺失但用户才能决定的信息用 `【待填：…】` 占位，首轮不卡人反问，最多给 1 个可选追问。
   - 可选追加 GPT / Claude / DeepSeek / 豆包 / 通义 / 本地开源模型的适配版本。

2. **原意保护核对（语义优化交给大模型，硬核对交给规则）**
   - 对每一档成品与原稿做保护项比对：代码片段、URL、文件路径、数字与单位、英文缩写术语、命令行参数、否定与限制词（不要、禁止、必须等）是否丢失。
   - 评分仅作结构完整度参考（明确免责声明），不承诺「成功率提升百分比」或「Token 节省比例」。

3. **编程场景深度优化 + AI 回答体检（差异化功能）**
   - 编程提示词自动注入最小改动、禁止假完成、禁止弱化测试、真实运行验证、回归测试等约束。
   - 独立的「AI 编码回答体检」标签页：把 AI 返回的代码/回复粘贴进来，抓 **假完成（TODO/空实现）**、**弱化测试（skip/注释断言）**、**伪称已运行**、**范围蔓延** 等问题，一键生成可直接发回给编程 AI 的纠偏指令。不勾 AI 深度复核也能本地免费秒检。

4. **同题对比测试（M2）**
   - 原版与优化版提示词在同一道真实题目上**并发执行**，并排展示输出、耗时与提示词长度，支持一键查看实际发送给模型的 `system` / `user` 内容。
   - 提示词支持 `{{input}}`（或 `{input}`）变量占位符：含占位符时替换测试输入作为用户消息；不含占位符时提示词作为 `system` 规则、题目作为 `user` 发送。
   - 内置 LLM-as-Judge **匿名盲评**：随机打乱 A/B 展示顺序消除位置偏见，评委会话与用户数据严格隔离防注入；评委异常不影响两侧模型回答展示。

5. **测试集跑分 + 自动反思迭代（M2，借鉴 GEPA / DSPy 评估闭环）**
   - 自定义 1~30 条测试用例（测试输入 + 期望要点/评分标准），支持批量文本导入（`测试输入 || 期望要点`）。
   - 第 1 轮跑原版基线，随后由改写模型读取低分案例反馈进行**反思式改写**，再用全量测试集重跑验证，SSE 实时推送每题得分、当前阶段与提示词版本。
   - **反过拟合约束**：改写提示词明确要求只提炼通用方法、步骤与验收标准，严禁把测试题答案硬编码进提示词；每轮自动做原意保护核对。
   - **历史最优回退保护**：即使后续轮次退步，最终输出的依然是历史均分最高、通过率最高的候选提示词；支持达到目标分提前停止、手动停止，以及异常中断时自动保存并展示已跑出的最优结果。
   - 执行模型、改写模型、评委模型可分别指定（如便宜模型跑测试、强推理模型做反思改写），并预估本次模型调用次数以控制费用。

6. **多模型网关 + 本地优先隐私**
   - 支持：OpenAI 兼容协议（DeepSeek、通义千问、Kimi、智谱、豆包火山方舟、OpenAI、自定义 Base URL）、本地 Ollama（免 Key）、Anthropic Claude 原生协议、Google Gemini 原生协议。
   - API Key 优先存入操作系统钥匙串（Windows Credential Manager 等），写入失败时降级为当前用户权限受限的本地文件。设置页提供「测试连接」按钮。

7. **多模型竞技场（M3）**
   - 支持「1~6 个提示词变体 × 1~8 个目标模型」矩阵同题并发评测，SSE 实时填充矩阵格子，点击格子查看完整输出、评委点评与实际发送内容。
   - 输出三重结论：**综合均分最高**、**跨模型最稳**（单模型最低分最高，避免换模型就翻车）、**各模型偏好冠军**（识别不同模型适合不同粒度提示词的现象），以及跨变体原意保护核对。

8. **验证集防过拟合 + Pareto 候选池（M3）**
   - 支持按比例（20%/30%/40%）自动留出或手动指定「验证集」，验证集只对结果打分，其输入与失败原因**绝不传给改写模型**；选版与提前停止均按验证集均分判定。
   - 维护基于优化集逐题得分向量的 **Pareto 非支配前沿候选池**，在多个互不占优的候选分支间交替选择父代改写，避免单线贪心陷入局部最优。
   - 自动检测「优化集分数继续上升、验证集分数反而下降」的发散现象并给出预警，最终仍回退输出验证集最稳版本；图表并排展示优化集/验证集双柱走势。

9. **MCP Server 接入编码助手（M3）**
   - `backend/mcp_server.py` 实现零第三方依赖的 stdio JSON-RPC 2.0 服务，向 Claude Code / Cursor / WorkBuddy 暴露 `promptforge_optimize`、`promptforge_guard_code`、`promptforge_compare` 三个工具，通过本机 HTTP 复用 PromptForge 已配置的模型与密钥。
   - 网页右上角「MCP 接入」弹窗直接生成已填好本机 Python 与脚本绝对路径的配置 JSON 和 Claude Code 一键命令。

## 开源合规说明（双轨设计）

本仓库代码与提示词规则均为项目原创，采用 **MIT License** 开源，可自由商用与二次分发。

针对你在本机 `~/.workbuddy/skills/` 已安装的第三方技能，采用**本机技能桥接（Local Skill Bridge）**机制：
- 如果本机安装了 `ai-prompt-optimizer-pro`（AI提示词优化大师），后端会在运行时动态加载它的 `prompt_analyzer` 纯函数做保护核对与六维参考评分；编程场景下也会按需参考本机 `coding-prompt`（编程提示词优化）的本地清单文件。
- 未安装这些技能的机器会自动降级到内置的轻量核对器，功能开箱可用。
- **第三方技能的原文与脚本不会被复制、打包或分发到本开源仓库中**，由用户本机已有的环境提供。

## 目录结构

```text
prompt-forge/
├── backend/                  # FastAPI 后端
│   ├── app/
│   │   ├── main.py           # API 路由、SSE 流式接口、静态托管前端 dist
│   ├── mcp_server.py         # MCP Server（stdio JSON-RPC，供编码助手调用）
│   │   ├── routes_eval.py    # M2/M3 对比/迭代/Arena/历史路由（/api/eval/*）
│   │   ├── models.py / eval_models.py # Pydantic 数据模型
│   │   ├── config.py         # 本地数据目录配置（默认 ~/.prompt-forge）
│   │   ├── engine/           # 融合规则库、JSON 契约解析、编排器
│   │   ├── gateway/          # 多协议 LLM 网关（OpenAI 兼容 / Anthropic / Gemini / Ollama）
│   │   └── services/         # 设置存储、技能桥接、保护核对、编程体检、知识库、eval_runner、eval_history
│   └── tests/                # 离线单元测试与 API 集成测试（Mock 模型与 MCP 子进程，30 项）
├── frontend/                 # React 19 + TypeScript + Tailwind CSS 前端
│   ├── src/components/       # 三档结果、对比测试、自动迭代、历史弹窗、体检面板、模型设置等
│   └── vite.config.ts
├── start.bat                 # Windows 一键启动脚本
└── LICENSE                   # MIT
```

## 快速开始

环境要求：Python 3.11+、Node.js 20+、pnpm。

### 方式一：单进程运行（推荐日常使用）

```bash
# 1. 构建前端
cd frontend
pnpm install
pnpm build
cd ..

# 2. 创建独立 Python 虚拟环境并安装依赖
python -m venv .venv
# Windows:
.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
# macOS / Linux:
# .venv/bin/python -m pip install -r backend/requirements.txt

# 3. 启动服务（自动托管 frontend/dist）
.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8765
```

浏览器打开 **http://127.0.0.1:8765** → 右上角「模型设置」添加 DeepSeek / 通义 / OpenAI / Ollama 等模型并测试连接 → 开始使用。

> Windows 也可在构建好 `.venv` 后直接双击 `start.bat`（控制台服务模式）或 **`start-desktop.bat`**（自动检测/拉起服务并打开无地址栏的独立桌面应用窗口，基于系统自带 Edge/Chrome `--app` 模式，无需安装任何额外运行时）。

### 接入编码助手（MCP）

保持 PromptForge 服务运行在 `127.0.0.1:8765`，打开网页右上角「MCP 接入」复制本机专属 JSON 配置即可。也可以手动在客户端配置中指向 `backend/mcp_server.py`（使用项目 `.venv` 的 Python 解释器启动）。

### 方式二：前后端分离开发模式

```bash
# 终端 1：启动后端（热重载）
.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --reload --port 8765

# 终端 2：启动前端开发服务器（已配置 /api 代理到 8765）
cd frontend
pnpm dev
```

访问 http://localhost:5173 。

## 运行测试

```bash
# 后端离线测试（Mock 模型返回，不消耗任何真实 API 额度）
.venv\Scripts\python.exe -m pytest backend

# 前端类型检查与生产构建
cd frontend && pnpm build
```

## 本地数据与隐私

- 配置、提示词库（`library.json`）与评测历史（`eval_runs.json`，最多保留最近 50 条）存放在 `~/.prompt-forge/`（可通过环境变量 `PROMPT_FORGE_HOME` 修改）。
- 默认只监听 `127.0.0.1`，不对外开放网络访问；所有模型请求由你的电脑直连对应服务商。

## 路线图

- [x] M1：三档优化 + 改动解释 + 保护核对 + 多协议模型网关 + AI 编码体检 + 本地提示词库
- [x] M2：同题匿名盲测对比、测试集跑分 + 反思式多轮自动迭代（最优回退保护 + SSE 实时进度）、评测历史持久化
- [x] M3：多模型×多变体 Arena 矩阵竞技、优化集/验证集切分防过拟合 + Pareto 候选池、MCP Server 接入编码助手、桌面应用窗口启动脚本
- [ ] 后续可选：Tauri 原生桌面安装包（需安装 Visual Studio C++ Build Tools 与 Windows SDK）、在线模型自动拉取、团队共享提示词库
