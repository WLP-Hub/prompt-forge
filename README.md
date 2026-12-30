# PromptForge · 提示词锻造工坊

![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)
![Python 3.11+](https://img.shields.io/badge/Python-3.11+-blue.svg)
![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688.svg)
![React 19](https://img.shields.io/badge/Frontend-React%2019-61dafb.svg)

一个开源的 AI 提示词优化与评测工作台：**一句话想法进去，极简 / 标准 / 专业三档提示词出来**，并且能直接用真实模型跑测试集验证「到底改好了没有」。

- **不只是改写文字**：每次输出都附带大白话改动说明（原稿问题 → 改后写法 → 为什么更好）和**原意保护核对**（代码、数字、路径、否定词有没有被模型改丢）。
- **用数据说话，不靠感觉**：内置同题匿名盲测（A/B）、测试集自动跑分迭代（防过拟合验证集 + Pareto 候选池）和**多模型竞技场**（看同一套提示词在不同模型上稳不稳）。
- **编程场景特别强化**：独创「AI 编码回答体检」，抓 AI 写代码时的假完成（TODO/空实现）、弱化测试、伪称已运行，一键生成纠偏指令。
- **本地优先、隐私安全**：无需注册账号，API Key 只存在你自己电脑的系统钥匙串里，服务只监听本机 `127.0.0.1`。支持云端 API，也支持本地 Ollama 免费离线跑。
- **MIT 许可，可自由商用**：全部代码与规则原创，还附带 MCP Server，能直接装进 Claude Code / Cursor / WorkBuddy 当你的随身工具。

---

## 目录

- [一、准备环境](#一准备环境)
- [二、克隆并跑起来（5 分钟）](#二克隆并跑起来5-分钟)
- [三、第一次使用：配置模型](#三第一次使用配置模型)
- [四、五大核心功能怎么用](#四五大核心功能怎么用)
- [五、接入编码助手（MCP Server）](#五接入编码助手mcp-server)
- [六、常见问题排查（FAQ）](#六常见问题排查faq)
- [七、自己打包绿色 exe（可选）](#七自己打包绿色-exe可选)
- [八、开源合规与本地技能桥接](#八开源合规与本地技能桥接)
- [九、本地数据与隐私](#九本地数据与隐私)
- [十、项目结构与开发](#十项目结构与开发)
- [十一、路线图与许可证](#十一路线图与许可证)

---

## 一、准备环境

只需要下面三样基础工具（Ollama 是可选的，只有想用本地免费模型时才装）：

| 工具 | 版本要求 | 检查是否已安装 | 没装怎么装 |
| :--- | :--- | :--- | :--- |
| **Python** | **3.11+** | `python --version` | 官网下载安装：https://www.python.org/downloads/ （Windows 安装时**务必勾选 "Add python.exe to PATH"**） |
| **Node.js** | **20+** | `node --version` | 官网下载 LTS 版：https://nodejs.org/ |
| **pnpm** | 任意近期版本 | `pnpm --version` | 装好 Node 后执行 `npm install -g pnpm`（或执行 `corepack enable` 启用） |
| Git（可选） | 任意 | `git --version` | 用来克隆仓库；不装 Git 也可以直接在 GitHub 页面点 **Code → Download ZIP** 下载解压 |

**想用免费本地模型（可选）**：安装 [Ollama](https://ollama.com/) 后，在终端拉取一个模型备用：

```bash
ollama pull qwen2.5:7b
```

---

## 二、克隆并跑起来（5 分钟）

### 方式零：直接下载绿色 `.exe`（免装 Python / Node，Windows 10/11 推荐）

如果你只是自己用，不想装 Python、Node、pnpm 这些开发环境，最简单的方式是直接下载打包好的单文件绿色程序：

1. 打开仓库右侧的 **[Releases](https://github.com/WLP-Hub/prompt-forge/releases)** 页面，下载最新版中的 **`PromptForge-win64-portable.exe`**（约 19 MB）。
2. 把它放到任意位置（比如桌面或 `D:\Tools\`），**双击运行**即可，不需要安装。
3. 启动后会出现一个小小的黑色控制台窗口负责跑本地服务，并**自动弹出没有地址栏的桌面应用窗口**。日常使用时保持黑色窗口开着即可，**关掉那个黑色窗口就完全退出了**。

**首次运行须知：**
- **Windows 蓝色 SmartScreen 提示「Windows 已保护你的电脑」？** 这是因为开源项目没有用商业代码签名证书签名，属于正常现象。点击 **「更多信息」→「仍要运行」** 即可。如果 Windows Defender 弹出隔离提示，选择「还原/允许」。
- **免环境接 MCP**：绿色 `.exe` 内置了 MCP Server。双击运行后，点网页右上角的 **「MCP 接入」** 按钮，复制的配置会自动使用 `PromptForge.exe --mcp` 模式——即使换到没装 Python 的电脑，Claude Code / Cursor 也能直接调用。
- **数据位置不变**：你的模型配置和评测记录同样存在 `C:\Users\<用户名>\.prompt-forge\`，移动或替换 `PromptForge.exe` 文件本身不会丢失配置。
- 如果已经开了一个 PromptForge 窗口，再双击一次 exe 不会重复起服务，而是直接把已有窗口/服务调出来。

---

### 方式一：克隆源码一键运行（开发者/其他平台用户）

#### 第 1 步：克隆代码

```bash
git clone https://github.com/WLP-Hub/prompt-forge.git
cd prompt-forge
```

> 如果不用 Git：在仓库页面点击 `Code` → `Download ZIP`，解压后进入 `prompt-forge` 文件夹即可。

#### 第 2 步：一键启动（推荐）

启动脚本会自动完成：**创建 Python 虚拟环境 → 安装后端依赖 → 构建前端页面 → 启动服务并打开浏览器**。

- **Windows**：直接双击项目根目录下的 **`start.bat`**（或在终端运行）。
- **macOS / Linux**：在终端执行：

  ```bash
  chmod +x start.sh   # 首次使用赋一次执行权限
  ./start.sh
  ```

- **Windows 想要「桌面软件」体验（无浏览器地址栏的独立窗口）**：双击 **`start-desktop.bat`**，会自动拉起后台服务并调用系统自带的 Edge 打开独立应用窗口。

> **首次运行提示**：第一次需要下载 Python 包和 npm 依赖并构建前端，大约需要 **1~3 分钟**，请耐心看控制台输出（看到 `Uvicorn running on http://127.0.0.1:8765` 就是成功了）。以后每次再启动只需要几秒钟。如果脚本窗口报错退出，窗口里会给出中文原因。

> **国内网络加速（可选）**：如果下载 Python 包很慢或超时，可以先设置镜像源再运行脚本：
> - Windows CMD：`set PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple` 然后再运行 `start.bat`
> - macOS / Linux：`PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple ./start.sh`

启动成功后，浏览器会自动打开 **http://127.0.0.1:8765**。

### 手动安装（不想用脚本，或遇到问题想分步排查时）

**Windows（PowerShell / CMD）：**

```powershell
# 1. 后端环境
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt

# 2. 前端构建
cd frontend
pnpm install
pnpm build
cd ..

# 3. 启动服务（自动托管前端页面）
.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8765
```

**macOS / Linux（Bash）：**

```bash
# 1. 后端环境
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt

# 2. 前端构建
cd frontend
pnpm install
pnpm build
cd ..

# 3. 启动服务
.venv/bin/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8765
```

完成后浏览器访问 **http://127.0.0.1:8765**。按 `Ctrl + C` 可停止服务。

### 开发者模式（改代码实时热更新）

如果你想改前端或后端代码，开两个终端：

```bash
# 终端 1：后端热重载（Windows 把 .venv/bin/python 换成 .venv\Scripts\python.exe）
.venv/bin/python -m uvicorn app.main:app --app-dir backend --reload --port 8765

# 终端 2：前端 Vite 开发服务器（已配置 /api 代理到 8765）
cd frontend
pnpm dev
```

然后访问 **http://localhost:5173**。

---

## 三、第一次使用：配置模型

打开网页后，**先点右上角的「模型设置」**，从下拉框选一个预设填上 API Key，点 **「测试连接」**，通过后再点保存即可使用。

内置预设列表（模型名和 Base URL 会自动填好，你也可以手动改）：

| 界面预设 | 协议 | 默认模型 | Key 从哪里获取 / 说明 |
| :--- | :--- | :--- | :--- |
| **DeepSeek V3** | OpenAI 兼容 | `deepseek-chat` | [DeepSeek 开放平台](https://platform.deepseek.com/)，响应快、便宜，**强烈推荐日常首选** |
| **DeepSeek R1 (推理)** | OpenAI 兼容 | `deepseek-reasoner` | 推理能力强，适合做单次复杂改写；**不建议**全流程跑测试集（慢、贵） |
| **通义千问 Qwen** | OpenAI 兼容 | `qwen-plus` | [阿里云百炼](https://bailian.console.aliyun.com/) 控制台获取 API-Key |
| **Kimi (月之暗面)** | OpenAI 兼容 | `moonshot-v1-8k` | [Moonshot 开放平台](https://platform.moonshot.cn/) 获取 API Key |
| **智谱 GLM** | OpenAI 兼容 | `glm-4-plus` | [智谱开放平台](https://open.bigmodel.cn/) 获取 API Key |
| **豆包 (火山方舟)** | OpenAI 兼容 | `doubao-pro-32k` | 火山引擎方舟控制台创建推理接入点（接入点 ID 或模型名填入模型栏） |
| **OpenAI GPT** | OpenAI 兼容 | `gpt-4o` | [OpenAI 平台](https://platform.openai.com/)（需网络可达） |
| **Anthropic Claude** | Anthropic 原生 | `claude-sonnet-4-20250514` | [Anthropic Console](https://console.anthropic.com/)（需网络可达） |
| **Google Gemini** | Gemini 原生 | `gemini-2.0-flash` | [Google AI Studio](https://aistudio.google.com/) |
| **本地 Ollama** | Ollama | `qwen2.5:7b` | **完全免费、无需 Key**！只需本机先运行 `ollama pull qwen2.5:7b` 并确保 Ollama 在运行 |

**两点省钱小贴士：**
1. 你也可以随时在「模型设置」里点「自定义」添加任意兼容 OpenAI 接口的服务（比如各种中转 API、vLLM、LM Studio），填它的 `Base URL` 和模型名即可。Key 会优先存进系统钥匙串（如 Windows 凭据管理器），不会明文写进配置文件。
2. 跑「测试集自动迭代」和「多模型竞技场」会调用模型很多次。建议在迭代页的 **「自定义模型分工」** 里把**执行模型和评委模型设为 DeepSeek V3 这类非推理模型**，把**改写模型设为 DeepSeek R1**，速度快且省钱。

---

## 四、五大核心功能怎么用

### 1. 优化工坊（首页）
输入一句粗糙的想法（或直接点「试试编程示例」），选好场景和目标模型，一键生成 **极简（≤80字）/ 标准 / 专业** 三档成品卡片。
- 下方列出**大白话改动说明**、**原意保护核对报告**（哪些数字/路径/否定词被保住了，一眼能查）。
- 支持「追加目标模型适配版」：同一段提示词自动转成适合 Claude 或本地开源模型的表达。
- 卡片上的 **「同题实测」** 和 **「跑分迭代」** 按钮能把当前提示词直接带到下面的评测页，不用手动复制。

### 2. 同题对比测试
- 把原版提示词和优化版提示词同时喂给**同一个模型、同一道题**，并排看回答、字数和耗时。
- 开启**匿名盲评**后，评委模型看到的是打乱顺序的「回答 A / 回答 B」（不知道哪边是原版，避免偏心），给出 0~100 分和胜负理由。
- 支持变量占位符：提示词里写 `{{input}}`（或 `{input}`）就会把测试题目替换进去；不写的话，提示词作为系统指令（`system`），测试题作为用户输入（`user`）发送。

### 3. 测试集自动迭代
- 添加 3~30 条「测试输入 + 期望要点/评分标准」的测试用例（左上角可一键「载入周报示例与测试集」体验）。
- 系统自动跑原版基线 → 改写模型分析低分原因并生成新提示词 → 重跑测试集，实时画出每轮得分柱图。
- **防越改越差**：内置历史最优回退保护，后续轮退步也不会覆盖掉最好的那版；达到目标分自动停止，中途点「停止」或报错也会保留已跑出的最优结果。
- **防过拟合（M3）**：默认留出 30% 独立**验证集**（也可以手动指定某条用例「留作验证」）。改写模型永远看不到验证集题目和失分原因，选版和达标判定以验证集分数为准，并在出现「优化集涨、验证集跌」时预警。
- **Pareto 多分支探索（M3）**：自动维护逐题得分互不支配的候选池，在多个各有所长的候选分支间交替改写，而不是单线钻牛角尖。

### 4. 多模型竞技场
把最多 6 版提示词（比如原版 + 三档结果 + 迭代最佳版）和最多 8 个你配置好的模型做**矩阵同题测试**。
- 实时填充矩阵分数，点开任意格子看完整回答与评委点评。
- 给出三个维度的结论：**综合均分最高**、**跨模型最稳**（最低分也最高，换平台不翻车）、**各模型偏好冠军**（发现不同模型爱吃不同风格提示词时，可按平台分发不同版本）。

### 5. AI 编码回答体检
编程专用质检员。把 AI 编程助手返回的代码或回复粘贴进来（也可以顺手勾上模型做深度复核），它会找出：
- **假完成**：`TODO: later`、空函数体、`pass` 占位；
- **弱化测试**：偷偷加 `.skip`、把 `assert` 注释掉；
- **伪称已运行 / 范围蔓延**：声称测试全过却没给证据、顺手乱改无关模块。

体检完可以一键复制**纠偏提示词**，直接甩回给你的编程 AI 让它返工。**不勾选 AI 复核也能纯本地规则免费秒检。**

---

## 五、接入编码助手（MCP Server）

本项目自带零第三方依赖的 MCP Server（`backend/mcp_server.py`），让你在写代码的工具里直接调用本工具。

**支持的工具（3 个）：**
| 工具名 | 作用 |
| :--- | :--- |
| `promptforge_optimize` | 在编程对话里直接生成三档优化提示词与改动说明 |
| `promptforge_guard_code` | 让编程 AI 写完代码后自检假完成/弱化测试，并返回纠偏指令 |
| `promptforge_compare` | 改完提示词后自动跑一次同题对比，用数据验证效果 |

**接入步骤：**
1. 保持 PromptForge 本地服务处于运行状态（`http://127.0.0.1:8765`，因为 MCP Server 通过本地 HTTP 复用你在网页里配好的模型和 Key）。
2. 打开网页右上角的 **「MCP 接入」** 弹窗，里面已经按你电脑的真实 Python 路径和项目路径生成了**可直接复制的 JSON 配置**。
3. 把 JSON 粘贴到对应客户端的配置文件中：
   - **Claude Code**：直接运行弹窗里给好的一键命令，或在项目 `.mcp.json` 中粘贴；
   - **Cursor**：粘贴到 `~/.cursor/mcp.json` 的 `mcpServers` 下；
   - **WorkBuddy**：粘贴到 `~/.workbuddy/mcp.json` 的 `mcpServers` 下，然后在连接器管理中信任启用。

手动填写时的通用模板（注意把路径换成你自己的绝对路径，`<>` 符号要去掉）：

```json
{
  "mcpServers": {
    "prompt-forge": {
      "command": "<项目绝对路径>/.venv/Scripts/python.exe",
      "args": ["<项目绝对路径>/backend/mcp_server.py"],
      "env": {
        "PROMPT_FORGE_URL": "http://127.0.0.1:8765"
      }
    }
  }
}
```

> macOS / Linux 的 Python 路径是 `<项目绝对路径>/.venv/bin/python`。

---

## 六、常见问题排查（FAQ）

**Q1：启动时报错 `Address already in use` 或提示 `10048`（端口 8765 被占用）？**
说明已经有一个 PromptForge 在后台运行了。直接访问 http://127.0.0.1:8765 即可；如果想重启，Windows 在 PowerShell 执行：
`netstat -ano | findstr :8765` 找到最后一列 PID，再执行 `taskkill /PID <PID> /F`，然后重新运行启动脚本。

**Q2：`start.bat` 一闪而过，或提示 `Python not found`？**
没安装 Python 或安装时没勾选 `Add python.exe to PATH`。去 Python 官网重装并勾选该选项，装完重新打开终端。

**Q3：`pnpm` 命令找不到，或 `esbuild` 报错？**
先执行 `npm install -g pnpm`（Node 20+ 也可以用 `corepack enable`）。本仓库已经在 `frontend/pnpm-workspace.yaml` 中预置了 `onlyBuiltDependencies: [esbuild]`，兼容 pnpm 10/12 的安全策略，正常 `pnpm install && pnpm build` 即可通过。

**Q4：「测试连接」失败 / 提示 401、404 或网络超时？**
- `401`：API Key 填错或账户欠费（检查前后有没有多复制空格）。
- `404`：Base URL 或模型名不对。DeepSeek 官方 Base URL 填 `https://api.deepseek.com` 即可（程序会自动补 `/chat/completions`），不要自己多加路径；豆包火山方舟通常需要填你的**推理接入点 ID（ep- 开头）**。
- 网络超时：访问海外服务（OpenAI/Claude/Gemini）需要你的终端或系统代理能正常连通外网；用本地 Ollama 则确认 Ollama 软件已启动（任务栏有小羊驼图标）。

**Q5：跑自动迭代时特别慢，或者提示超时 / 连接中断？**
如果你选了 DeepSeek R1 或推理模型同时担任「执行/评委模型」，每次回复都要思考很久。请在迭代页的「自定义模型分工」里把执行与评委换成非推理模型（如 DeepSeek V3），并把「并发数」调低（如 1~2，避免触发服务商限流）。

**Q6：Linux 服务器/无桌面环境下提示 keyring 警告？**
不影响功能。当系统没有可用钥匙串后端时，程序会自动降级为保存在当前用户权限受限的本地文件（`~/.prompt-forge/` 下）中。

---

## 七、自己打包绿色 `.exe`（可选）

本仓库已内置 PyInstaller 打包配置（`packaging/promptforge.spec`）和一键打包脚本。在 Windows 上安装好 Python 3.11+ 和 pnpm 后，在项目根目录执行：

```bat
build-exe.bat
```

脚本会自动安装 PyInstaller、构建最新前端，并把后端 + 前端 + MCP Server 打成一个单文件，产物位于 `dist\PromptForge.exe`。命令行参数说明：

- `PromptForge.exe`：默认在 `8765` 启动并自动弹出桌面窗口（端口被占用时自动换空闲端口；已有本程序运行时直接复用）。
- `PromptForge.exe --port 9000`：指定端口启动。
- `PromptForge.exe --no-browser`：只起后台服务，不自动弹窗。
- `PromptForge.exe --mcp`：作为 MCP stdio 子进程运行（供编码助手调用）。

---

## 八、开源合规与本地技能桥接

**本仓库所有代码、提示词模板与规则均为原创，采用 MIT License，可以自由用于个人、公司或商业项目。**

项目在设计之初参考了 WorkBuddy 技能生态中的三个提示词类技能（AI 提示词优化大师、编程提示词优化、提示词淬金师）的方法论，但出于对原作者版权的尊重，**仓库中不包含、也不打包分发任何第三方技能的原文或脚本**。

为了兼顾开源纯净与本地能力，采用了「**自研规则打底 + 可选本机技能桥接（Local Skill Bridge）**」双轨机制：
- **默认（任何人克隆下来）**：开箱即用项目内置的纯 Python 原意保护核对器与原创规则库，所有功能 100% 可用。
- **可选增强**：如果你的电脑上恰好也在 `~/.workbuddy/skills/` 目录下自行安装了 `ai-prompt-optimizer-pro` 和 `coding-prompt`（或者通过环境变量 `WORKBUDDY_SKILLS_DIR` 指定技能目录），后端启动时会自动检测并动态调用你本机那份 `prompt_analyzer.py` 做更精细的六维结构评分和保护核对。这属于「调用用户本机已有工具」，与开源分发互不影响。

---

## 九、本地数据与隐私

- 模型配置、提示词收藏库（`library.json`）与评测历史（`eval_runs.json`，最多保留最近 50 条）统一存放在用户主目录下的 **`~/.prompt-forge/`**（Windows 即 `C:\Users\<你的用户名>\.prompt-forge\`）。可通过环境变量 `PROMPT_FORGE_HOME` 修改位置。
- API Key 默认优先写入操作系统钥匙串（Windows Credential Manager / macOS Keychain / Linux Secret Service），只有钥匙串不可用时才降级存为权限受限的本地文件。
- 服务默认只绑定 `127.0.0.1`，局域网内其他电脑无法直接访问你的界面或调用你的 API 额度。

---

## 十、项目结构与开发

```text
prompt-forge/
├── backend/                       # FastAPI 后端
│   ├── app/
│   │   ├── main.py                # API 主入口、SSE 流式优化、模型设置接口、静态托管前端 dist
│   │   ├── routes_eval.py         # 评测路由（同题对比 / 迭代 / 多模型 Arena / 历史记录）
│   │   ├── models.py              # 核心数据模型
│   │   ├── eval_models.py         # 对比、迭代、Arena 请求与响应模型
│   │   ├── config.py              # 本地数据目录、技能目录等路径配置
│   │   ├── engine/                # 原创融合规则库、JSON 契约解析器、优化编排器
│   │   ├── gateway/               # 多协议 LLM 网关（OpenAI兼容 / Anthropic / Gemini / Ollama）
│   │   └── services/              # 设置与密钥存储、技能桥接、内置核对、编程体检、评测与迭代引擎
│   ├── mcp_server.py              # MCP Server（stdio JSON-RPC，供编码助手调用）
│   ├── requirements.txt           # Python 依赖清单
│   ├── pytest.ini                 # pytest 配置
│   └── tests/                     # 离线单元与集成测试（Mock 模型 + 真实 MCP 子进程，30 项）
├── frontend/                      # React 19 + TypeScript + Tailwind CSS 前端
│   ├── src/
│   │   ├── App.tsx                # 主工作台与标签页导航
│   │   ├── api.ts                 # API 与 SSE 流式客户端
│   │   ├── types.ts               # TypeScript 类型定义
│   │   └── components/            # 三档结果、对比测试、自动迭代、竞技场、体检、模型设置等组件
│   ├── package.json
│   └── vite.config.ts             # Vite 配置（开发模式 /api 代理到 8765）
├── start.bat                      # Windows 一键启动（自动建 venv、装依赖、构建前端）
├── start.sh                       # macOS / Linux 一键启动脚本
├── start-desktop.bat              # Windows 无边栏桌面应用窗口启动器
├── LICENSE                        # MIT 许可证
└── README.md
```

**运行测试（全部离线 Mock，不花一分钱 API 额度）：**

```bash
# Windows:
.venv\Scripts\python.exe -m pytest backend -q

# macOS / Linux:
.venv/bin/python -m pytest backend -q

# 前端类型检查与生产构建：
cd frontend && pnpm build
```

欢迎通过 **Issues** 提交 Bug 或想法，也欢迎提交 Pull Request 一起完善！

---

## 十一、路线图与许可证

- [x] **M1**：三档优化 + 大白话改动解释 + 原意保护核对 + 多协议模型网关 + AI 编码体检 + 本地提示词库
- [x] **M2**：同题匿名盲测对比、测试集跑分 + 反思式多轮自动迭代（最优回退保护 + SSE 实时进度）、评测历史持久化
- [x] **M3**：多模型 × 多变体 Arena 矩阵竞技、优化集/验证集切分防过拟合 + Pareto 候选池、MCP Server 接入编码助手、桌面应用窗口启动脚本
- [ ] **未来计划**：Tauri 原生桌面安装包（需 C++ 构建链）、从服务商 API 在线拉取最新模型列表、提示词版本 Diff 对比视图

本项目基于 [MIT License](./LICENSE) 开源。
