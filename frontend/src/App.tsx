import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Bot,
  Briefcase,
  Check,
  ChevronDown,
  Clapperboard,
  Code2,
  Cpu,
  FlaskConical,
  Flame,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Menu,
  PenLine,
  Plug,
  Rocket,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Trophy,
  Wand2,
  X,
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
  { value: 'auto', label: '自动', icon: <Wand2 size={14} /> },
  { value: 'coding', label: '编程', icon: <Code2 size={14} /> },
  { value: 'writing', label: '写作', icon: <PenLine size={14} /> },
  { value: 'office', label: '办公', icon: <Briefcase size={14} /> },
  { value: 'image', label: '图像', icon: <ImageIcon size={14} /> },
  { value: 'video', label: '视频', icon: <Clapperboard size={14} /> },
  { value: 'agent', label: 'Agent', icon: <Bot size={14} /> },
  { value: 'general', label: '通用', icon: <Globe size={14} /> },
];

const DEPTH_OPTIONS = [
  { value: 'fast', label: '快速', desc: '轻快省费' },
  { value: 'pro', label: '专业', desc: '要素补全' },
  { value: 'deep', label: '深度', desc: '拆解兜底' },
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

const NAV_GROUPS: { label: string; items: { key: TabKey; label: string; short: string; icon: React.ReactNode }[] }[] = [
  {
    label: '创作与质检',
    items: [
      { key: 'optimize', label: '提示词优化工坊', short: '三档改写 · 原意核对', icon: <Sparkles size={17} /> },
      { key: 'guard', label: 'AI 编码体检', short: '抓假完成 · 防弱化测试', icon: <ShieldCheck size={17} /> },
    ],
  },
  {
    label: '评测实验室',
    items: [
      { key: 'compare', label: '同题盲测对比', short: '原版 vs 新版同题 PK', icon: <FlaskConical size={17} /> },
      { key: 'iterate', label: '测试集自动迭代', short: '反思改写 · 防过拟合', icon: <Rocket size={17} /> },
      { key: 'arena', label: '多模型竞技场', short: '跨模型稳定性矩阵', icon: <Trophy size={17} /> },
    ],
  },
];

const PAGE_META: Record<TabKey, { title: string; desc: string }> = {
  optimize: { title: '提示词优化工坊', desc: '一句话想法进，极简 / 标准 / 专业三档提示词出' },
  compare: { title: '同题盲测对比', desc: '同一道题同时跑原版与优化版，评委匿名打分裁决' },
  iterate: { title: '测试集自动迭代', desc: '跑分反馈驱动多轮改写，留出验证集防止背题过拟合' },
  arena: { title: '多模型竞技场', desc: '多版提示词 × 多个模型矩阵实测，找出最稳的那一版' },
  guard: { title: 'AI 编码回答体检', desc: '专抓假完成、弱化测试、伪称已运行，一键生成返工指令' },
};

const VALID_TABS: TabKey[] = ['optimize', 'compare', 'iterate', 'arena', 'guard'];

export default function App() {
  const [tab, setTab] = useState<TabKey>(() => {
    const h = window.location.hash.replace('#', '') as TabKey;
    return VALID_TABS.includes(h) ? h : 'optimize';
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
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

  const abortRef = useRef<AbortController | null>(null);
  const streamBoxRef = useRef<HTMLPreElement | null>(null);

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

  useEffect(() => {
    if (streamBoxRef.current) {
      streamBoxRef.current.scrollTop = streamBoxRef.current.scrollHeight;
    }
  }, [rawStream]);

  const activeProfile = useMemo(() => profiles.find((p) => p.id === modelId), [profiles, modelId]);
  const bridgeActive = health?.bridge.optimizer_pro.analyzer_script;

  const switchTab = (next: TabKey) => {
    setTab(next);
    setMobileNavOpen(false);
    if (window.location.hash !== `#${next}`) {
      window.history.replaceState(null, '', `#${next}`);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const fillExample = (key: 'coding' | 'writing') => {
    setScenario(EXAMPLES[key].scenario);
    setText(EXAMPLES[key].text);
    setError('');
  };

  const toggleAdapt = (key: string) => {
    setTargetModels((cur) => (cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key]));
  };

  const runOptimize = async () => {
    if (!text.trim() || running) return;
    if (!modelId) {
      setSettingsOpen(true);
      return;
    }
    localStorage.setItem('pf_model_id', modelId);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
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
      controller.signal,
    );
  };

  const stopOptimize = () => {
    abortRef.current?.abort();
    setRunning(false);
    setError('已手动停止本次生成。');
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[#0d1224] text-slate-300 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-24 -left-20 w-64 h-64 rounded-full bg-indigo-600/20 blur-3xl" />
      <div className="pointer-events-none absolute top-1/3 -right-24 w-48 h-48 rounded-full bg-violet-600/10 blur-3xl" />

      {/* 品牌区 */}
      <div className="px-5 pt-6 pb-5 relative flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 flex items-center justify-center shadow-lg shadow-indigo-500/30 ring-1 ring-white/20">
            <Flame size={22} className="text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-[17px] text-white tracking-tight">PromptForge</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-white/10 text-indigo-200 font-medium">v0.3</span>
            </div>
            <div className="text-[10px] tracking-[0.18em] text-slate-500 font-medium uppercase mt-0.5">AI Prompt Studio</div>
          </div>
        </div>
        <button onClick={() => setMobileNavOpen(false)} className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:bg-white/10">
          <X size={18} />
        </button>
      </div>

      {/* 主导航 */}
      <nav className="flex-1 overflow-y-auto px-3 space-y-6 relative">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="px-3 mb-2 text-[11px] font-medium text-slate-500 tracking-wider">{group.label}</div>
            <div className="space-y-1">
              {group.items.map((item) => {
                const active = tab === item.key;
                return (
                  <button
                    key={item.key}
                    onClick={() => switchTab(item.key)}
                    className={`w-full group flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all duration-200 ${
                      active
                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-950/60 ring-1 ring-white/10'
                        : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <span
                      className={`shrink-0 flex items-center justify-center transition-colors ${
                        active ? 'text-white' : 'text-slate-400 group-hover:text-indigo-300'
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="min-w-0">
                      <div className={`text-[13.5px] font-medium leading-tight ${active ? 'text-white' : 'text-slate-200'}`}>
                        {item.label}
                      </div>
                      <div className={`text-[11px] mt-0.5 truncate ${active ? 'text-indigo-100/80' : 'text-slate-500'}`}>
                        {item.short}
                      </div>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {/* 资源与扩展 */}
        <div>
          <div className="px-3 mb-2 text-[11px] font-medium text-slate-500 tracking-wider">资源与扩展</div>
          <div className="space-y-0.5">
            {[
              { label: '提示词库', icon: <BookMarked size={16} />, onClick: () => { setLibraryOpen(true); setMobileNavOpen(false); } },
              { label: '评测历史记录', icon: <History size={16} />, onClick: () => { setHistoryOpen(true); setMobileNavOpen(false); } },
              { label: 'MCP 接入编码助手', icon: <Plug size={16} />, onClick: () => { setMcpOpen(true); setMobileNavOpen(false); } },
            ].map((tool) => (
              <button
                key={tool.label}
                onClick={tool.onClick}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
              >
                <span className="text-slate-500">{tool.icon}</span>
                {tool.label}
              </button>
            ))}
          </div>
        </div>
      </nav>

      {/* 底部当前模型状态卡 */}
      <div className="p-3.5 relative">
        <button
          onClick={() => { setSettingsOpen(true); setMobileNavOpen(false); }}
          className="w-full text-left rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 p-3.5 transition-all group"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Cpu size={13} /> 当前模型
            </span>
            <Settings2 size={13} className="text-slate-500 group-hover:text-indigo-300 transition-colors" />
          </div>
          <div className="text-[13px] font-medium text-slate-100 truncate mb-2.5">
            {activeProfile ? activeProfile.name : '尚未配置模型 · 点击设置'}
          </div>
          <div className="flex items-center justify-between text-[10px]">
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md ${
                bridgeActive ? 'bg-emerald-500/10 text-emerald-300' : 'bg-slate-500/15 text-slate-400'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${bridgeActive ? 'bg-emerald-400' : 'bg-slate-400'}`} />
              {bridgeActive ? '大师核对已桥接' : '内置规则引擎'}
            </span>
            <span className="text-slate-500">本地运行</span>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      {/* 桌面端固定深色侧边栏 */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-[248px] z-40">{sidebarContent}</aside>

      {/* 移动端抽屉导航 */}
      {mobileNavOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex animate-fade-in">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setMobileNavOpen(false)} />
          <div className="relative w-[272px] max-w-[82vw] h-full shadow-2xl">{sidebarContent}</div>
        </div>
      )}

      {/* 右侧主工作区 */}
      <div className="flex-1 lg:pl-[248px] min-w-0 flex flex-col">
        {/* 毛玻璃吸顶顶栏 */}
        <header className="sticky top-0 z-30 h-16 bg-white/80 backdrop-blur-xl border-b border-slate-200/80">
          <div className="max-w-[1400px] mx-auto h-full px-4 sm:px-7 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <Menu size={18} />
              </button>
              <div className="min-w-0">
                <h1 className="text-[15px] font-semibold text-slate-900 truncate">{PAGE_META[tab].title}</h1>
                <p className="text-xs text-slate-500 truncate hidden sm:block">{PAGE_META[tab].desc}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span
                title={`本机技能目录：${health?.bridge?.skills_dir || ''}`}
                className={`hidden xl:inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-full border ${
                  bridgeActive
                    ? 'bg-emerald-50/80 border-emerald-200/80 text-emerald-700'
                    : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${bridgeActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                {bridgeActive ? '大师核对桥接中' : '内置核对模式'}
              </span>
              <button
                onClick={() => setHistoryOpen(true)}
                className="xl:hidden p-2 rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors"
                title="查看评测历史"
              >
                <History size={17} />
              </button>
              <button
                onClick={() => setSettingsOpen(true)}
                className="flex items-center gap-2 pl-3 pr-2.5 py-1.5 rounded-xl bg-white border border-slate-200/90 hover:border-indigo-300 hover:bg-indigo-50/30 shadow-sm text-xs sm:text-[13px] text-slate-700 transition-all"
                title="管理模型与 API Key"
              >
                <Cpu size={15} className="text-indigo-600 shrink-0" />
                <span className="max-w-[110px] sm:max-w-[170px] truncate font-medium">
                  {activeProfile ? activeProfile.name : '配置模型'}
                </span>
                <Settings2 size={13} className="text-slate-400 shrink-0" />
              </button>
            </div>
          </div>
        </header>

        {/* 工作区画布 */}
        <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-7 py-6 lg:py-8 studio-canvas">
          {tab === 'optimize' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-fade-up">
              {/* 左侧创作面板（吸顶跟随，长结果滚动时配置随手可改） */}
              <div className="lg:col-span-5 xl:col-span-4 space-y-4 lg:sticky lg:top-24">
                <div className="studio-card p-5 space-y-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                        <Sparkles size={16} />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-slate-900">创作输入</div>
                        <div className="text-[11px] text-slate-400">不用管格式，把需求说清楚就行</div>
                      </div>
                    </div>
                    {text && (
                      <button
                        onClick={() => setText('')}
                        className="flex items-center gap-1 text-xs text-slate-400 hover:text-rose-500 transition-colors px-2 py-1 rounded-lg hover:bg-rose-50"
                      >
                        <Trash2 size={13} /> 清空
                      </button>
                    )}
                  </div>

                  {/* 场景选择：4x2 图标宫格 */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-2">任务场景</label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {SCENARIOS.map((s) => {
                        const active = scenario === s.value;
                        return (
                          <button
                            key={s.value}
                            onClick={() => setScenario(s.value)}
                            className={`flex items-center justify-center gap-1 py-2 px-1.5 rounded-xl text-xs border transition-all ${
                              active
                                ? 'bg-indigo-50 border-indigo-300 text-indigo-700 font-medium shadow-sm'
                                : 'bg-white border-slate-200/80 text-slate-600 hover:border-indigo-200 hover:bg-slate-50'
                            }`}
                          >
                            <span className={active ? 'text-indigo-600' : 'text-slate-400'}>{s.icon}</span>
                            <span className="truncate">{s.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 草稿输入 */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-medium text-slate-700">草稿或一句话想法</label>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => fillExample('coding')}
                          className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 transition-colors"
                        >
                          编程示例
                        </button>
                        <button
                          onClick={() => fillExample('writing')}
                          className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 hover:bg-violet-50 hover:text-violet-600 transition-colors"
                        >
                          文案示例
                        </button>
                      </div>
                    </div>
                    <div className="relative">
                      <textarea
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        onKeyDown={(e) => {
                          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                            e.preventDefault();
                            runOptimize();
                          }
                        }}
                        placeholder="例：帮我写个周报，把这周做的订单优化和客户沟通写进去，给主管看，不要太啰嗦，别编数据…"
                        rows={8}
                        className="w-full px-3.5 py-3 rounded-xl border border-slate-200 bg-slate-50/50 text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 transition-all resize-y"
                      />
                    </div>
                    <div className="flex items-center justify-between mt-1.5 text-[11px] text-slate-400">
                      <span>{text.length} 字</span>
                      <span className="flex items-center gap-1">
                        按 <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] text-slate-500">Ctrl</kbd>
                        +
                        <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] text-slate-500">Enter</kbd>
                        开始
                      </span>
                    </div>
                  </div>

                  {/* 优化深度分段选择 */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-2">优化深度</label>
                    <div className="grid grid-cols-3 gap-2">
                      {DEPTH_OPTIONS.map((d) => {
                        const active = detailLevel === d.value;
                        return (
                          <button
                            key={d.value}
                            onClick={() => setDetailLevel(d.value)}
                            className={`rounded-xl border px-2 py-2 text-center transition-all ${
                              active
                                ? 'border-indigo-400 bg-indigo-50/70 text-indigo-700 shadow-sm ring-2 ring-indigo-500/10'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                            }`}
                          >
                            <div className="text-xs font-semibold flex items-center justify-center gap-1">
                              {d.label}
                              {active && <Check size={11} />}
                            </div>
                            <div className={`text-[10px] mt-0.5 ${active ? 'text-indigo-500' : 'text-slate-400'}`}>{d.desc}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 优化执行模型 */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">由哪个模型执行优化</label>
                    {profiles.length === 0 ? (
                      <button
                        onClick={() => setSettingsOpen(true)}
                        className="w-full rounded-xl border border-dashed border-amber-300 bg-amber-50/70 px-3.5 py-2.5 text-left text-xs text-amber-800 hover:bg-amber-50 transition-colors flex items-center justify-between"
                      >
                        <span>还没有配置模型，点击去添加（支持 DeepSeek / Ollama 免费）</span>
                        <Settings2 size={14} />
                      </button>
                    ) : (
                      <div className="relative">
                        <select
                          value={modelId}
                          onChange={(e) => {
                            setModelId(e.target.value);
                            localStorage.setItem('pf_model_id', e.target.value);
                          }}
                          className="w-full appearance-none pl-3.5 pr-9 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 transition-all cursor-pointer"
                        >
                          {profiles.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}（{p.model}）
                            </option>
                          ))}
                        </select>
                        <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      </div>
                    )}
                  </div>

                  {/* 平台适配 */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-2">
                      追加平台专用适配版 <span className="font-normal text-slate-400">（可选）</span>
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {ADAPT_MODELS.map((m) => {
                        const selected = targetModels.includes(m.key);
                        return (
                          <button
                            key={m.key}
                            onClick={() => toggleAdapt(m.key)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border transition-all ${
                              selected
                                ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {selected && <Check size={11} />}
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {error && (
                    <div className="text-xs p-3 rounded-xl bg-rose-50 border border-rose-200/70 text-rose-700 leading-relaxed flex items-start gap-2">
                      <AlertCircle size={15} className="shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button onClick={runOptimize} disabled={running || !text.trim()} className="btn-primary flex-1 py-3 text-sm">
                      {running ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} />}
                      {running ? '正在锻造三档提示词…' : '开始优化 · 三档齐出'}
                    </button>
                    {running && (
                      <button onClick={stopOptimize} className="btn-secondary px-3.5 py-3 text-rose-600 border-rose-200 hover:bg-rose-50" title="停止生成">
                        <Square size={14} className="fill-current" />
                      </button>
                    )}
                  </div>
                </div>

                {/* 隐私小提示 */}
                <div className="px-1 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                  <ShieldCheck size={13} className="text-emerald-500/80" />
                  API Key 仅存本机钥匙串 · 模型直连服务商 · 不经过第三方服务器
                </div>
              </div>

              {/* 右侧结果画布 */}
              <div className="lg:col-span-7 xl:col-span-8">
                <div className="studio-card overflow-hidden min-h-[600px] flex flex-col">
                  {/* 结果面板顶条 */}
                  <div className="px-5 sm:px-6 py-3.5 border-b border-slate-100 bg-white/70 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                      <Layers size={14} className="text-indigo-500" />
                      输出工作台
                    </div>
                    <span
                      className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium ${
                        running
                          ? 'bg-indigo-50 text-indigo-600 animate-pulse'
                          : result
                            ? 'bg-emerald-50 text-emerald-600'
                            : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {running ? '实时生成中' : result ? '锻造完成 · 已通过保护核对' : '就绪'}
                    </span>
                  </div>

                  <div className="flex-1 p-5 sm:p-6">
                    {running ? (
                      <div className="space-y-4 animate-fade-in">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 text-sm text-slate-700">
                            <Loader2 className="animate-spin text-indigo-600" size={17} />
                            <span>
                              正在由 <b className="text-indigo-700">{streamMeta.model_used || activeProfile?.name || '所选模型'}</b> 锻造
                              {streamMeta.scenario_label ? ` · 识别为「${streamMeta.scenario_label}」` : ''}
                            </span>
                          </div>
                          <span className="text-xs text-slate-400 font-mono">已接收 {rawStream.length} 字符</span>
                        </div>

                        {/* 流光进度条 */}
                        <div className="h-1 w-full rounded-full bg-indigo-100 overflow-hidden">
                          <div className="h-full w-1/2 bg-gradient-to-r from-transparent via-indigo-500 to-transparent animate-shimmer bg-[length:200%_100%]" />
                        </div>

                        {/* 终端预览窗 */}
                        <div className="rounded-2xl overflow-hidden border border-slate-800 shadow-elevated bg-[#0f172a]">
                          <div className="flex items-center justify-between px-4 py-2.5 bg-slate-800/70 border-b border-slate-700/60">
                            <div className="flex items-center gap-1.5">
                              <span className="w-2.5 h-2.5 rounded-full bg-rose-400/80" />
                              <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
                              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
                              <span className="ml-2 text-[11px] text-slate-400 font-mono">llm-stream · 实时预览</span>
                            </div>
                            <button onClick={stopOptimize} className="text-[11px] text-slate-400 hover:text-rose-300 transition-colors">
                              停止
                            </button>
                          </div>
                          <pre
                            ref={streamBoxRef}
                            className="stream-scroll p-4 text-xs text-slate-200 font-mono leading-relaxed max-h-[460px] overflow-y-auto whitespace-pre-wrap break-all"
                          >
                            {rawStream || '等待模型吐出第一个 Token…'}
                            <span className="inline-block w-1.5 h-3.5 bg-indigo-400 ml-1 align-middle animate-pulse" />
                          </pre>
                        </div>
                        <p className="text-xs text-slate-400 text-center">生成完毕后自动整理为三档卡片、改动解释与原意保护核对报告</p>
                      </div>
                    ) : result ? (
                      <ResultPanel
                        key={result.meta.elapsed_ms || `${result.tiers[0]?.char_count}-${result.changes.length}`}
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
                          switchTab('compare');
                        }}
                        onIteratePrompt={(prompt) => {
                          setIteratePrefill({ prompt, nonce: Date.now() });
                          switchTab('iterate');
                        }}
                      />
                    ) : (
                      /* 空状态 Hero */
                      <div className="h-full min-h-[520px] flex flex-col items-center justify-center text-center py-6">
                        {/* 三档扇形展开示意视觉 */}
                        <div className="relative w-72 h-36 mb-7 select-none" aria-hidden="true">
                          <div className="absolute left-0 top-5 w-36 h-24 rounded-xl bg-white border border-amber-200/90 shadow-soft -rotate-12 p-3 text-left">
                            <div className="w-8 h-1.5 rounded-full bg-amber-400 mb-2" />
                            <div className="space-y-1.5">
                              <div className="h-1.5 w-11/12 rounded bg-slate-100" />
                              <div className="h-1.5 w-4/5 rounded bg-slate-100" />
                            </div>
                            <span className="absolute bottom-2.5 left-3 text-[10px] font-semibold text-amber-500">极简</span>
                          </div>
                          <div className="absolute right-0 top-5 w-36 h-24 rounded-xl bg-white border border-violet-200/90 shadow-soft rotate-12 p-3 text-left">
                            <div className="w-9 h-1.5 rounded-full bg-violet-400 mb-2" />
                            <div className="space-y-1.5">
                              <div className="h-1.5 w-11/12 rounded bg-slate-100" />
                              <div className="h-1.5 w-9/12 rounded bg-slate-100" />
                            </div>
                            <span className="absolute bottom-2.5 right-3 text-[10px] font-semibold text-violet-500">专业</span>
                          </div>
                          <div className="absolute left-1/2 -translate-x-1/2 top-0 z-10 w-40 h-28 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-glow p-3 text-left text-white ring-4 ring-white">
                            <div className="flex gap-1 mb-2">
                              <div className="w-5 h-1.5 rounded-full bg-white/90" />
                              <div className="w-3 h-1.5 rounded-full bg-white/50" />
                            </div>
                            <div className="space-y-1.5">
                              <div className="h-1.5 w-11/12 rounded bg-white/40" />
                              <div className="h-1.5 w-10/12 rounded bg-white/40" />
                              <div className="h-1.5 w-6/12 rounded bg-white/40" />
                            </div>
                            <span className="absolute bottom-2.5 right-3 text-[10px] font-semibold">标准版</span>
                          </div>
                        </div>

                        <h3 className="text-lg font-semibold text-slate-900 tracking-tight">把粗糙想法，锻造成好用的提示词</h3>
                        <p className="text-sm text-slate-500 max-w-md leading-relaxed mt-2 mb-6">
                          一次给出三档成品，逐条讲清为什么这样改，并用规则脚本核对你的数字、代码和「不要」没有被改丢。
                        </p>

                        <div className="flex flex-wrap items-center justify-center gap-3 mb-8">
                          <button onClick={() => fillExample('coding')} className="btn-secondary px-4 py-2 text-xs text-indigo-700 border-indigo-200 bg-indigo-50/40 hover:bg-indigo-50">
                            <Code2 size={14} /> 一键填入编程示例
                          </button>
                          <button onClick={() => fillExample('writing')} className="btn-secondary px-4 py-2 text-xs text-violet-700 border-violet-200 bg-violet-50/40 hover:bg-violet-50">
                            <PenLine size={14} /> 一键填入文案示例
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-xl w-full text-left">
                          {[
                            { icon: <Layers size={16} />, t: '三档粒度随心切', d: '极简≤80字 / 标准五要素 / 专业含验收兜底' },
                            { icon: <ShieldCheck size={16} />, t: '原意保护硬核对', d: '代码、路径、数字、否定词缺失自动标黄提醒' },
                            { icon: <FlaskConical size={16} />, t: '改得好不好实测看', d: '一键带去同题盲测，或测试集自动跑分迭代' },
                          ].map((f) => (
                            <div key={f.t} className="rounded-xl bg-slate-50/80 border border-slate-100 p-3.5">
                              <div className="w-7 h-7 rounded-lg bg-white text-indigo-600 shadow-sm flex items-center justify-center mb-2.5">{f.icon}</div>
                              <div className="text-xs font-semibold text-slate-800 mb-1">{f.t}</div>
                              <div className="text-[11px] text-slate-500 leading-relaxed">{f.d}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'compare' && (
            <div className="animate-fade-up">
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
            <div className="animate-fade-up">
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
                  switchTab('optimize');
                }}
                onCompareBest={(orig, best) => {
                  setComparePrefill({ original: orig, optimized: best, nonce: Date.now() });
                  switchTab('compare');
                }}
              />
            </div>
          )}

          {tab === 'arena' && (
            <div className="animate-fade-up">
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
            <div className="studio-card p-5 sm:p-6 animate-fade-up">
              <GuardPanel profiles={profiles} defaultModelId={modelId} />
            </div>
          )}
        </main>

        <footer className="py-5 px-6 text-center text-[11px] text-slate-400 border-t border-slate-200/60 bg-white/40">
          PromptForge v0.3 · MIT 开源 · 数据、评测记录与 API Key 均保存在你的本机
        </footer>
      </div>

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
          switchTab('optimize');
        }}
      />
      <EvalHistoryModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onLoadCompare={(r) => {
          setCompareExternal({ data: r, nonce: Date.now() });
          switchTab('compare');
        }}
        onLoadIterate={(r) => {
          setIterateExternal({ data: r, nonce: Date.now() });
          switchTab('iterate');
        }}
        onLoadArena={(r) => {
          setArenaExternal({ data: r, nonce: Date.now() });
          switchTab('arena');
        }}
      />
    </div>
  );
}
