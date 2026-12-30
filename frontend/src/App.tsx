import React, { useEffect, useState } from 'react';
import {
  BookMarked,
  FlaskConical,
  Flame,
  Loader2,
  Plug,
  Rocket,
  Settings2,
  Sparkles,
  Square,
  Trophy,
} from 'lucide-react';
import { api, optimizeStream } from './api';
import type { ArenaRun, CompareRun, HealthInfo, IterationResult, ModelProfile, OptimizeResult } from './types';
import ModelSettingsModal from './components/ModelSettingsModal';
import ResultPanel from './components/ResultPanel';
import GuardPanel from './components/GuardPanel';
import LibraryDrawer from './components/LibraryDrawer';
import ComparePanel from './components/ComparePanel';
import IteratePanel from './components/IteratePanel';
import ArenaPanel from './components/ArenaPanel';
import EvalHistoryModal from './components/EvalHistoryModal';
import McpGuideModal from './components/McpGuideModal';

const SCENARIOS = [
  { value: 'auto', label: '自动识别' },
  { value: 'coding', label: '编程' },
  { value: 'writing', label: '写作' },
  { value: 'office', label: '办公' },
  { value: 'image', label: '图像' },
  { value: 'video', label: '视频' },
  { value: 'agent', label: 'Agent' },
  { value: 'general', label: '通用' },
];

const ADAPT_MODELS = [
  { key: 'gpt', label: 'GPT' },
  { key: 'claude', label: 'Claude' },
  { key: 'deepseek', label: 'DeepSeek' },
  { key: 'doubao', label: '豆包' },
  { key: 'qwen', label: '通义' },
  { key: 'local', label: '本地开源' },
];

const EXAMPLES: Record<string, { scenario: string; text: string }> = {
  coding: {
    scenario: 'coding',
    text: '我们后端订单接口在高并发下偶尔会出现库存超卖，帮我修一下 src/order/service.py，不要改数据库表结构，也不要动支付模块，修好必须跑通现有的单元测试。',
  },
  writing: {
    scenario: 'writing',
    text: '帮我写个卖咖啡机的文案，要显得高级一点，发小红书用，500字以内，不要夸张吹嘘。',
  },
};

type TabKey = 'optimize' | 'compare' | 'iterate' | 'arena' | 'guard';

