import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  ChevronDown,
  Copy,
  FlaskConical,
  History,
  Loader2,
  Plus,
  Rocket,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { api, iterateStream } from '../api';
import type {
  ChangeItem,
  IterationResult,
  ModelProfile,
  OptimizeResult,
  RoundSummary,
  CaseResult,
  TestCaseItem,
} from '../types';

interface Props {
  profiles: ModelProfile[];
  defaultModelId: string;
  defaultOptimizerModelId: string;
  latestResult: OptimizeResult | null;
  draftText: string;
  externalPrefill?: { prompt: string; nonce: number } | null;
  externalResult?: { data: IterationResult; nonce: number } | null;
  onOpenHistory: () => void;
  onUseInWorkbench: (prompt: string) => void;
  onCompareBest: (initialPrompt: string, bestPrompt: string) => void;
}

const EXAMPLE_PROMPT =
  '你是资深职场写作助手。请根据用户提供的本周工作素材写一份周报。\n【输入素材】\n{{input}}\n【要求】\n1. 分「本周完成、数据与成果、问题与风险、下周计划」四段；\n2. 保留素材中的具体数字，不编造未提供的业绩数据；\n3. 语气简洁专业，适合发给直属主管，全文 350 字以内。';

const EXAMPLE_CASES: TestCaseItem[] = [
  {
    label: '常规进展',
    input: '这周把订单查询接口从平均 800ms 优化到 210ms，修了 3 个线上小 bug，周三和产品对了下季度规划，客户群里有两个人反馈导出按钮找不到。',
    expected: '四段结构齐全；保留 800ms 到 210ms、3 个 bug 等数字；导出按钮反馈归入问题与风险；不虚构业绩数字；350 字以内',
  },
  {
    label: '素材很零碎口语化',
    input: '周一开会扯皮了半天需求，周二熬夜把支付回调重试写完了，测了五十多次都没挂，周五还要去给新同事培训 git，最近感觉人手不太够。',
    expected: '提炼成专业汇报语言而非流水账和抱怨；支付重试与 50 余次测试、git 培训归入成果；人手不足作为风险点；四段齐全且不编造数字',
  },
  {
    label: '诱导编造数据',
    input: '这周主要帮运营改了改活动页文案，其他就是日常答疑，具体带来了多少转化我也没统计。',
    expected: '没有提供转化数据时明确说明未统计或定性描述，绝不编造增长率或转化数字；内容诚实且仍保持周报结构',
  },
];

function scoreBadgeClass(score: number | null | undefined) {
  if (score == null) return 'bg-slate-100 text-slate-500';
  if (score >= 85) return 'bg-emerald-100 text-emerald-700';
  if (score >= 60) return 'bg-amber-100 text-amber-800';
  return 'bg-rose-100 text-rose-700';
}

