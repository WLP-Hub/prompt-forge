import React, { useEffect, useState } from 'react';
import { History, Loader2, Trash2, X } from 'lucide-react';
import { api } from '../api';
import type { ArenaRun, CompareRun, EvalHistoryItem, IterationResult } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  onLoadCompare: (r: CompareRun) => void;
  onLoadIterate: (r: IterationResult) => void;
  onLoadArena: (r: ArenaRun) => void;
}

export default function EvalHistoryModal({ open, onClose, onLoadCompare, onLoadIterate, onLoadArena }: Props) {
  const [items, setItems] = useState<EvalHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const refresh = async () => {
    setLoading(true);
    try {
      setItems(await api.evalHistory());
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) refresh();
  }, [open]);

  if (!open) return null;

  const openItem = async (id: string) => {
    try {
      const detail = await api.evalHistoryDetail(id);
      if (detail.mode === 'compare') onLoadCompare(detail);
      else if (detail.mode === 'iterate') onLoadIterate(detail);
      else onLoadArena(detail);
      onClose();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const removeItem = async (id: string) => {
    await api.deleteEvalHistory(id);
    setItems((cur) => cur.filter((x) => x.id !== id));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[82vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2 font-medium text-slate-800">
            <History size={18} className="text-indigo-600" />
            评测历史（最多保留本机最近 50 条）
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-2.5">
          {error && <div className="text-xs text-rose-600 bg-rose-50 p-3 rounded-xl">{error}</div>}
          {loading ? (
            <div className="flex items-center justify-center py-12 text-slate-500 text-sm">
              <Loader2 size={18} className="animate-spin mr-2" /> 正在读取…
            </div>
          ) : items.length === 0 ? (
            <div className="text-center text-sm text-slate-400 py-12">还没有评测记录，跑一次对比测试或自动迭代后就会出现在这里。</div>
          ) : (
            items.map((it) => (
              <div
                key={it.id}
                className="border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-3 hover:border-indigo-200 hover:bg-slate-50/70"
              >
                <button onClick={() => openItem(it.id)} className="text-left flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                        it.mode === 'compare'
                          ? 'bg-sky-50 text-sky-700'
                          : it.mode === 'arena'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-violet-50 text-violet-700'
                      }`}
                    >
                      {it.mode === 'compare' ? '同题对比' : it.mode === 'arena' ? '多模型竞技' : '自动迭代'}
                    </span>
                    {it.partial && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">中途停止·已保存最优</span>
                    )}
                    <span className="text-xs text-slate-400">
                      {new Date(it.created_at).toLocaleString('zh-CN', { hour12: false })}
                    </span>
                  </div>
                  <div className="text-sm text-slate-800 font-medium truncate">{it.title}</div>
                  <div className="text-xs text-slate-500 mt-1">
                    {it.mode === 'compare'
                      ? it.summary.original_score != null
                        ? `原版 ${it.summary.original_score} 分 vs 优化版 ${it.summary.optimized_score} 分（差值 ${it.summary.delta > 0 ? '+' : ''}${it.summary.delta}）`
                        : '未启用评委打分，仅对比回答'
                      : it.mode === 'arena'
                        ? `综合最佳「${it.summary.best_variant_label}」均分 ${it.summary.best_avg_score ?? '—'} · ${it.summary.variant_count} 版 × ${it.summary.model_count} 模型`
                        : it.summary.baseline_score != null
                          ? `基线 ${it.summary.baseline_score} → 最佳 ${it.summary.best_score}（${it.summary.delta_score >= 0 ? '+' : ''}${it.summary.delta_score}）· 第 ${(it.summary.best_round ?? 0) + 1} 轮最优 · 共完成 ${it.summary.rounds_completed} 轮`
                          : ''}
                  </div>
                </button>
                <button
                  onClick={() => removeItem(it.id)}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  title="删除这条记录"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