export default function App() {
  const [tab, setTab] = useState<TabKey>('optimize');
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [profiles, setProfiles] = useState<ModelProfile[]>([]);
  const [modelId, setModelId] = useState(() => localStorage.getItem('pf_model_id') || '');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [mcpOpen, setMcpOpen] = useState(false);

  const [scenario, setScenario] = useState('auto');
  const [detailLevel, setDetailLevel] = useState('fast');
  const [text, setText] = useState('');
  const [targetModels, setTargetModels] = useState<string[]>([]);

  const [running, setRunning] = useState(false);
  const [streamMeta, setStreamMeta] = useState<Record<string, any>>({});
  const [rawStream, setRawStream] = useState('');
  const [result, setResult] = useState<OptimizeResult | null>(null);
  const [lastOriginalDraft, setLastOriginalDraft] = useState('');
  const [error, setError] = useState('');

  const [comparePrefill, setComparePrefill] = useState<{ original: string; optimized: string; nonce: number } | null>(null);
  const [iteratePrefill, setIteratePrefill] = useState<{ prompt: string; nonce: number } | null>(null);
  const [compareExternal, setCompareExternal] = useState<{ data: CompareRun; nonce: number } | null>(null);
  const [iterateExternal, setIterateExternal] = useState<{ data: IterationResult; nonce: number } | null>(null);
  const [arenaExternal, setArenaExternal] = useState<{ data: ArenaRun; nonce: number } | null>(null);

  const refreshModels = async () => {
    const list = await api.models();
    setProfiles(list);
    setModelId((cur) => {
      if (cur && list.some((m) => m.id === cur)) return cur;
      const next = list[0]?.id || '';
      if (next) localStorage.setItem('pf_model_id', next);
      return next;
    });
  };

  useEffect(() => {
    api.health().then(setHealth).catch(() => {});
    refreshModels().catch(() => {});
  }, []);

  const toggleAdapt = (key: string) => {
    setTargetModels((cur) => (cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key]));
  };

  const runOptimize = async () => {
    if (!text.trim()) return;
    if (!modelId) {
      setSettingsOpen(true);
      return;
    }
    localStorage.setItem('pf_model_id', modelId);
    setRunning(true);
    setError('');
    setResult(null);
    setRawStream('');
    setStreamMeta({});
    setLastOriginalDraft(text);

    await optimizeStream(
      {
        text,
        scenario,
        detail_level: detailLevel,
        target_models: targetModels,
        model_id: modelId,
        use_bridge: true,
      },
      {
        onMeta: (m) => setStreamMeta((prev) => ({ ...prev, ...m })),
        onChunk: (delta) => setRawStream((prev) => prev + delta),
        onDone: (res) => {
          setResult(res);
          setRunning(false);
        },
        onError: (msg) => {
          setError(msg);
          setRunning(false);
        },
      },
    );
  };

  const bridgeActive = health?.bridge.optimizer_pro.analyzer_script;

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <Flame size={20} />
            </div>
            <div>
              <h1 className="text-base font-semibold text-slate-900 leading-tight">PromptForge</h1>
              <p className="text-[11px] text-slate-500 leading-tight">三档优化 × 同题盲测 × 防过拟合自动迭代 × 多模型竞技 × MCP</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`hidden md:inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border ${
                bridgeActive
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-slate-50 border-slate-200 text-slate-500'
              }`}
              title={`技能目录：${health?.bridge?.skills_dir || ''}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${bridgeActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
              {bridgeActive ? '本机技能桥接已启用' : '内置规则模式'}
            </span>
            <button
              onClick={() => setLibraryOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-100"
            >
              <BookMarked size={16} />
              <span className="hidden sm:inline">提示词库</span>
            </button>
            <button
              onClick={() => setMcpOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-100"
              title="接入 Claude Code / Cursor / WorkBuddy"
            >
              <Plug size={16} />
              <span className="hidden sm:inline">MCP 接入</span>
            </button>
            <button
              onClick={() => setSettingsOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm border border-slate-200 hover:bg-slate-50 text-slate-700"
            >
              <Settings2 size={16} />
              模型设置
            </button>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex gap-6 overflow-x-auto">
          {[
            { key: 'optimize', label: '提示词优化工坊' },
            { key: 'compare', label: '同题对比测试', icon: <FlaskConical size={14} /> },
            { key: 'iterate', label: '测试集自动迭代', icon: <Rocket size={14} /> },
            { key: 'arena', label: '多模型竞技场', icon: <Trophy size={14} /> },
            { key: 'guard', label: 'AI 编码回答体检' },
          ].map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key as TabKey)}
              className={`py-2.5 text-sm border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                tab === t.key
                  ? 'border-indigo-600 text-indigo-700 font-medium'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {tab === 'optimize' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* 左栏输入 */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-5 shadow-sm">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-slate-700">1. 选择场景</label>
                  <div className="flex gap-2 text-xs">
                    <button
                      onClick={() => {
                        setScenario(EXAMPLES.coding.scenario);
                        setText(EXAMPLES.coding.text);
                      }}
                      className="text-indigo-600 hover:underline"
                    >
                      试试编程示例
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      onClick={() => {
                        setScenario(EXAMPLES.writing.scenario);
                        setText(EXAMPLES.writing.text);
                      }}
                      className="text-indigo-600 hover:underline"
                    >
                      试试文案示例
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {SCENARIOS.map((s) => (
                    <button
                      key={s.value}
                      onClick={() => setScenario(s.value)}
                      className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                        scenario === s.value
                          ? 'bg-indigo-50 border-indigo-300 text-indigo-700 font-medium'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-slate-700">2. 粘贴你的草稿或想法</label>
                  <span className="text-xs text-slate-400">{text.length} 字</span>
                </div>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      runOptimize();
                    }
                  }}
                  placeholder="不用讲究格式，想到什么写什么。例如：「帮我写个周报，把这周做的订单优化和客户沟通写进去，给主管看，不要太啰嗦，别编数据」"
                  rows={9}
                  className="w-full px-3.5 py-3 rounded-xl border border-slate-200 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-200 resize-y"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs text-slate-600 space-y-1">
                  <span>优化深度</span>
                  <select
                    value={detailLevel}
                    onChange={(e) => setDetailLevel(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-800"
                  >
                    <option value="fast">快速（默认，轻快省费）</option>
                    <option value="pro">专业（补足场景要素）</option>
                    <option value="deep">深度（复杂拆解与兜底）</option>
                  </select>
                </label>
                <label className="text-xs text-slate-600 space-y-1">
                  <span>用哪个模型来优化</span>
                  <select
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-800"
                  >
                    {profiles.length === 0 && <option value="">请先添加模型</option>}
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1.5">
                  额外生成目标平台适配版（可选，默认只出通用三档）
                </label>
                <div className="flex flex-wrap gap-2">
                  {ADAPT_MODELS.map((m) => (
                    <button
                      key={m.key}
                      onClick={() => toggleAdapt(m.key)}
                      className={`px-2.5 py-1 rounded-lg text-xs border ${
                        targetModels.includes(m.key)
                          ? 'bg-slate-800 border-slate-800 text-white'
                          : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {error && (
                <div className="text-xs p-3 rounded-xl bg-rose-50 border border-rose-100 text-rose-700 leading-relaxed">
                  {error}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={runOptimize}
                  disabled={running || !text.trim()}
                  className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 shadow-sm"
                >
                  {running ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} />}
                  {running ? '正在锻造提示词…' : '开始优化（三档齐出）'}
                </button>
                {running && (
                  <button
                    onClick={() => window.location.reload()}
                    className="px-3 py-3 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50"
                    title="刷新页面可中断"
                  >
                    <Square size={15} />
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-400 text-center">快捷键 Ctrl / Cmd + Enter 快速开始</p>
            </div>

            {/* 右栏结果 */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm min-h-[560px]">
              {running ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-3 text-sm text-slate-700">
                    <Loader2 className="animate-spin text-indigo-600" size={18} />
                    <span>
                      正在使用 {streamMeta.model_used || '所选模型'} 锻造
                      {streamMeta.scenario_label ? `（识别为：${streamMeta.scenario_label}场景）` : ''}…
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    模型流式生成完成后，将自动解析为「三档卡片 + 改动解释 + 保护项核对报告」。下方为实时生成预览：
                  </div>
                  <pre className="bg-slate-900 text-slate-200 rounded-xl p-4 text-xs overflow-x-auto max-h-[480px] overflow-y-auto whitespace-pre-wrap break-all font-mono">
                    {rawStream || '等待模型输出第一个字…'}
                  </pre>
                </div>
              ) : result ? (
                <ResultPanel
                  result={result}
                  onUseAsDraft={(t) => {
                    setText(t);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onSaveLibrary={async (title, content) => {
                    await api.addLibrary({ title, original: lastOriginalDraft || text, optimized: content, category: result.scenario });
                  }}
                  onComparePrompt={(prompt) => {
                    setComparePrefill({
                      original: lastOriginalDraft || text,
                      optimized: prompt,
                      nonce: Date.now(),
                    });
                    setTab('compare');
                  }}
                  onIteratePrompt={(prompt) => {
                    setIteratePrefill({ prompt, nonce: Date.now() });
                    setTab('iterate');
                  }}
                />
              ) : (
                <div className="h-full min-h-[500px] flex flex-col items-center justify-center text-center px-6">
                  <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4">
                    <Sparkles size={26} />
                  </div>
                  <h3 className="text-base font-medium text-slate-800 mb-2">一句话想法进，三档专业提示词出</h3>
                  <p className="text-sm text-slate-500 max-w-md leading-relaxed mb-6">
                    左边随便写一句大白话，这里一次给你三档结果：<b>极简版</b>（≤80字随手用）、<b>标准版</b>（五要素均衡）、
                    <b>专业版</b>（含边界兜底与验收）。每处改动都会用大白话讲清原因，并用脚本核对你的数字、代码和「不要」有没有被改丢。
                  </p>
                  <div className="grid grid-cols-3 gap-3 text-left max-w-lg w-full">
                    {[
                      { t: '三档随心切', d: '投屏演示、日常对话、复杂交付各用各的粒度' },
                      { t: '同题盲测验证', d: '新版旧版同题 PK，AI 评委匿名判谁更好' },
                      { t: '自动跑分迭代', d: '一组测试题自动找短板、反复改写涨分' },
                    ].map((item) => (
                      <div key={item.t} className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                        <div className="text-xs font-medium text-slate-800 mb-1">{item.t}</div>
                        <div className="text-[11px] text-slate-500 leading-relaxed">{item.d}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'compare' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <ComparePanel
              profiles={profiles}
              defaultModelId={modelId}
              latestResult={result}
              draftText={lastOriginalDraft || text}
              externalPrefill={comparePrefill}
              externalResult={compareExternal}
              onOpenHistory={() => setHistoryOpen(true)}
            />
          </div>
        )}

        {tab === 'iterate' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <IteratePanel
              profiles={profiles}
              defaultModelId={modelId}
              defaultOptimizerModelId={modelId}
              latestResult={result}
              draftText={lastOriginalDraft || text}
              externalPrefill={iteratePrefill}
              externalResult={iterateExternal}
              onOpenHistory={() => setHistoryOpen(true)}
              onUseInWorkbench={(p) => {
                setText(p);
                setTab('optimize');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onCompareBest={(orig, best) => {
                setComparePrefill({ original: orig, optimized: best, nonce: Date.now() });
                setTab('compare');
              }}
            />
          </div>
        )}

        {tab === 'arena' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <ArenaPanel
              profiles={profiles}
              defaultModelId={modelId}
              latestResult={result}
              draftText={lastOriginalDraft || text}
              externalResult={arenaExternal}
              onOpenHistory={() => setHistoryOpen(true)}
            />
          </div>
        )}

        {tab === 'guard' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <h2 className="text-base font-medium text-slate-800 mb-3">AI 编码回答体检（防假完成 · 防弱化测试 · 防范围蔓延）</h2>
            <GuardPanel profiles={profiles} defaultModelId={modelId} />
          </div>
        )}
      </main>

      <footer className="py-4 text-center text-[11px] text-slate-400">
        PromptForge v0.3 · MIT License · 数据、评测记录与 API Key 均保存在本机
      </footer>
      <McpGuideModal open={mcpOpen} onClose={() => setMcpOpen(false)} />

      <ModelSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        profiles={profiles}
        onRefresh={refreshModels}
      />
      <LibraryDrawer
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        onLoad={(t) => {
          setText(t);
          setTab('optimize');
        }}
      />
      <EvalHistoryModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onLoadCompare={(r) => {
          setCompareExternal({ data: r, nonce: Date.now() });
          setTab('compare');
        }}
        onLoadIterate={(r) => {
          setIterateExternal({ data: r, nonce: Date.now() });
          setTab('iterate');
        }}
        onLoadArena={(r) => {
          setArenaExternal({ data: r, nonce: Date.now() });
          setTab('arena');
        }}
      />
    </div>
  );
}
