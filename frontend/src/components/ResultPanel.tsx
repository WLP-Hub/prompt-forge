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
} from 'lucide-react';
import type { OptimizeResult } from '../types';

interface Props {
  result: OptimizeResult;
  onUseAsDraft: (text: string) => void;
  onSaveLibrary: (title: string, content: string) => Promise<void>;
  onComparePrompt?: (prompt: string) => void;
  onIteratePrompt?: (prompt: string) => void;
}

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

  const copyText = async (text: string, key: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const beforeScore = result.scores?.before?.total;
  const afterScore = result.scores?.after?.total;

  return (
    <div className="space-y-5">
      {/* 顶部概览 */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 font-medium">
            场景：{result.meta.scenario_label || result.scenario}
          </span>
          {result.meta.elapsed_ms != null && (
            <span className="text-slate-500">耗时 {(result.meta.elapsed_ms / 1000).toFixed(1)}s</span>
          )}
          {report && (
            <span className="text-slate-500">
              核对引擎：{report.source === 'pro-bridge' ? '本地大师脚本桥接' : '内置保护核对器'}
            </span>
          )}
        </div>
        {beforeScore != null && afterScore != null && (
          <div className="text-xs text-slate-600 flex items-center gap-2" title={result.scores?.disclaimer}>
            结构参考分：
            <span className="line-through text-slate-400">{beforeScore}</span>
            <span className="text-emerald-600 font-medium">→ {afterScore}</span>
          </div>
        )}
      </div>

      {/* 档位 Tab */}
      <div>
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <div className="flex bg-slate-100 p-1 rounded-xl gap-1">
            {result.tiers.map((t) => (
              <button
                key={t.tier}
                onClick={() => setActiveTier(t.tier)}
                className={`px-3.5 py-1.5 rounded-lg text-sm transition-colors ${
                  current?.tier === t.tier
                    ? 'bg-white text-slate-900 shadow-sm font-medium'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
                {t.tier === 'minimal' && <span className="ml-1 text-xs text-slate-400">≤80字</span>}
              </button>
            ))}
          </div>
          {current && (
            <div className="flex items-center gap-2 text-xs">
              <span className={current.within_limit === false ? 'text-amber-600 font-medium' : 'text-slate-500'}>
                {current.tier === 'minimal' && result.language !== 'en' ? `约 ${current.char_count} 字` : `${current.char_count} 字`}
                {current.within_limit === false && '（超出80字建议精简）'}
              </span>
            </div>
          )}
        </div>

        {current && (
          <div className="border border-slate-200 rounded-xl bg-slate-50/60 overflow-hidden">
            <div className="p-4 text-[14.5px] text-slate-800 prompt-pre max-h-[420px] overflow-y-auto select-text">
              {current.content}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-white border-t border-slate-200">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => copyText(current.content, `tier-${current.tier}`)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  {copiedKey === `tier-${current.tier}` ? <Check size={14} /> : <Copy size={14} />}
                  {copiedKey === `tier-${current.tier}` ? '已复制' : '一键复制'}
                </button>
                <button
                  onClick={() => onUseAsDraft(current.content)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                  title="把当前档位填回左侧草稿框，继续迭代优化"
                >
                  <Replace size={13} />
                  作为底稿再优化
                </button>
                {onComparePrompt && (
                  <button
                    onClick={() => onComparePrompt(current.content)}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                    title="拿一道真实题目，对比原版和当前档位的实际回答"
                  >
                    <FlaskConical size={13} />
                    同题实测
                  </button>
                )}
                {onIteratePrompt && (
                  <button
                    onClick={() => onIteratePrompt(current.content)}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-violet-200 text-violet-700 hover:bg-violet-50"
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
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg text-slate-600 hover:bg-slate-100"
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
          className={`rounded-xl border p-4 ${
            report.missing_protected_tokens.length || !report.negation_preserved
              ? 'bg-amber-50/70 border-amber-200'
              : 'bg-emerald-50/60 border-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
            {report.missing_protected_tokens.length || !report.negation_preserved ? (
              <>
                <ShieldAlert size={17} className="text-amber-600" />
                <span>{report.verdict}</span>
              </>
            ) : (
              <>
                <ShieldCheck size={17} className="text-emerald-600" />
                <span>{report.verdict}</span>
              </>
            )}
            <span className="text-xs font-normal text-slate-500 ml-auto">
              已核对 {report.protected_tokens_checked} 项保护特征
            </span>
          </div>

          {!report.negation_preserved && (
            <div className="mt-2 text-xs text-rose-700">
              注意：原稿中的否定/限制词（{report.original_negations.join('、') || '无'}）在当前档位中可能减少，请人工确认语义是否被改变。
            </div>
          )}
          {report.missing_protected_tokens.length > 0 && (
            <div className="mt-2.5">
              <div className="text-xs text-slate-600 mb-1.5">
                以下原稿中的代码、路径、数字或术语未在当前档位中原样出现（极简档主动概括属正常，可按需把关键项补回）：
              </div>
              <div className="flex flex-wrap gap-1.5">
                {report.missing_protected_tokens.map((tok) => (
                  <code key={tok} className="px-1.5 py-0.5 rounded bg-white border border-amber-200 text-xs text-amber-900">
                    {tok.length > 48 ? tok.slice(0, 48) + '…' : tok}
                  </code>
                ))}
              </div>
            </div>
          )}
          <p className="mt-2.5 text-[11px] text-slate-500">{report.disclaimer}</p>
        </div>
      )}

      {/* 模型适配版 */}
      {Object.keys(result.model_adaptations).length > 0 && (
        <div className="space-y-2">
          <div className="text-sm font-medium text-slate-800">目标模型适配版</div>
          {Object.entries(result.model_adaptations).map(([m, text]) => (
            <div key={m} className="border border-slate-200 rounded-xl overflow-hidden">
              <button
                onClick={() => setShowAdapt((s) => ({ ...s, [m]: !s[m] }))}
                className="w-full flex items-center justify-between px-4 py-2.5 bg-slate-50 text-sm text-slate-700 hover:bg-slate-100"
              >
                <span className="uppercase font-medium">{m} 专用版</span>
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
                    className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 cursor-pointer"
                  >
                    {copiedKey === `adapt-${m}` ? <Check size={12} /> : <Copy size={12} />}
                    {copiedKey === `adapt-${m}` ? '已复制' : '复制'}
                  </span>
                  <ChevronDown size={16} className={`transition-transform ${showAdapt[m] ? 'rotate-180' : ''}`} />
                </div>
              </button>
              {showAdapt[m] && <div className="p-4 text-sm text-slate-800 prompt-pre">{text}</div>}
            </div>
          ))}
        </div>
      )}

      {/* 大白话改动清单 */}
      {result.changes.length > 0 && (
        <div>
          <div className="text-sm font-medium text-slate-800 mb-2.5">改了哪里，为什么更好</div>
          <div className="space-y-2.5">
            {result.changes.map((c, idx) => (
              <div key={idx} className="bg-slate-50 rounded-xl p-3.5 border border-slate-100 space-y-1.5 text-xs leading-relaxed">
                <div>
                  <span className="text-slate-500 font-medium">原稿问题：</span>
                  <span className="text-slate-700">「{c.issue}」</span>
                </div>
                <div>
                  <span className="text-slate-500 font-medium">改后写法：</span>
                  <span className="text-indigo-700">「{c.rewrite}」</span>
                </div>
                <div className="text-emerald-700">
                  <span className="font-medium">为什么更好：</span>
                  {c.why}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {result.placeholders.length > 0 && (
        <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3.5 text-xs text-indigo-900">
          <div className="font-medium mb-1">提示词中还有 {result.placeholders.length} 处需要你自己填的空：</div>
          <div className="flex flex-wrap gap-1.5 mb-1">
            {result.placeholders.map((p) => (
              <code key={p} className="bg-white px-2 py-0.5 rounded text-indigo-700">
                {p}
              </code>
            ))}
          </div>
          <span className="text-indigo-600">直接在复制出的文本里替换掉【待填：…】即可使用。</span>
        </div>
      )}

      {result.optional_question && (
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700">
          <span className="font-medium">一个可选补充问题：</span>
          {result.optional_question}
          <div className="text-slate-400 mt-1">不回答也不影响，上面的提示词现在就能直接用。</div>
        </div>
      )}
    </div>
  );
}
