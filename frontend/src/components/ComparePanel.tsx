import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  FlaskConical,
  History,
  Loader2,
  Play,
  ShieldAlert,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { api } from '../api';
import type { CompareRun, ModelProfile, OptimizeResult } from '../types';

interface Props {
  profiles: ModelProfile[];
  defaultModelId: string;
  latestResult: OptimizeResult | null;
  draftText: string;
  externalPrefill?: { original: string; optimized: string; nonce: number } | null;
  externalResult?: { data: CompareRun; nonce: number } | null;
  onOpenHistory: () => void;
}

export default function ComparePanel({
  profiles,
  defaultModelId,
  latestResult,
  draftText,
  externalPrefill,
  externalResult,
  onOpenHistory,
}: Props) {
  const [originalPrompt, setOriginalPrompt] = useState('');
  const [optimizedPrompt, setOptimizedPrompt] = useState('');
  const [testInput, setTestInput] = useState('');
  const [rubric, setRubric] = useState('');
  const [runnerModelId, setRunnerModelId] = useState(defaultModelId);
  const [judgeModelId, setJudgeModelId] = useState(defaultModelId);
  const [useJudge, setUseJudge] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CompareRun | null>(null);
  const [copied, setCopied] = useState('');
  const [showSent, setShowSent] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setRunnerModelId((cur) => cur || defaultModelId);
    setJudgeModelId((cur) => cur || defaultModelId);
  }, [defaultModelId]);

  useEffect(() => {
    if (externalPrefill) {
      setOriginalPrompt(externalPrefill.original);
      setOptimizedPrompt(externalPrefill.optimized);
      setResult(null);
    }
  }, [externalPrefill?.nonce]);

  useEffect(() => {
    if (externalResult) {
      const r = externalResult.data;
      setResult(r);
      setOriginalPrompt(r.original_prompt);
      setOptimizedPrompt(r.optimized_prompt);
      setTestInput(r.test_input);
      setRubric(r.rubric || '');
    }
  }, [externalResult?.nonce]);

  const fillExample = () => {
    setOriginalPrompt('帮我写一段咖啡机推荐文案，高级一点。');
    setOptimizedPrompt(
      '【角色】精品咖啡生活方式编辑\n【任务】根据用户给出的产品与人群素材，写一篇小红书咖啡机推荐文案\n【输入素材】{{input}}\n【要求】\n1. 面向一二线城市注重生活品质、早八通勤的职场人；\n2. 用一个具体晨间场景开场，自然融入快速预热与奶泡绵密两个卖点；\n3. 语气真诚克制，不用“奢华/极致/天花板”等空洞词，不编造参数；\n4. 输出 300 字以内正文 + 3 个备选标题。\n【交付前自检】逐项核对字数、禁用词与卖点是否齐全。',
    );
    setTestInput('半自动意式咖啡机，主打 19 秒快速预热和自动打奶泡，预算 3000 元左右，目标读者是每天早八通勤、怕麻烦的上班族。');
    setRubric('1. 是否贴合早八通勤人群；2. 是否自然融入快速预热与打奶泡卖点；3. 正文是否≤300字且附3个标题；4. 是否避开空洞夸张词。');
  };

  const run = async () => {
    if (!originalPrompt.trim() || !optimizedPrompt.trim() || !testInput.trim()) {
      setError('请把原版提示词、优化版提示词和测试题目都填写完整。');
      return;
    }
    if (!runnerModelId) {
      setError('请先在顶部「模型设置」添加模型，并在下方选择执行模型。');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.comparePrompts({
        original_prompt: originalPrompt,
        optimized_prompt: optimizedPrompt,
        test_input: testInput,
        rubric,
        runner_model_id: runnerModelId,
        judge_model_id: judgeModelId,
        use_judge: useJudge,
      });
      setResult(res);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const copy = async (text: string, key: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(''), 1500);
  };

  const judge = result?.judge;
  const verdictText =
    judge?.winner === 'optimized'
      ? '优化版提示词胜出'
      : judge?.winner === 'original'
        ? '原版提示词胜出（优化未带来正向收益）'
        : judge?.winner === 'tie'
          ? '两版表现接近（平局）'
          : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <FlaskConical size={19} className="text-indigo-600" />
            原版 vs 优化版 · 同题实测对比
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            同一道真实题目、同一个模型并发跑两遍，由 AI 评委<strong>匿名盲评</strong>（随机打乱 A/B 顺序，消除位置偏见），用实际输出验证优化是否有效。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={fillExample} className="text-xs px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100">
            填入对比示例
          </button>
          <button
            onClick={onOpenHistory}
            className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <History size={14} /> 评测历史
          </button>
        </div>
      </div>

      {/* 输入区 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50/50">
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-medium text-slate-800">原版提示词</label>
            <button
              onClick={() => setOriginalPrompt(draftText)}
              disabled={!draftText}
              className="text-xs text-indigo-600 hover:underline disabled:opacity-40"
            >
              用左侧草稿填入
            </button>
          </div>
          <textarea
            value={originalPrompt}
            onChange={(e) => setOriginalPrompt(e.target.value)}
            rows={7}
            placeholder="粘贴你原来的提示词…"
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm prompt-pre focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        <div className="border border-indigo-200 rounded-2xl p-4 bg-indigo-50/30">
          <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
            <label className="text-sm font-medium text-slate-800">优化版提示词</label>
            {latestResult && (
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-500">带入上次优化：</span>
                {latestResult.tiers.map((t) => (
                  <button
                    key={t.tier}
                    onClick={() => setOptimizedPrompt(t.content)}
                    className="px-2 py-0.5 rounded bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                  >
                    {t.label.split('（')[0]}
                  </button>
                ))}
              </div>
            )}
          </div>
          <textarea
            value={optimizedPrompt}
            onChange={(e) => setOptimizedPrompt(e.target.value)}
            rows={7}
            placeholder="粘贴优化后的提示词（也可在提示词优化工坊点「去同题对比」直接送过来）…"
            className="w-full px-3 py-2.5 rounded-xl border border-indigo-200 bg-white text-sm prompt-pre focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-slate-700">测试题目 / 实际输入（真正发给模型的题目）</label>
            <span className="text-[11px] text-slate-400">
              提示词含 {'{{input}}'} 时自动替换进去；不含时提示词作 system、本题作 user 发送
            </span>
          </div>
          <textarea
            value={testInput}
            onChange={(e) => setTestInput(e.target.value)}
            rows={3}
            placeholder="例如：半自动意式咖啡机，19 秒预热、自动打奶泡，预算 3000 元，写给早八上班族…"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <label className="md:col-span-5 text-xs text-slate-600 space-y-1">
            <span>评分关注点 / 验收标准（可选，评委重点核对这些）</span>
            <input
              value={rubric}
              onChange={(e) => setRubric(e.target.value)}
              placeholder="如：字数≤300、不得编造参数、口吻克制"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm"
            />
          </label>
          <label className="md:col-span-3 text-xs text-slate-600 space-y-1">
            <span>执行模型（写回答的模型）</span>
            <select
              value={runnerModelId}
              onChange={(e) => setRunnerModelId(e.target.value)}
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
          <label className="md:col-span-2 text-xs text-slate-600 space-y-1">
            <span>评委模型</span>
            <select
              value={judgeModelId}
              onChange={(e) => setJudgeModelId(e.target.value)}
              disabled={!useJudge}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-800 disabled:bg-slate-100"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <div className="md:col-span-2 flex items-center h-9">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input type="checkbox" checked={useJudge} onChange={(e) => setUseJudge(e.target.checked)} />
              启用 AI 盲评打分
            </label>
          </div>
        </div>

        {error && (
          <div className="text-xs p-3 rounded-xl bg-rose-50 border border-rose-100 text-rose-700">{error}</div>
        )}

        <button
          onClick={run}
          disabled={loading}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
        >
          {loading ? <Loader2 size={17} className="animate-spin" /> : <Play size={16} />}
          {loading ? '两侧正在并发执行，随后进行匿名盲评（约 10~40 秒）…' : '开始同题对比测试'}
        </button>
      </div>

      {/* 结果区 */}
      {result && (
        <div className="space-y-4">
          {judge ? (
            <div
              className={`rounded-2xl border p-5 ${
                judge.winner === 'optimized'
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : judge.winner === 'original'
                    ? 'bg-amber-50/70 border-amber-200'
                    : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center gap-4 justify-between">
                <div className="flex items-center gap-2.5">
                  <Trophy
                    size={22}
                    className={
                      judge.winner === 'optimized'
                        ? 'text-emerald-600'
                        : judge.winner === 'original'
                          ? 'text-amber-600'
                          : 'text-slate-400'
                    }
                  />
                  <div>
                    <div className="text-base font-semibold text-slate-900">{verdictText}</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      耗时 {(result.elapsed_ms / 1000).toFixed(1)}s · 评委：{result.meta.judge_model}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-5 text-sm">
                  <div className="text-center">
                    <div className="text-[11px] text-slate-500">原版得分</div>
                    <div className="text-xl font-bold text-slate-700">{judge.original_score}</div>
                  </div>
                  <div className="text-slate-300 text-xl">vs</div>
                  <div className="text-center">
                    <div className="text-[11px] text-slate-500">优化版得分</div>
                    <div className="text-xl font-bold text-indigo-700">{judge.optimized_score}</div>
                  </div>
                  <div
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                      judge.delta > 0 ? 'bg-emerald-100 text-emerald-700' : judge.delta < 0 ? 'bg-rose-100 text-rose-700' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {judge.delta > 0 ? `+${judge.delta}` : judge.delta}
                  </div>
                </div>
              </div>
              <p className="mt-3 text-sm text-slate-700 leading-relaxed">{judge.reason}</p>
              {judge.advice_for_loser && (
                <p className="mt-1.5 text-xs text-slate-600">改进方向参考：{judge.advice_for_loser}</p>
              )}
              <p className="mt-2 text-[11px] text-slate-400">{result.meta.score_disclaimer}</p>
            </div>
          ) : (
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600">
              {result.judge_error ? (
                <span className="flex items-center gap-2 text-amber-700">
                  <AlertTriangle size={15} /> {result.judge_error}
                </span>
              ) : (
                '未启用 AI 评委，下方并排展示两侧真实回答、耗时与字符长度，请直接人工对比效果。'
              )}
            </div>
          )}

          {(result.protection.missing_count > 0 || !result.protection.negation_preserved) && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 flex items-start gap-2">
              <ShieldAlert size={16} className="shrink-0 mt-0.5" />
              <div>
                提示词原意核对提醒：优化版{!result.protection.negation_preserved ? '可能减少了否定/限制词' : ''}
                {result.protection.missing_count > 0
                  ? `，有 ${result.protection.missing_count} 个保护特征未原样保留：${result.protection.missing_protected_tokens.slice(0, 8).join('、')}`
                  : ''}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              { key: 'original', title: '原版提示词输出', side: result.original, score: judge?.original_score },
              { key: 'optimized', title: '优化版提示词输出', side: result.optimized, score: judge?.optimized_score },
            ].map(({ key, title, side, score }) => (
              <div key={key} className="border border-slate-200 rounded-2xl overflow-hidden flex flex-col bg-white">
                <div className="flex items-center justify-between px-4 py-3 bg-slate-50 border-b border-slate-200">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-800">{title}</span>
                    {score != null && (
                      <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-xs font-semibold">{score} 分</span>
                    )}
                  </div>
                  <span className="text-xs text-slate-500">{(side.elapsed_ms / 1000).toFixed(1)}s</span>
                </div>
                <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>
                    注入方式：{side.mode === 'template' ? '占位符模板替换' : 'system 指令'} · 提示词 {side.prompt_chars} 字
                  </span>
                  <button
                    onClick={() => setShowSent((s) => ({ ...s, [key]: !s[key] }))}
                    className="flex items-center gap-1 text-slate-500 hover:text-indigo-600"
                  >
                    实际发送内容 <ChevronDown size={13} className={showSent[key] ? 'rotate-180' : ''} />
                  </button>
                </div>
                {showSent[key] && (
                  <div className="px-4 py-3 bg-slate-900 text-slate-300 text-[11px] space-y-2 max-h-48 overflow-y-auto">
                    <div>
                      <span className="text-slate-500">[system]</span>
                      <pre className="whitespace-pre-wrap font-sans mt-0.5">{side.sent_system}</pre>
                    </div>
                    <div>
                      <span className="text-slate-500">[user]</span>
                      <pre className="whitespace-pre-wrap font-sans mt-0.5">{side.sent_user}</pre>
                    </div>
                  </div>
                )}
                <div className="p-4 text-sm text-slate-800 prompt-pre flex-1 max-h-[520px] overflow-y-auto select-text">
                  {side.error ? (
                    <span className="text-rose-600">执行失败：{side.error}</span>
                  ) : (
                    side.output
                  )}
                </div>
                {side.output && (
                  <div className="px-4 py-2.5 border-t border-slate-100 bg-white flex justify-end">
                    <button
                      onClick={() => copy(side.output, key)}
                      className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-indigo-600"
                    >
                      {copied === key ? <Check size={13} /> : <Copy size={13} />}
                      {copied === key ? '已复制' : '复制回答'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {!result && !loading && (
        <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-400">
          <Sparkles size={26} className="mx-auto mb-3 text-slate-300" />
          提示词写得漂亮不代表模型跑出来更好。拿一道真实题目跑一遍，让输出结果说了算。
        </div>
      )}
    </div>
  );
}
