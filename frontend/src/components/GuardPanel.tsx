import React, { useState } from 'react';
import { AlertTriangle, Copy, Loader2, SearchCheck, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import type { GuardResult, ModelProfile } from '../types';

interface Props {
  profiles: ModelProfile[];
  defaultModelId: string;
}

export default function GuardPanel({ profiles, defaultModelId }: Props) {
  const [originalTask, setOriginalTask] = useState('');
  const [aiOutput, setAiOutput] = useState('');
  const [useLlm, setUseLlm] = useState(false);
  const [modelId, setModelId] = useState(defaultModelId);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<GuardResult | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.guard({ ai_output: aiOutput, original_task: originalTask, model_id: modelId, use_llm: useLlm });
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
    setTimeout(() => setCopied(null), 1600);
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 text-xs text-slate-600 leading-relaxed">
        把 AI 编程助手刚返回给你的代码或回复粘贴到下面，帮你抓 <b>假完成（留 TODO）</b>、<b>弱化测试（跳用例/删断言）</b>、
        <b>伪称已运行</b>、<b>范围蔓延</b> 等问题，并一键生成可以直接发回给它的纠偏指令。不勾「AI 深度复核」也能免费秒检常见线索。
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-3">
          <label className="block text-xs text-slate-600 space-y-1">
            <span>原本让它完成的任务（选填，填了更容易判断有没有范围蔓延）</span>
            <input
              value={originalTask}
              onChange={(e) => setOriginalTask(e.target.value)}
              placeholder="例：只修复 src/utils/date.ts 里的时区 bug，不要动其他文件"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white"
            />
          </label>
          <textarea
            value={aiOutput}
            onChange={(e) => setAiOutput(e.target.value)}
            placeholder="粘贴 AI 返回的代码、改动 diff 或它的总结说明…"
            rows={12}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={useLlm} onChange={(e) => setUseLlm(e.target.checked)} />
                AI 深度语义复核
              </label>
              {useLlm && (
                <select
                  value={modelId}
                  onChange={(e) => setModelId(e.target.value)}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="">选择模型</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <button
              onClick={run}
              disabled={loading || !aiOutput.trim()}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm hover:bg-slate-800 disabled:opacity-50"
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <SearchCheck size={15} />}
              {loading ? '体检中…' : '开始体检'}
            </button>
          </div>
          {error && <div className="text-xs p-3 rounded-lg bg-rose-50 text-rose-700">{error}</div>}
        </div>

        <div className="space-y-3">
          {!result ? (
            <div className="h-full min-h-[200px] flex items-center justify-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-xl">
              体检报告与纠偏指令将显示在这里
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-700 leading-relaxed">{result.summary}</div>
                {result.findings.length > 0 && (
                  <button
                    onClick={() =>
                      copy(
                        result.findings.map((f) => f.fix_prompt).join('\n\n'),
                        'all',
                      )
                    }
                    className="shrink-0 text-xs px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 flex items-center gap-1"
                  >
                    <Copy size={12} />
                    {copied === 'all' ? '已复制' : '复制全部纠偏指令'}
                  </button>
                )}
              </div>

              {result.findings.length === 0 ? (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
                  <ShieldCheck size={18} />
                  未发现明显异常信号。建议再结合真实测试运行结果确认。
                </div>
              ) : (
                result.findings.map((f, i) => (
                  <div key={i} className="border border-slate-200 rounded-xl p-3.5 space-y-2 bg-white">
                    <div className="flex items-center gap-2">
                      <AlertTriangle size={15} className={f.severity === 'high' ? 'text-rose-600' : 'text-amber-500'} />
                      <span className="text-sm font-medium text-slate-800">{f.type}</span>
                      <span
                        className={`text-[11px] px-1.5 py-0.5 rounded ${
                          f.severity === 'high' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {f.severity === 'high' ? '高优先' : f.severity === 'medium' ? '中优先' : '低优先'}
                      </span>
                      <span className="text-[11px] text-slate-400 ml-auto">
                        {f.source === 'llm' ? 'AI 语义复核' : '本地规则'}
                      </span>
                    </div>
                    {f.evidence && (
                      <pre className="text-xs bg-slate-50 rounded-lg p-2.5 overflow-x-auto text-slate-700 whitespace-pre-wrap">
                        {f.evidence}
                      </pre>
                    )}
                    <p className="text-xs text-slate-600">{f.reason}</p>
                    {f.fix_prompt && (
                      <div className="pt-1 flex items-start justify-between gap-2 bg-indigo-50/60 rounded-lg p-2.5">
                        <span className="text-xs text-indigo-900 leading-relaxed">{f.fix_prompt}</span>
                        <button
                          onClick={() => copy(f.fix_prompt, `fix-${i}`)}
                          className="shrink-0 text-[11px] px-2 py-1 rounded bg-white text-indigo-700 border border-indigo-100 hover:bg-indigo-50"
                        >
                          {copied === `fix-${i}` ? '已复制' : '复制指令'}
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