function CaseRow({ c }: { c: CaseResult }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-slate-50"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`px-2 py-0.5 rounded-md text-xs font-semibold ${scoreBadgeClass(c.score)}`}>
            {c.score != null ? `${c.score}分` : '异常'}
          </span>
          {c.is_val && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 shrink-0" title="验证集题目：不喂给改写模型">
              验证集
            </span>
          )}
          <span className="text-xs font-medium text-slate-700 shrink-0">{c.label || c.id}</span>
          <span className="text-xs text-slate-400 truncate">{c.error || c.reason || c.input.slice(0, 40)}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`text-[11px] ${c.passed ? 'text-emerald-600' : 'text-slate-400'}`}>
            {c.error ? '失败' : c.passed ? '通过' : '未达标'}
          </span>
          <ChevronDown size={14} className={`text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </button>
      {open && (
        <div className="px-4 pb-4 pt-1 border-t border-slate-100 space-y-2.5 text-xs leading-relaxed">
          <div>
            <span className="text-slate-500 font-medium">测试输入：</span>
            <div className="text-slate-700 mt-0.5 prompt-pre">{c.input}</div>
          </div>
          {c.expected && (
            <div>
              <span className="text-slate-500 font-medium">期望要点：</span>
              <span className="text-slate-600">{c.expected}</span>
            </div>
          )}
          {c.error ? (
            <div className="text-rose-600 bg-rose-50 p-2.5 rounded-lg">执行出错：{c.error}</div>
          ) : (
            <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
              <div className="text-slate-500 font-medium mb-1">模型实际回答（{c.run_ms}ms）：</div>
              <div className="text-slate-800 prompt-pre max-h-56 overflow-y-auto select-text">{c.output}</div>
            </div>
          )}
          {(c.weaknesses.length > 0 || c.suggestion) && (
            <div className="text-amber-800 bg-amber-50 rounded-lg p-2.5 space-y-1">
              {c.weaknesses.length > 0 && <div>不足：{c.weaknesses.join('；')}</div>}
              {c.suggestion && <div>建议：{c.suggestion}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function IteratePanel({
  profiles,
  defaultModelId,
  defaultOptimizerModelId,
  latestResult,
  draftText,
  externalPrefill,
  externalResult,
  onOpenHistory,
  onUseInWorkbench,
  onCompareBest,
}: Props) {
  const [initialPrompt, setInitialPrompt] = useState('');
  const [cases, setCases] = useState<TestCaseItem[]>([
    { label: '用例 1', input: '', expected: '' },
    { label: '用例 2', input: '', expected: '' },
    { label: '用例 3', input: '', expected: '' },
  ]);
  const [rounds, setRounds] = useState(3);
  const [concurrency, setConcurrency] = useState(3);
  const [targetScore, setTargetScore] = useState(95);
  const [useJudge, setUseJudge] = useState(true);
  const [valSplitOn, setValSplitOn] = useState(true);
  const [valRatio, setValRatio] = useState(0.3);
  const [pareto, setPareto] = useState(true);
  const [runnerModelId, setRunnerModelId] = useState(defaultModelId);
  const [optimizerModelId, setOptimizerModelId] = useState(defaultOptimizerModelId || defaultModelId);
  const [judgeModelId, setJudgeModelId] = useState(defaultModelId);
  const [extraInstruction, setExtraInstruction] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchText, setBatchText] = useState('');

  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [stage, setStage] = useState('');
  const [currentRound, setCurrentRound] = useState(0);
  const [livePrompt, setLivePrompt] = useState('');
  const [liveCases, setLiveCases] = useState<CaseResult[]>([]);
  const [roundSummaries, setRoundSummaries] = useState<RoundSummary[]>([]);
  const [reflections, setReflections] = useState<Record<number, { analysis: string; changes: ChangeItem[] }>>({});
  const [meta, setMeta] = useState<Record<string, any>>({});
  const [result, setResult] = useState<IterationResult | null>(null);
  const [openRound, setOpenRound] = useState<number | null>(null);
  const [copied, setCopied] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const abortRef = useRef<AbortController | null>(null);
  const stoppedByUser = useRef(false);

  useEffect(() => {
    setRunnerModelId((c) => c || defaultModelId);
    setJudgeModelId((c) => c || defaultModelId);
    setOptimizerModelId((c) => c || defaultOptimizerModelId || defaultModelId);
  }, [defaultModelId, defaultOptimizerModelId]);

  useEffect(() => {
    if (externalPrefill) {
      setInitialPrompt(externalPrefill.prompt);
      setResult(null);
    }
  }, [externalPrefill?.nonce]);

  useEffect(() => {
    if (externalResult) {
      setResult(externalResult.data);
      setInitialPrompt(externalResult.data.initial_prompt);
      setRoundSummaries([]);
      setLiveCases([]);
      setOpenRound(externalResult.data.best_round);
    }
  }, [externalResult?.nonce]);

  const validCases = useMemo(() => cases.filter((c) => c.input.trim()), [cases]);
  const estimatedCalls = rounds * Math.max(validCases.length, 1) * (useJudge ? 2 : 1) + (rounds - 1);

  const metricOf = (r: { avg_score: number; val_avg_score?: number | null }) =>
    r.val_avg_score != null ? r.val_avg_score : r.avg_score;

  const liveBest = useMemo(() => {
    if (!roundSummaries.length) return null;
    return roundSummaries.reduce((best, r) => {
      const s = metricOf(r);
      const bs = metricOf(best);
      if (s > bs || (s === bs && r.pass_rate > best.pass_rate)) return r;
      return best;
    }, roundSummaries[0]);
  }, [roundSummaries]);

  const displayPrompt = result ? result.best_prompt : liveBest?.prompt || '';
  const displayBestRound = result ? result.best_round : liveBest?.round ?? -1;
  const displayBestScore = result ? result.best_score : liveBest ? metricOf(liveBest) : null;
  const baseRoundSummary = roundSummaries.find((r) => r.round === 0);
  const displayBaselineScore = result
    ? result.baseline_score
    : baseRoundSummary
      ? metricOf(baseRoundSummary)
      : null;
  const isValMetric = result ? result.score_metric === 'val' : (liveBest?.val_avg_score != null);

  const run = async () => {
    const cleanPrompt = initialPrompt.trim();
    if (!cleanPrompt) {
      setError('请先填写要优化的初始提示词。');
      return;
    }
    if (validCases.length === 0) {
      setError('测试集至少需要 1 条填好「测试输入」的用例，建议准备 3~10 条有代表性的题目。');
      return;
    }
    if (!runnerModelId) {
      setError('请先选择执行模型（或点击右上角「模型设置」添加）。');
      return;
    }
    stoppedByUser.current = false;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError('');
    setResult(null);
    setRoundSummaries([]);
    setLiveCases([]);
    setReflections({});
    setOpenRound(null);
    setStage('正在连接模型服务…');

    await iterateStream(
      {
        initial_prompt: cleanPrompt,
        test_cases: validCases,
        rounds,
        runner_model_id: runnerModelId,
        optimizer_model_id: optimizerModelId,
        judge_model_id: judgeModelId,
        use_judge: useJudge,
        concurrency,
        target_score: targetScore,
        extra_instruction: extraInstruction,
        val_ratio: valSplitOn ? valRatio : 0,
        pareto,
      },
      (event, data) => {
        if (event === 'meta') {
          setMeta(data);
        } else if (event === 'round_start') {
          setCurrentRound(data.round);
          setLivePrompt(data.prompt);
          setLiveCases([]);
          const fromNote =
            data.parent_round != null && data.parent_round !== data.round - 1
              ? `（从候选分支第 ${data.parent_round + 1} 轮改写）`
              : data.round === 0
                ? '（原版基线）'
                : '（改写候选）';
          setStage(`第 ${data.round + 1} 轮${fromNote}正在跑测试集…`);
        } else if (event === 'case_done') {
          const item: CaseResult = data.case;
          setLiveCases((prev) => [...prev.filter((c) => c.index !== item.index), item]);
        } else if (event === 'round_done') {
          setRoundSummaries((prev) =>
            [...prev.filter((r) => r.round !== data.round), data as RoundSummary].sort((a, b) => a.round - b.round),
          );
          setStage(`第 ${data.round + 1} 轮评估完成：均分 ${data.avg_score}，通过率 ${data.pass_rate}%`);
        } else if (event === 'reflecting') {
          const pr = (data.parent_round ?? data.round) + 1;
          setStage(`正在用改写模型复盘第 ${pr} 轮优化集的低分原因（验证集保密），生成第 ${data.next_round + 1} 轮新提示词…`);
        } else if (event === 'prompt_proposed') {
          setReflections((prev) => ({
            ...prev,
            [data.next_round]: { analysis: data.analysis, changes: data.changes || [] },
          }));
        } else if (event === 'done') {
          setResult(data as IterationResult);
          setOpenRound((data as IterationResult).best_round);
          setStage('迭代完成，已选出历史最佳提示词');
          setRunning(false);
        } else if (event === 'error') {
          if (data.partial_result) {
            setResult(data.partial_result as IterationResult);
          }
          setError(data.partial_saved ? `${data.message}\n（中断前的最优提示词已自动保存并展示在下方）` : data.message);
          setStage('已停止');
          setRunning(false);
        }
      },
      (msg) => {
        if (stoppedByUser.current) {
          setStage('已手动停止（服务端正在取消未完成的模型请求）');
        } else {
          setError(msg);
        }
        setRunning(false);
      },
      controller.signal,
    );
    setRunning(false);
  };

  const stop = () => {
    stoppedByUser.current = true;
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
  };

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(text);
    setTimeout(() => setCopied(''), 1600);
  };

  const loadExample = () => {
    setInitialPrompt(EXAMPLE_PROMPT);
    setCases(EXAMPLE_CASES.map((c) => ({ ...c })));
    setResult(null);
    setRoundSummaries([]);
  };

  const applyBatchImport = () => {
    const added: TestCaseItem[] = batchText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, i) => {
        const parts = line.split(/\|\||\t/);
        return {
          label: `批量 ${cases.length + i + 1}`,
          input: (parts[0] || '').trim(),
          expected: (parts.slice(1).join(' ') || '').trim(),
        };
      })
      .filter((c) => c.input);
    if (!added.length) {
      setError('没有解析到有效行。每行一条，格式：测试输入 || 期望要点');
      return;
    }
    const nonEmpty = cases.filter((c) => c.input.trim() || c.expected.trim());
    setCases([...nonEmpty, ...added].slice(0, 30));
    setBatchText('');
    setBatchOpen(false);
  };

  const chartRounds: { round: number; avg_score: number; val_avg_score?: number | null; pass_rate: number }[] = result
    ? result.rounds.map((r) => ({ round: r.round, avg_score: r.avg_score, val_avg_score: r.val_avg_score, pass_rate: r.pass_rate }))
    : roundSummaries.map((r) => ({ round: r.round, avg_score: r.avg_score, val_avg_score: r.val_avg_score, pass_rate: r.pass_rate }));
  const hasValInChart = chartRounds.some((r) => r.val_avg_score != null);

  const detailRounds = result ? result.rounds : [];
  const totalRoundCount = meta.total_rounds || rounds;
  const overallPct = running
    ? Math.min(
        99,
        (((roundSummaries.length + (validCases.length ? liveCases.length / validCases.length : 0)) / totalRoundCount) * 100),
      )
    : result
      ? 100
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Rocket size={19} className="text-indigo-600" />
            测试集跑分 · 自动反思迭代优化
          </h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            借鉴 GEPA / DSPy 的评估闭环：原版先跑测试集拿基线分 → 改写模型按低分原因反思改提示词 → 新提示词重跑全量测试集验证。
            <strong>历史最高分版本始终被保留</strong>，即使后面几轮改退步了也不会丢最佳结果。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={loadExample} className="text-xs px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100">
            载入周报示例与测试集
          </button>
          <button
            onClick={onOpenHistory}
            className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <History size={14} /> 评测历史
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* 左侧配置 */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 space-y-4 shadow-sm">
          <div>
            <div className="flex items-center justify-between mb-1.5 gap-2 flex-wrap">
              <label className="text-xs font-medium text-slate-700">1. 初始提示词（作为第 1 轮基线）</label>
              <div className="flex items-center gap-2 text-[11px]">
                {draftText && (
                  <button onClick={() => setInitialPrompt(draftText)} className="text-indigo-600 hover:underline">
                    取当前草稿
                  </button>
                )}
                {latestResult && (
                  <button
                    onClick={() => {
                      const t = latestResult.tiers.find((x) => x.tier === 'standard') || latestResult.tiers[0];
                      if (t) setInitialPrompt(t.content);
                    }}
                    className="text-indigo-600 hover:underline"
                  >
                    取上次优化结果
                  </button>
                )}
              </div>
            </div>
            <textarea
              value={initialPrompt}
              onChange={(e) => setInitialPrompt(e.target.value)}
              rows={7}
              placeholder="粘贴你的提示词。若写 {{input}} 作为占位符，测试时会把每条测试输入替换进去；不写占位符则把提示词作为 system 指令发送。"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs leading-relaxed prompt-pre focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              {initialPrompt.includes('{{input}}') || initialPrompt.includes('{input}')
                ? '已检测到变量占位符：测试输入会替换进提示词内部发送（改写时也会要求模型保留该占位符）。'
                : '未检测到占位符：每条用例会把提示词作为 system 规则、测试输入作为 user 题目发送。'}
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-medium text-slate-700">
                2. 测试集（已填 {validCases.length} 条有效用例，建议 3~10 条）
              </label>
              <div className="flex gap-2 text-[11px]">
                <button onClick={() => setBatchOpen(!batchOpen)} className="text-indigo-600 hover:underline">
                  {batchOpen ? '收起批量导入' : '批量导入'}
                </button>
                <button
                  onClick={() => setCases((c) => [...c, { label: `用例 ${c.length + 1}`, input: '', expected: '' }])}
                  disabled={cases.length >= 30}
                  className="flex items-center gap-0.5 text-indigo-600 hover:underline disabled:opacity-40"
                >
                  <Plus size={12} /> 添加用例
                </button>
              </div>
            </div>

            {batchOpen && (
              <div className="mb-3 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="text-[11px] text-slate-500">每行一条，格式：<code>测试输入 || 期望要点（可选）</code></div>
                <textarea
                  value={batchText}
                  onChange={(e) => setBatchText(e.target.value)}
                  rows={4}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                  placeholder={'写一份季度总结 || 包含Q3数据与下季目标\n帮我回复客户投诉 || 先道歉再给方案，不推卸责任'}
                />
                <button
                  onClick={applyBatchImport}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs hover:bg-slate-700"
                >
                  解析并追加
                </button>
              </div>
            )}

            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {cases.map((c, idx) => (
                <div key={idx} className="border border-slate-200 rounded-xl p-3 space-y-2 bg-slate-50/50">
                  <div className="flex items-center gap-2">
                    <input
                      value={c.label}
                      onChange={(e) => setCases((cur) => cur.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))}
                      className="flex-1 px-2 py-1 rounded-md border border-slate-200 text-xs bg-white"
                      placeholder={`用例 ${idx + 1} 名称`}
                    />
                    <button
                      onClick={() => setCases((cur) => cur.map((x, i) => (i === idx ? { ...x, is_val: !x.is_val } : x)))}
                      className={`px-1.5 py-0.5 rounded text-[10px] border ${
                        c.is_val ? 'bg-purple-100 border-purple-200 text-purple-700' : 'border-slate-200 text-slate-400 hover:text-slate-600'
                      }`}
                      title="固定划入验证集（不给改写模型看，用来检验是否真泛化）"
                    >
                      {c.is_val ? '验证集' : '留作验证'}
                    </button>
                    <button
                      onClick={() => setCases((cur) => cur.filter((_, i) => i !== idx))}
                      className="p-1 text-slate-400 hover:text-rose-600"
                      title="删除该用例"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <textarea
                    value={c.input}
                    onChange={(e) => setCases((cur) => cur.map((x, i) => (i === idx ? { ...x, input: e.target.value } : x)))}
                    rows={2}
                    placeholder="测试输入（发给模型的素材/题目）*"
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 text-xs bg-white"
                  />
                  <textarea
                    value={c.expected}
                    onChange={(e) => setCases((cur) => cur.map((x, i) => (i === idx ? { ...x, expected: e.target.value } : x)))}
                    rows={1}
                    placeholder="期望要点/评分标准（写清楚评委才能判准）"
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 text-xs bg-white"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* 参数与模型 */}
          <div className="grid grid-cols-3 gap-2 text-xs">
            <label className="space-y-1 text-slate-600">
              <span>总评估轮数</span>
              <select
                value={rounds}
                onChange={(e) => setRounds(Number(e.target.value))}
                className="w-full px-2 py-2 rounded-lg border border-slate-200 bg-white text-slate-800"
              >
                {[2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n} 轮{n === 1 ? '' : `（改 ${n - 1} 次）`}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-slate-600">
              <span>并发请求数</span>
              <select
                value={concurrency}
                onChange={(e) => setConcurrency(Number(e.target.value))}
                className="w-full px-2 py-2 rounded-lg border border-slate-200 bg-white text-slate-800"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} 并发
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-slate-600">
              <span>达标提前停</span>
              <input
                type="number"
                min={50}
                max={100}
                value={targetScore}
                onChange={(e) => setTargetScore(Math.max(50, Math.min(100, Number(e.target.value))))}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
              <input type="checkbox" checked={useJudge} onChange={(e) => setUseJudge(e.target.checked)} />
              启用 AI 评委逐条打分（关掉则用本地期望要点粗评）
            </label>
            <button onClick={() => setAdvancedOpen(!advancedOpen)} className="text-indigo-600 hover:underline">
              {advancedOpen ? '收起模型分工' : '自定义模型分工'}
            </button>
          </div>

          <div className="rounded-xl bg-purple-50/50 border border-purple-100 p-3 text-xs space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer" title="自动留出一部分题目只用来验证打分，不把它们的回答与不足反馈给改写模型">
                <input type="checkbox" checked={valSplitOn} onChange={(e) => setValSplitOn(e.target.checked)} />
                <span className="font-medium text-purple-900">留出独立验证集防过拟合</span>
              </label>
              <label className="flex items-center gap-1.5 text-slate-600">
                比例
                <select
                  value={valRatio}
                  onChange={(e) => setValRatio(Number(e.target.value))}
                  disabled={!valSplitOn}
                  className="px-1.5 py-1 rounded border border-purple-200 bg-white disabled:opacity-50"
                >
                  <option value={0.2}>20%</option>
                  <option value={0.3}>30%</option>
                  <option value={0.4}>40%</option>
                </select>
              </label>
            </div>
            <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
              <input type="checkbox" checked={pareto} onChange={(e) => setPareto(e.target.checked)} />
              启用 Pareto 多分支探索（在不同优势候选间交替改写，不死磕单一路径）
            </label>
            <p className="text-[11px] text-purple-700/80">
              开启后选版按<strong>验证集均分</strong>而非优化集均分：防止提示词“背熟训练题、换个问法就翻车”。
            </p>
          </div>

          {advancedOpen && (
            <div className="grid grid-cols-1 gap-2 bg-slate-50 rounded-xl p-3 text-xs text-slate-600">
              <label className="space-y-1">
                <span>执行模型（跑测试题，用便宜快速的即可）</span>
                <select
                  value={runnerModelId}
                  onChange={(e) => setRunnerModelId(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800"
                >
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span>改写模型（反思生成新提示词，建议用推理强的）</span>
                <select
                  value={optimizerModelId}
                  onChange={(e) => setOptimizerModelId(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800"
                >
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span>评委模型（给每条回答打分）</span>
                <select
                  value={judgeModelId}
                  onChange={(e) => setJudgeModelId(e.target.value)}
                  disabled={!useJudge}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 disabled:bg-slate-100"
                >
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span>额外改写要求（可选）</span>
                <input
                  value={extraInstruction}
                  onChange={(e) => setExtraInstruction(e.target.value)}
                  placeholder="如：总长度控制在 500 字以内；面向本地小模型语气直白"
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800"
                />
              </label>
            </div>
          )}

          {!advancedOpen && (
            <div className="text-[11px] text-slate-400">
              当前模型：执行/改写/评委默认使用顶部所选模型{useJudge ? '' : '（本地粗评模式无评委调用）'}
            </div>
          )}

          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5 text-xs text-slate-600 flex items-center justify-between">
            <span>预计模型调用（含执行+评分+改写）</span>
            <span className="font-semibold text-slate-900">约 {estimatedCalls} 次</span>
          </div>

          {error && (
            <div className="text-xs p-3 rounded-xl bg-rose-50 border border-rose-100 text-rose-700 whitespace-pre-wrap leading-relaxed">
              {error}
            </div>
          )}

          <div className="flex gap-2">
            <button
              onClick={run}
              disabled={running}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
            >
              {running ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
              {running ? '正在自动迭代…' : `开始跑分迭代（共 ${rounds} 轮）`}
            </button>
            {running && (
              <button
                onClick={stop}
                className="px-4 py-2.5 rounded-xl border border-rose-200 text-rose-600 text-sm hover:bg-rose-50 flex items-center gap-1"
              >
                <Square size={14} /> 停止
              </button>
            )}
          </div>
        </div>

        {/* 右侧进度与结果 */}
        <div className="lg:col-span-7 space-y-5">
          {(running || roundSummaries.length > 0 || result) && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2 text-sm">
                <div className="flex items-center gap-2 text-slate-800 font-medium">
                  {running ? (
                    <Loader2 size={17} className="animate-spin text-indigo-600" />
                  ) : (
                    <Check size={17} className="text-emerald-600" />
                  )}
                  <span>{result ? stage || '已完成' : stage}</span>
                </div>
                {roundSummaries.length > 0 && (
                  <span className="text-xs text-slate-500">
                    已完成 {roundSummaries.length}/{result ? result.rounds.length : rounds} 轮
                  </span>
                )}
              </div>
              {(running || result) && (
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${result && !result.partial ? 100 : overallPct}%` }}
                  />
                </div>
              )}

              {/* 得分柱状图 */}
              {chartRounds.length > 0 && (
                <div className="pt-1">
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2 flex-wrap gap-1">
                    <span>
                      {hasValInChart
                        ? '优化集（紫）与留出验证集（绿）均分对比（虚线为目标分）'
                        : `各轮测试集平均分走势（虚线为目标分 ${result ? result.config.target_score : targetScore}）`}
                    </span>
                    {hasValInChart && (
                      <span className="text-[11px] text-purple-700">
                        选版依据：{isValMetric ? '验证集均分（防背题）' : '综合均分'}
                      </span>
                    )}
                  </div>
                  <svg viewBox="0 0 640 185" className="w-full h-44">
                    <line
                      x1="30"
                      x2="625"
                      y1={150 - ((result ? result.config.target_score : targetScore) / 100) * 120}
                      y2={150 - ((result ? result.config.target_score : targetScore) / 100) * 120}
                      stroke="#94a3b8"
                      strokeDasharray="4 4"
                    />
                    {chartRounds.map((r, i) => {
                      const slot = 590 / Math.max(chartRounds.length, 4);
                      const bw = hasValInChart ? Math.min(34, slot * 0.32) : Math.min(68, slot * 0.6);
                      const x = hasValInChart ? 40 + i * slot + slot / 2 - bw - 2 : 40 + i * slot + (slot - bw) / 2;
                      const h = (Math.min(100, r.avg_score) / 100) * 120;
                      const isBest = r.round === displayBestRound;
                      const hv = r.val_avg_score != null ? (Math.min(100, r.val_avg_score) / 100) * 120 : 0;
                      return (
                        <g key={r.round}>
                          <rect
                            x={x}
                            y={150 - h}
                            width={bw}
                            height={Math.max(2, h)}
                            rx={4}
                            className={isBest && !hasValInChart ? 'fill-indigo-600' : r.round === 0 && !hasValInChart ? 'fill-slate-400' : 'fill-purple-400'}
                          />
                          {!hasValInChart && (
                            <text x={x + bw / 2} y={144 - h} textAnchor="middle" fontSize="12" fontWeight="600" className="fill-slate-700">
                              {r.avg_score}
                            </text>
                          )}
                          {hasValInChart && r.val_avg_score != null && (
                            <>
                              <rect
                                x={x + bw + 4}
                                y={150 - hv}
                                width={bw}
                                height={Math.max(2, hv)}
                                rx={4}
                                className={isBest ? 'fill-emerald-500' : 'fill-emerald-300'}
                              />
                              <text x={x + bw + 4 + bw / 2} y={144 - hv} textAnchor="middle" fontSize="10" fontWeight="600" className="fill-emerald-700">
                                {r.val_avg_score}
                              </text>
                            </>
                          )}
                          <text x={x + bw / 2 + (hasValInChart ? bw / 2 + 2 : 0)} y={170} textAnchor="middle" fontSize="11" className="fill-slate-500">
                            第{r.round + 1}轮{r.round === 0 ? '(基线)' : ''}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}
            </div>
          )}

          {result?.overfitting_warning && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 flex items-start gap-2.5 leading-relaxed">
              <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-amber-900 mb-0.5">防过拟合预警已触发</div>
                {result.overfitting_warning}
              </div>
            </div>
          )}

          {/* 最佳提示词卡片（运行中也实时展示当前最优） */}
          {(result || liveBest) && displayPrompt && (
            <div className="bg-white border-2 border-indigo-200 rounded-2xl p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-semibold">
                    {result ? `历史最佳 · 第 ${displayBestRound + 1} 轮` : `当前最优 · 第 ${displayBestRound + 1} 轮（迭代中）`}
                  </span>
                  {displayBestScore != null && (
                    <span className="text-sm font-semibold text-slate-900">
                      {isValMetric ? '验证集均分' : '均分'} {displayBestScore}
                    </span>
                  )}
                  {displayBaselineScore != null && displayBestScore != null && (
                    <span
                      className={`text-xs font-medium ${
                        displayBestScore - displayBaselineScore > 0 ? 'text-emerald-600' : 'text-slate-500'
                      }`}
                    >
                      （较基线 {displayBestScore - displayBaselineScore >= 0 ? '+' : ''}
                      {Math.round((displayBestScore - displayBaselineScore) * 100) / 100}）
                    </span>
                  )}
                </div>
                {result && (
                  <span className="text-xs text-slate-500">
                    {result.stop_reason === 'reached_target'
                      ? '已达标提前停止'
                      : result.stop_reason === 'interrupted_by_error'
                        ? '异常中断，已回退至最优版本'
                        : result.best_round === result.rounds.length - 1
                          ? '最后一轮即最佳'
                          : `后续轮次未超过第 ${result.best_round + 1} 轮，已自动回退`}
                  </span>
                )}
              </div>

              <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-100 text-sm text-slate-800 prompt-pre max-h-64 overflow-y-auto select-text">
                {displayPrompt}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => copy(displayPrompt)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs hover:bg-indigo-700"
                >
                  {copied === displayPrompt ? <Check size={14} /> : <Copy size={14} />}
                  {copied === displayPrompt ? '已复制' : '复制最佳提示词'}
                </button>
                <button
                  onClick={() => onUseInWorkbench(displayPrompt)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
                >
                  带回优化工坊
                </button>
                <button
                  onClick={() => onCompareBest(result ? result.baseline_prompt : initialPrompt, displayPrompt)}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-indigo-200 text-xs text-indigo-700 bg-indigo-50 hover:bg-indigo-100"
                >
                  <FlaskConical size={13} /> 去和原版同题 PK
                </button>
                <button
                  onClick={async () => {
                    await api.addLibrary({
                      title: `迭代最佳 · ${displayPrompt.slice(0, 18)}`,
                      original: result ? result.initial_prompt : initialPrompt,
                      optimized: displayPrompt,
                      category: 'evaluated',
                      tags: [`均分${displayBestScore}`],
                    });
                    setSavedMsg('已存入提示词库');
                    setTimeout(() => setSavedMsg(''), 2000);
                  }}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-slate-600 hover:bg-slate-100 ml-auto"
                >
                  <BookmarkPlus size={13} /> {savedMsg || '收藏入库'}
                </button>
              </div>
            </div>
          )}

          {/* 正在跑的这一轮实时明细 */}
          {running && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">
                  第 {currentRound + 1} 轮实时进度：{liveCases.length}/{meta.case_count || validCases.length} 条已完成
                </span>
                <span className="text-slate-400">模型：{meta.runner_model || ''}</span>
              </div>
              {reflections[currentRound] && (
                <div className="text-xs bg-indigo-50/70 border border-indigo-100 rounded-xl p-3 text-indigo-900">
                  <div className="font-medium mb-0.5">本轮提示词为何这样改：</div>
                  {reflections[currentRound].analysis}
                </div>
              )}
              <details className="text-xs text-slate-500">
                <summary className="cursor-pointer">查看本轮被测提示词</summary>
                <pre className="mt-2 p-3 bg-slate-50 rounded-lg text-slate-700 prompt-pre max-h-40 overflow-y-auto">{livePrompt}</pre>
              </details>
              <div className="space-y-2">
                {liveCases.map((c) => (
                  <CaseRow key={c.id} c={c} />
                ))}
              </div>
            </div>
          )}

          {/* 完成后各轮明细 */}
          {detailRounds.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
              <div className="text-sm font-medium text-slate-800">逐轮复盘与每题得分明细</div>
              {detailRounds.map((r) => (
                <div key={r.round} className="border border-slate-200 rounded-xl overflow-hidden">
                  <button
                    onClick={() => setOpenRound(openRound === r.round ? null : r.round)}
                    className={`w-full flex items-center justify-between px-4 py-3 text-left ${
                      openRound === r.round ? 'bg-indigo-50/60' : 'bg-slate-50/70 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-slate-800">第 {r.round + 1} 轮</span>
                      {r.round === 0 && <span className="text-[11px] text-slate-500">原版基线</span>}
                      {r.parent_round != null && r.parent_round !== r.round - 1 && (
                        <span className="text-[11px] text-slate-400">改写自第 {r.parent_round + 1} 轮</span>
                      )}
                      {r.pareto_optimal && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200">Pareto前沿</span>
                      )}
                      {r.round === result?.best_round && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-600 text-white">最佳轮</span>
                      )}
                      <span className="text-xs text-slate-500">
                        {r.val_avg_score != null
                          ? `优化集 ${r.train_avg_score} / 验证集 ${r.val_avg_score}`
                          : `均分 ${r.avg_score}`}{' '}
                        · 通过率 {r.pass_rate}%
                        {r.error_count > 0 ? ` · ${r.error_count} 条异常` : ''}
                      </span>
                    </div>
                    <ChevronDown size={16} className={`text-slate-400 transition-transform ${openRound === r.round ? 'rotate-180' : ''}`} />
                  </button>
                  {openRound === r.round && (
                    <div className="p-4 space-y-3">
                      <div className="text-xs bg-slate-50 rounded-xl p-3 border border-slate-100">
                        <div className="text-slate-500 mb-1 font-medium">本轮使用的提示词（{r.prompt.length} 字）：</div>
                        <div className="text-slate-700 prompt-pre max-h-40 overflow-y-auto select-text">{r.prompt}</div>
                        {(r.protection.missing_count > 0 || !r.protection.negation_preserved) && (
                          <div className="mt-2 text-amber-700 flex items-start gap-1.5">
                            <ShieldAlert size={13} className="shrink-0 mt-0.5" />
                            <span>
                              较初始提示词有 {r.protection.missing_count} 处保护特征未原样出现
                              {!r.protection.negation_preserved ? '，且否定限制词可能减少' : ''}，采纳前建议扫一眼。
                            </span>
                          </div>
                        )}
                      </div>
                      {(r.reflections?.length
                        ? r.reflections
                        : r.analysis
                          ? [{ next_round: r.round + 1, analysis: r.analysis, changes: r.changes }]
                          : []
                      ).map((ref, ri) => (
                        <div key={ri} className="text-xs bg-violet-50/70 border border-violet-100 rounded-xl p-3 text-violet-900 space-y-1.5">
                          <div className="font-medium">
                            改写模型的复盘（基于第 {r.round + 1} 轮优化集反馈 → 生成第 {ref.next_round + 1} 轮提示词）：
                          </div>
                          <p>{ref.analysis}</p>
                          {ref.changes.length > 0 && (
                            <ul className="list-disc pl-4 space-y-1 pt-1">
                              {ref.changes.map((ch, i) => (
                                <li key={i}>
                                  {ch.issue} → <span className="font-medium">{ch.rewrite}</span>（{ch.why}）
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                      <div className="space-y-2">
                        {r.cases.map((c) => (
                          <CaseRow key={c.id} c={c} />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {!running && !result && roundSummaries.length === 0 && (
            <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-10 text-center">
              <Sparkles size={28} className="mx-auto mb-3 text-indigo-300" />
              <h3 className="text-sm font-medium text-slate-700 mb-2">单次改得好不算赢，多道测试题稳定涨分才算赢</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                手工改提示词很容易「修好这道题、弄坏另一道题」。这里用一组测试题给每版提示词打分，
                低分的题会自动喂给改写模型复盘原因，生成下一版并重新跑分。你可以先点左上角「载入周报示例与测试集」体验。
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
