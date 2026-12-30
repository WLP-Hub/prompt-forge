import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Crown,
  History,
  Layers,
  Loader2,
  Plus,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Trophy,
} from 'lucide-react';
import { api, arenaStream } from '../api';
import type { ArenaCell, ArenaRun, ModelProfile, OptimizeResult } from '../types';

interface Props {
  profiles: ModelProfile[];
  defaultModelId: string;
  latestResult: OptimizeResult | null;
  draftText: string;
  externalResult?: { data: ArenaRun; nonce: number } | null;
  onOpenHistory: () => void;
}

function scorePill(score: number | null, error: string) {
  if (error) return 'bg-rose-100 text-rose-700';
  if (score == null) return 'bg-slate-100 text-slate-400';
  if (score >= 85) return 'bg-emerald-100 text-emerald-700';
  if (score >= 60) return 'bg-amber-100 text-amber-800';
  return 'bg-rose-100 text-rose-700';
}

export default function ArenaPanel({
  profiles,
  defaultModelId,
  latestResult,
  draftText,
  externalResult,
  onOpenHistory,
}: Props) {
  const [variants, setVariants] = useState<{ label: string; prompt: string }[]>([
    { label: '方案 A', prompt: '' },
    { label: '方案 B', prompt: '' },
  ]);
  const [selectedModelIds, setSelectedModelIds] = useState<string[]>([]);
  const [testInput, setTestInput] = useState('');
  const [rubric, setRubric] = useState('');
  const [judgeModelId, setJudgeModelId] = useState(defaultModelId);
  const [useJudge, setUseJudge] = useState(true);
  const [concurrency, setConcurrency] = useState(3);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [completedCells, setCompletedCells] = useState(0);
  const [totalCells, setTotalCells] = useState(0);
  const [liveCells, setLiveCells] = useState<Record<string, ArenaCell>>({});
  const [result, setResult] = useState<ArenaRun | null>(null);
  const [selectedCellKey, setSelectedCellKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const stoppedByUser = useRef(false);

  useEffect(() => {
    setJudgeModelId((c) => c || defaultModelId);
    setSelectedModelIds((cur) => {
      if (cur.length) return cur.filter((id) => profiles.some((p) => p.id === id));
      return profiles.slice(0, 2).map((p) => p.id);
    });
  }, [profiles, defaultModelId]);

  useEffect(() => {
    if (externalResult) {
      setResult(externalResult.data);
      setVariants(externalResult.data.variants.map((v) => ({ ...v })));
      setSelectedModelIds(externalResult.data.models.map((m) => m.model_id).filter(Boolean));
      setTestInput(externalResult.data.test_input);
      setRubric(externalResult.data.rubric || '');
      setLiveCells({});
      setSelectedCellKey(null);
    }
  }, [externalResult?.nonce]);

  const toggleModel = (id: string) => {
    setSelectedModelIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  const selectedProfiles = useMemo(
    () => selectedModelIds.map((id) => profiles.find((p) => p.id === id)).filter(Boolean) as ModelProfile[],
    [selectedModelIds, profiles],
  );

  const estimatedCalls = variants.filter((v) => v.prompt.trim()).length * selectedModelIds.length * (useJudge ? 2 : 1);

  const loadTiersFromLastOptimize = () => {
    if (!latestResult) return;
    const list: { label: string; prompt: string }[] = [];
    if (draftText.trim()) list.push({ label: '原版草稿', prompt: draftText });
    for (const t of latestResult.tiers) {
      const name = t.label.split('（')[0];
      list.push({ label: name, prompt: t.content });
    }
    setVariants(list.slice(0, 6));
    setResult(null);
    setLiveCells({});
  };

  const fillExample = () => {
    setVariants([
      {
        label: '一句话直球',
        prompt: '根据下面的资料写一段活动推广文案，吸引人一点：{{input}}',
      },
      {
        label: '痛点场景型',
        prompt:
          '【角色】资深社群增长文案\n【任务】为下方活动写一段社群推广文案\n【资料】{{input}}\n【要求】1. 第一句直击目标人群的具体痛点；2. 给出明确的利益点与报名紧迫感（不虚构名额数据）；3. 150 字以内，末尾带一个清晰的行动指令。',
      },
    ]);
    setTestInput('社区公益少儿编程体验课，周六下午 2 点，面向 8-12 岁零基础孩子，免费但需要提前报名，地点在社区活动中心二楼。');
    setRubric('1. 是否准确传达时间/对象/地点/免费需报名；2. 是否吸引家长且不制造焦虑；3. 是否有明确报名行动指令。');
  };

  const run = async () => {
    const cleanVariants = variants.filter((v) => v.prompt.trim()).map((v) => ({ label: v.label.trim() || '未命名', prompt: v.prompt.trim() }));
    if (!cleanVariants.length) {
      setError('请至少填写 1 个提示词变体（做横向对比建议 2 个以上）。');
      return;
    }
    if (!selectedModelIds.length) {
      setError('请至少勾选一个参与竞技的目标模型。');
      return;
    }
    if (!testInput.trim()) {
      setError('请填写统一的测试题目。');
      return;
    }
    stoppedByUser.current = false;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError('');
    setResult(null);
    setLiveCells({});
    setSelectedCellKey(null);
    setCompletedCells(0);
    setTotalCells(cleanVariants.length * selectedModelIds.length);

    await arenaStream(
      {
        variants: cleanVariants,
        model_ids: selectedModelIds,
        test_input: testInput,
        rubric,
        judge_model_id: judgeModelId,
        use_judge: useJudge,
        concurrency,
      },
      (event, data) => {
        if (event === 'meta') {
          setTotalCells(data.total_cells || 0);
        } else if (event === 'cell_done') {
          const c: ArenaCell = data.cell;
          setLiveCells((prev) => ({ ...prev, [`${c.variant_index}-${c.column_index ?? 0}`]: c }));
          setCompletedCells(data.completed || 0);
        } else if (event === 'done') {
          setResult(data as ArenaRun);
          setLiveCells({});
          setRunning(false);
        } else if (event === 'error') {
          setError(data.message);
          setRunning(false);
        }
      },
      (msg) => {
        if (stoppedByUser.current) setError('已手动停止（未完成的格子已取消）。');
        else setError(msg);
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

  const getCell = (vIdx: number, mIdx: number): ArenaCell | undefined => {
    if (result) {
      const row = result.rows[vIdx];
      return row?.cells[mIdx];
    }
    return liveCells[`${vIdx}-${mIdx}`];
  };

  const matrixVariants = result ? result.variants : variants.filter((v) => v.prompt.trim());
  const matrixModels = result ? result.models : selectedProfiles.map((p) => ({ model_id: p.id, model_name: p.name, model_code: p.model }));

  const activeCell = useMemo(() => {
    if (!selectedCellKey) return undefined;
    const [v, m] = selectedCellKey.split('-').map(Number);
    return getCell(v, m);
  }, [selectedCellKey, result, liveCells]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Trophy size={19} className="text-indigo-600" />
            多模型竞技场 · 提示词变体 × 模型矩阵
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            同一道题同时考多个提示词版本和多个大模型，看<strong>哪版跨模型最稳</strong>、哪个模型最吃你的提示词——避免只在单一模型上“调参玄学”。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {latestResult && (
            <button onClick={loadTiersFromLastOptimize} className="flex items-center gap-1 text-xs px-3 py-2 rounded-xl bg-violet-50 text-violet-700 hover:bg-violet-100">
              <Layers size={14} /> 带入原版+三档结果
            </button>
          )}
          <button onClick={fillExample} className="text-xs px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100">
            填入竞技示例
          </button>
          <button
            onClick={onOpenHistory}
            className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <History size={14} /> 评测历史
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
        {/* 变体 */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-medium text-slate-700">提示词参赛变体（{variants.length}/6）</label>
            <button
              onClick={() => setVariants((v) => [...v, { label: `方案 ${String.fromCharCode(65 + v.length)}`, prompt: '' }])}
              disabled={variants.length >= 6}
              className="flex items-center gap-1 text-xs text-indigo-600 hover:underline disabled:opacity-40"
            >
              <Plus size={13} /> 加一版
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {variants.map((v, idx) => (
              <div key={idx} className="border border-slate-200 rounded-xl p-3 bg-slate-50/50 space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    value={v.label}
                    onChange={(e) => setVariants((cur) => cur.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium"
                    placeholder={`变体 ${idx + 1} 名称`}
                  />
                  <button
                    onClick={() => setVariants((cur) => cur.filter((_, i) => i !== idx))}
                    className="p-1.5 text-slate-400 hover:text-rose-600"
                    title="移除变体"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <textarea
                  value={v.prompt}
                  onChange={(e) => setVariants((cur) => cur.map((x, i) => (i === idx ? { ...x, prompt: e.target.value } : x)))}
                  rows={4}
                  placeholder="提示词内容，支持 {{input}} 占位符…"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs prompt-pre focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            ))}
          </div>
        </div>

        {/* 模型勾选 */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-2">
            参赛模型（已选 {selectedModelIds.length} 个，建议在「模型设置」里多配几个不同厂商/本地模型）
          </label>
          {profiles.length === 0 ? (
            <div className="text-xs text-amber-700 bg-amber-50 rounded-xl p-3">还没有模型配置，请先点右上角「模型设置」添加。</div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {profiles.map((p) => {
                const active = selectedModelIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    onClick={() => toggleModel(p.id)}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs transition-colors ${
                      active
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-indigo-300'
                    }`}
                  >
                    {active && <Check size={13} />}
                    {p.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 题目与评委 */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <label className="md:col-span-6 text-xs text-slate-600 space-y-1">
            <span className="font-medium text-slate-700">统一测试题目 *</span>
            <textarea
              value={testInput}
              onChange={(e) => setTestInput(e.target.value)}
              rows={2}
              placeholder="所有提示词和模型都要回答这道题…"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
            />
          </label>
          <label className="md:col-span-6 text-xs text-slate-600 space-y-1">
            <span className="font-medium text-slate-700">评分标准 / 关注点</span>
            <textarea
              value={rubric}
              onChange={(e) => setRubric(e.target.value)}
              rows={2}
              placeholder="评委按这些标准给每个格子的回答打分"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-slate-700">
              <input type="checkbox" checked={useJudge} onChange={(e) => setUseJudge(e.target.checked)} />
              AI 评委打分
            </label>
            <label className="flex items-center gap-1.5 text-slate-600">
              评委：
              <select
                value={judgeModelId}
                onChange={(e) => setJudgeModelId(e.target.value)}
                disabled={!useJudge}
                className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-slate-600">
              并发：
              <select
                value={concurrency}
                onChange={(e) => setConcurrency(Number(e.target.value))}
                className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800"
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <span className="text-slate-500">
            共 {variants.filter((v) => v.prompt.trim()).length}×{selectedModelIds.length} 个格子 · 预计约 <strong>{estimatedCalls}</strong> 次模型调用
          </span>
        </div>

        {error && <div className="text-xs p-3 rounded-xl bg-rose-50 border border-rose-100 text-rose-700">{error}</div>}

        <div className="flex gap-2">
          <button
            onClick={run}
            disabled={running}
            className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
          >
            {running ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} />}
            {running ? `竞技场进行中（已完成 ${completedCells}/${totalCells} 格）…` : '开赛！同题横向竞技'}
          </button>
          {running && (
            <button onClick={stop} className="px-4 py-3 rounded-xl border border-rose-200 text-rose-600 text-sm hover:bg-rose-50 flex items-center gap-1">
              <Square size={14} /> 停止
            </button>
          )}
        </div>
      </div>

      {/* 矩阵结果 */}
      {(result || Object.keys(liveCells).length > 0) && matrixVariants.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 overflow-hidden">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">得分矩阵（点击任意格子查看完整回答与点评）</h3>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded bg-emerald-200 inline-block" />≥85 优秀</span>
              <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded bg-amber-200 inline-block" />60-84 及格</span>
              <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded bg-rose-200 inline-block" />&lt;60 偏弱</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr>
                  <th className="text-left p-3 bg-slate-50 rounded-tl-xl border-b border-slate-200 min-w-[140px]">提示词变体 \ 模型</th>
                  {matrixModels.map((m, i) => (
                    <th key={i} className="p-3 bg-slate-50 border-b border-slate-200 min-w-[120px] font-medium text-slate-700">
                      {m.model_name}
                    </th>
                  ))}
                  <th className="p-3 bg-indigo-50/70 border-b border-indigo-100 font-semibold text-indigo-700 min-w-[90px]">跨模型均分</th>
                </tr>
              </thead>
              <tbody>
                {matrixVariants.map((v, vIdx) => {
                  const rowResult = result?.rows[vIdx];
                  const scores = matrixModels
                    .map((_, mIdx) => getCell(vIdx, mIdx)?.score)
                    .filter((s): s is number => s != null);
                  const liveAvg = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100 : null;
                  const avg = rowResult ? rowResult.avg_score : liveAvg;
                  const isBestRow = result?.best_variant_index === vIdx;
                  return (
                    <tr key={vIdx} className={isBestRow ? 'bg-indigo-50/30' : ''}>
                      <td className="p-3 border-b border-slate-100 font-medium text-slate-800">
                        <div className="flex items-center gap-1.5">
                          {isBestRow && <Crown size={14} className="text-amber-500 shrink-0" />}
                          <span>{v.label}</span>
                        </div>
                        {result?.stable_variant_index === vIdx && (
                          <span className="text-[10px] text-emerald-600">跨模型最稳</span>
                        )}
                      </td>
                      {matrixModels.map((_, mIdx) => {
                        const cell = getCell(vIdx, mIdx);
                        const key = `${vIdx}-${mIdx}`;
                        const selected = selectedCellKey === key;
                        return (
                          <td key={mIdx} className="p-2.5 border-b border-slate-100 text-center">
                            {cell ? (
                              <button
                                onClick={() => setSelectedCellKey(key)}
                                className={`px-3 py-2 rounded-xl min-w-[64px] font-semibold transition-shadow ${scorePill(cell.score, cell.error)} ${
                                  selected ? 'ring-2 ring-indigo-600' : 'hover:shadow'
                                }`}
                                title={cell.error || cell.reason || '点击查看详情'}
                              >
                                {cell.error ? '失败' : `${cell.score}分`}
                              </button>
                            ) : (
                              <span className="text-slate-300">{running ? '…' : '—'}</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="p-3 border-b border-slate-100 text-center font-bold text-indigo-700 bg-indigo-50/30">
                        {avg ?? '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 选中格子详情 */}
          {activeCell && (
            <div className="border border-indigo-200 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 bg-indigo-50/60 border-b border-indigo-100 flex items-center justify-between flex-wrap gap-2">
                <div className="text-xs font-medium text-slate-800">
                  「{activeCell.variant_label}」 × 「{activeCell.model_name}」
                  <span className="ml-2 text-slate-500">耗时 {(activeCell.run_ms / 1000).toFixed(1)}s · {activeCell.mode === 'template' ? '模板替换' : 'system 注入'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => setShowPrompt(!showPrompt)} className="text-xs text-indigo-600 hover:underline">
                    {showPrompt ? '收起实际提示词' : '看实际发送内容'}
                  </button>
                  <button
                    onClick={async () => {
                      await navigator.clipboard.writeText(activeCell.output);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs text-slate-700"
                  >
                    <Copy size={12} /> {copied ? '已复制' : '复制回答'}
                  </button>
                </div>
              </div>
              {showPrompt && (
                <div className="px-4 py-3 bg-slate-900 text-slate-300 text-xs space-y-1.5 max-h-40 overflow-y-auto">
                  <div>[system] {activeCell.sent_system}</div>
                  <div>[user] {activeCell.sent_user}</div>
                </div>
              )}
              <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-100">
                  <div className="font-medium text-slate-600 mb-1.5">模型实际回答：</div>
                  <div className="text-sm text-slate-800 prompt-pre max-h-64 overflow-y-auto select-text">
                    {activeCell.error || activeCell.output}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className={`px-2.5 py-1 rounded-lg font-semibold ${scorePill(activeCell.score, activeCell.error)}`}>
                      {activeCell.score != null ? `${activeCell.score} 分` : '未评分'}
                    </span>
                    <span className="text-slate-500">{activeCell.reason}</span>
                  </div>
                  {activeCell.weaknesses.length > 0 && (
                    <div className="text-amber-800 bg-amber-50 rounded-lg p-2.5">不足：{activeCell.weaknesses.join('；')}</div>
                  )}
                  {activeCell.suggestion && <div className="text-slate-600 bg-slate-50 rounded-lg p-2.5">建议：{activeCell.suggestion}</div>}
                </div>
              </div>
            </div>
          )}

          {/* 结论与排名 */}
          {result && (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {result.rankings.map((rk) => (
                  <div
                    key={rk.variant_index}
                    className={`rounded-xl border p-3.5 ${rk.rank === 1 ? 'border-amber-300 bg-amber-50/50' : 'border-slate-200 bg-slate-50/60'}`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">#{rk.rank} {rk.label}</span>
                      <span className="text-indigo-700 font-bold text-sm">{rk.avg_score} 分</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">跨模型最低分 {rk.min_score ?? '—'} 分</div>
                  </div>
                ))}
              </div>
              <div className="rounded-xl bg-indigo-50/60 border border-indigo-100 p-4 space-y-2 text-xs text-indigo-950">
                <div className="font-semibold">赛场结论</div>
                {result.insights.map((line, i) => (
                  <p key={i}>· {line}</p>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 text-[11px]">
                {result.best_variant_per_model.map((x) => (
                  <span key={x.model_id} className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600">
                    {x.model_name} 最吃「{x.best_variant_label || '—'}」({x.score ?? '—'})
                  </span>
                ))}
              </div>
              {result.protections_vs_first.some((p) => p.missing_count > 0 || !p.negation_preserved) && (
                <div className="text-xs bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-900 flex items-start gap-2">
                  <ShieldAlert size={14} className="shrink-0 mt-0.5" />
                  <span>
                    与第 1 个变体相比，部分变体存在原意保护特征差异（
                    {result.protections_vs_first
                      .filter((p) => p.missing_count > 0 || !p.negation_preserved)
                      .map((p) => `${p.variant_label} 缺 ${p.missing_count} 项`)
                      .join('，')}
                    ），给冠军版对外推广前记得看一眼保护核对。
                  </span>
                </div>
              )}
              <p className="text-[11px] text-slate-400 flex items-center gap-1">
                <AlertTriangle size={12} /> {result.meta.score_disclaimer}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
