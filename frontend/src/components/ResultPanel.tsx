import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  Copy,
  FlaskConical,
  Replace,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { OptimizeResult } from '../types';

interface Props {
  result: OptimizeResult;
  onUseAsDraft: (text: string) => void;
  onSaveLibrary: (title: string, content: string) => Promise<void>;
  onComparePrompt?: (prompt: string) => void;
  onIteratePrompt?: (prompt: string) => void;
}

const TIER_STYLE: Record<string, { bar: string; dot: string; pill: string; activeCard: string }> = {
  minimal: {
    bar: 'from-amber-400 to-orange-400',
    dot: 'bg-amber-500',
    pill: 'bg-amber-50 text-amber-700 border-amber-200',
    activeCard: 'border-amber-200 ring-1 ring-amber-200/50',
  },
  standard: {
    bar: 'from-indigo-500 to-blue-500',
    dot: 'bg-indigo-500',
    pill: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    activeCard: 'border-indigo-200 ring-1 ring-indigo-200/50',
  },
  professional: {
    bar: 'from-violet-500 to-purple-500',
    dot: 'bg-violet-500',
    pill: 'bg-violet-50 text-violet-700 border-violet-200',
    activeCard: 'border-violet-200 ring-1 ring-violet-200/50',
  },
};

export default function ResultPanel({ result, onUseAsDraft, onSaveLibrary, onComparePrompt, onIteratePrompt }: Props) {
  const [activeTier, setActiveTier] = useState(result.tiers[1]?.tier || result.tiers[0]?.tier || 'standard');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showAdapt, setShowAdapt] = useState<Record<string, boolean>>({});
  const [savedMsg, setSavedMsg] = useState('');

  const current = useMemo(
    () => result.tiers.find((t) => t.tier === activeTier) || result.tiers[0],
    [result, activeTier],
  );
  const report = current ? result.protection[current.tier] : undefined;
  const tierStyle = TIER_STYLE[current?.tier || 'standard'] || TIER_STYLE.standard;

  const copyText = async (text: string, key: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const beforeScore = result.scores?.before?.total;
  const afterScore = result.scores?.after?.total;
  const hasRisk = report && (report.missing_protected_tokens.length > 0 || !report.negation_preserved);

  return (
    <div className="space-y-5 animate-fade-up">
      {/* 顶部概览信息条 */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 font-medium border border-indigo-100">
            <Sparkles size={11} />
            {result.meta.scenario_label || result.scenario}
          </span>
          {result.meta.elapsed_ms != null && (
            <span className="text-slate-500 bg-slate-100/80 px-2 py-1 rounded-md font-mono text-[11px]">
              {(result.meta.elapsed_ms / 1000).toFixed(1)}s
            </span>
          )}
          {report && (
            <span className="text-slate-400 text-[11px]">
              核对引擎：{report.source === 'pro-bridge' ? '本机大师脚本桥接' : '内置保护核对器'}
            </span>
          )}
        </div>
        {beforeScore != null && afterScore != null && (
          <div
            className="text-xs bg-emerald-50/80 text-emerald-800 px-2.5 py-1 rounded-lg border border-emerald-100 flex items-center gap-1.5"
            title={result.scores?.disclaimer}
          >
            结构参考分
            <span className="line-through text-slate-400 font-mono">{beforeScore}</span>
            <span className="font-semibold font-mono">→ {afterScore}</span>
          </div>
        )}
      </div>

      {/* 三档卡片 */}
      <div>
        <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
          <div className="flex bg-slate-100/90 p-1 rounded-2xl gap-1 border border-slate-200/60">
            {result.tiers.map((t) => {
              const active = current?.tier === t.tier;
              const ts = TIER_STYLE[t.tier] || TIER_STYLE.standard;
              return (
                <button
                  key={t.tier}
                  onClick={() => setActiveTier(t.tier)}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-[13px] transition-all flex items-center gap-2 ${
                    active ? 'bg-white text-slate-900 shadow-soft font-semibold' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full transition-opacity ${ts.dot} ${active ? 'opacity-100' : 'opacity-40'}`} />
                  {t.label}
                  {t.tier === 'minimal' && <span className="text-[10px] text-slate-400 font-normal">≤80字</span>}
                </button>
              );
            })}
          </div>
          {current && (
            <div className="flex items-center gap-2 text-xs">
              <span
                className={`px-2 py-1 rounded-lg font-mono ${
                  current.within_limit === false ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {current.tier === 'minimal' && result.language !== 'en' ? `约 ${current.char_count} 字` : `${current.char_count} 字`}
                {current.within_limit === false && ' · 略超80字'}
              </span>
            </div>
          )}
        </div>

        {current && (
          <div className={`rounded-2xl border bg-white overflow-hidden shadow-sm transition-all ${tierStyle.activeCard}`}>
            <div className={`h-1 w-full bg-gradient-to-r ${tierStyle.bar}`} />
            <div className="p-4 sm:p-5 text-[14.5px] text-slate-800 prompt-pre max-h-[440px] overflow-y-auto select-text bg-gradient-to-b from-white to-slate-50/30">
              {current.content}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50/70 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => copyText(current.content, `tier-${current.tier}`)}
                  className={`flex items-center gap-1.5 px-3.5 py-2 text-xs rounded-xl font-medium transition-all shadow-sm ${
                    copiedKey === `tier-${current.tier}`
                      ? 'bg-emerald-600 text-white'
                      : 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:shadow-glow'
                  }`}
                >
                  {copiedKey === `tier-${current.tier}` ? <Check size={14} /> : <Copy size={14} />}
                  {copiedKey === `tier-${current.tier}` ? '已复制到剪贴板' : '一键复制'}
                </button>
                <button
                  onClick={() => onUseAsDraft(current.content)}
                  className="btn-secondary px-3 py-2 text-xs"
                  title="把当前档位填回左侧草稿框，继续迭代优化"
                >
                  <Replace size={13} />
                  作为底稿再优化
                </button>
                {onComparePrompt && (
                  <button
                    onClick={() => onComparePrompt(current.content)}
                    className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-xl border border-indigo-200/80 bg-indigo-50/50 text-indigo-700 font-medium hover:bg-indigo-100/60 transition-colors"
                    title="拿一道真实题目，对比原版和当前档位的实际回答"
                  >
                    <FlaskConical size={13} />
                    同题实测
                  </button>
                )}
                {onIteratePrompt && (
                  <button
                    onClick={() => onIteratePrompt(current.content)}
                    className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-xl border border-violet-200/80 bg-violet-50/50 text-violet-700 font-medium hover:bg-violet-100/60 transition-colors"
                    title="用一组测试题跑分，自动反思迭代该提示词"
                  >
                    <Rocket size={13} />
                    跑分迭代
                  </button>
                )}
              </div>
              <button
                onClick={async () => {
                  await onSaveLibrary(`${current.label} · ${current.content.slice(0, 20)}`, current.content);
                  setSavedMsg('已存入提示词库');
                  setTimeout(() => setSavedMsg(''), 2000);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
              >
                <BookmarkPlus size={14} />
                {savedMsg || '收藏入库'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 保护项核对报告 */}
      {report && (
        <div
          className={`rounded-2xl border p-4 transition-colors ${
            hasRisk ? 'bg-amber-50/60 border-amber-200/80' : 'bg-emerald-50/50 border-emerald-200/70'
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                hasRisk ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {hasRisk ? <ShieldAlert size={18} /> : <ShieldCheck size={18} />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-800">{report.verdict}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">已逐项核对 {report.protected_tokens_checked} 项原稿保护特征</div>
            </div>
          </div>

          {!report.negation_preserved && (
            <div className="mt-3 text-xs bg-rose-50/80 border border-rose-100 rounded-xl p-2.5 text-rose-700">
              注意：原稿中的否定/限制词（{report.original_negations.join('、') || '无'}）在当前档位中可能减少，请确认语义是否被改变。
            </div>
          )}
          {report.missing_protected_tokens.length > 0 && (
            <div className="mt-3">
              <div className="text-xs text-slate-600 mb-1.5">
                以下代码、路径、数字或术语未在当前档位中原样出现（极简档概括属正常，关键项可手动补回）：
              </div>
              <div className="flex flex-wrap gap-1.5">
                {report.missing_protected_tokens.map((tok) => (
                  <code key={tok} className="px-2 py-0.5 rounded-md bg-white border border-amber-200 text-xs text-amber-900 shadow-sm font-mono">
                    {tok.length > 48 ? tok.slice(0, 48) + '…' : tok}
                  </code>
                ))}
              </div>
            </div>
          )}
          <p className="mt-3 text-[11px] text-slate-400">{report.disclaimer}</p>
        </div>
      )}

      {/* 待填占位与可选追问 */}
      {result.placeholders.length > 0 && (
        <div className="rounded-2xl bg-indigo-50/60 border border-indigo-100 p-4 text-xs text-indigo-900">
          <div className="font-semibold mb-2">提示词里预留了 {result.placeholders.length} 处信息待你填入：</div>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {result.placeholders.map((p) => (
              <code key={p} className="bg-white px-2 py-1 rounded-lg text-indigo-700 border border-indigo-100 shadow-sm">
                {p}
              </code>
            ))}
          </div>
          <span className="text-indigo-600/80">复制后把【待填：…】替换成你的实际情况即可直接使用。</span>
        </div>
      )}

      {/* 大白话改动清单（三栏对比卡） */}
      {result.changes.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="text-sm font-semibold text-slate-900">改了哪里，为什么更好</div>
            <span className="text-[11px] text-slate-400">共 {result.changes.length} 处关键优化</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {result.changes.map((c, idx) => (
              <div
                key={idx}
                className="bg-slate-50/70 hover:bg-white rounded-2xl p-4 border border-slate-200/80 hover:border-indigo-200 transition-all space-y-2.5 text-xs leading-relaxed"
              >
                <div className="flex items-start gap-2">
                  <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-md bg-rose-100/70 text-rose-600 font-semibold">原稿问题</span>
                  <span className="text-slate-600">{c.issue}</span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-md bg-indigo-100 text-indigo-700 font-semibold">改后写法</span>
                  <span className="text-indigo-900 font-medium">{c.rewrite}</span>
                </div>
                <div className="pt-2 border-t border-slate-200/60 flex items-start gap-2">
                  <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 font-semibold">收益</span>
                  <span className="text-emerald-800">{c.why}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 模型适配版 */}
      {Object.keys(result.model_adaptations).length > 0 && (
        <div className="space-y-2.5">
          <div className="text-sm font-semibold text-slate-900">目标模型专用适配版</div>
          {Object.entries(result.model_adaptations).map(([m, text]) => (
            <div key={m} className="border border-slate-200 rounded-xl overflow-hidden bg-white">
              <button
                onClick={() => setShowAdapt((s) => ({ ...s, [m]: !s[m] }))}
                className="w-full flex items-center justify-between px-4 py-3 bg-slate-50/80 text-sm text-slate-800 hover:bg-slate-100/70 transition-colors"
              >
                <span className="uppercase font-semibold tracking-wide flex items-center gap-2">
                  <span className="w-1.5 h-4 rounded-full bg-indigo-500" />
                  {m} 专用版
                </span>
                <div className="flex items-center gap-2">
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      copyText(text, `adapt-${m}`);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.stopPropagation();
                        copyText(text, `adapt-${m}`);
                      }
                    }}
                    className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-200 cursor-pointer transition-colors"
                  >
                    {copiedKey === `adapt-${m}` ? <Check size={12} /> : <Copy size={12} />}
                    {copiedKey === `adapt-${m}` ? '已复制' : '复制'}
                  </span>
                  <ChevronDown size={16} className={`transition-transform text-slate-400 ${showAdapt[m] ? 'rotate-180' : ''}`} />
                </div>
              </button>
              {showAdapt[m] && <div className="p-4 text-sm text-slate-800 prompt-pre">{text}</div>}
            </div>
          ))}
        </div>
      )}

      {result.optional_question && (
        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700">
          <span className="font-semibold text-slate-800">💡 一个可选补充问题：</span>
          {result.optional_question}
          <div className="text-slate-400 mt-1">不回答也不影响，上面的提示词现在就能直接用。</div>
        </div>
      )}
    </div>
  );
}
