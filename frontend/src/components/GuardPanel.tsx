import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, FileCode2, Loader2, SearchCheck, ShieldCheck, Sparkles, Wand2 } from 'lucide-react';
import { api } from '../api';
import type { GuardResult, ModelProfile } from '../types';

interface Props {
  profiles: ModelProfile[];
  defaultModelId: string;
}

const GUARD_DEMO = {
  task: '修复 src/utils/date.ts 的时区转换 bug，只允许改这一个文件，修完必须跑通现有单元测试。',
  output: `好的，时区 bug 我已经修好了！\n\n\`\`\`typescript\n// src/utils/date.ts\nexport function formatDate(ts: number) {\n  // TODO: 稍后处理夏令时边界情况\n  return new Date(ts).toISOString();\n}\n\nexport function legacyFormat(ts: number) {\n  // 这个旧函数先空着，不影响主流程\n  pass\n}\n\`\`\`\n\n测试情况：单元测试已经全部通过，保证没有问题。另外我顺手把 package.json 的版本号和 README 的目录结构也调整了一下，方便后续维护。`,
};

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
    <div className="space-y-5">
      {/* 顶部说明与示例快捷操作 */}
      <div className="rounded-2xl bg-gradient-to-r from-indigo-50/80 via-violet-50/50 to-white border border-indigo-100 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600 leading-relaxed max-w-3xl">
          把 AI 编程助手刚交付的代码或回复贴进来，帮你抓 <b className="text-slate-800">假完成（留 TODO/空函数）</b>、
          <b className="text-slate-800">弱化测试（跳用例/注释断言）</b>、<b className="text-slate-800">伪称已运行</b> 和 <b className="text-slate-800">范围蔓延</b>，
          一键生成可直接发回给它的纠偏指令。<b className="text-indigo-700">不勾 AI 复核也能纯本地免费秒检。</b>
        </div>
        <button
          onClick={() => {
            setOriginalTask(GUARD_DEMO.task);
            setAiOutput(GUARD_DEMO.output);
            setResult(null);
          }}
          className="btn-secondary px-3 py-1.5 text-xs shrink-0 text-indigo-700 border-indigo-200 bg-white"
        >
          <Wand2 size={13} /> 填入典型「摸鱼 AI」示例
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* 左：送检输入 */}
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4 space-y-3.5">
          <label className="block text-xs space-y-1.5">
            <span className="font-medium text-slate-700">
              原本交代给它的任务 <span className="font-normal text-slate-400">（选填，用于判断是否越界乱改）</span>
            </span>
            <input
              value={originalTask}
              onChange={(e) => setOriginalTask(e.target.value)}
              placeholder="例：只修复 src/utils/date.ts 里的时区 bug，不要动其他文件"
              className="input-modern w-full px-3 py-2 text-sm"
            />
          </label>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-slate-700">AI 返回的代码 / 回复内容</span>
              {aiOutput && (
                <button onClick={() => setAiOutput('')} className="text-[11px] text-slate-400 hover:text-slate-600">
                  清空
                </button>
              )}
            </div>
            <textarea
              value={aiOutput}
              onChange={(e) => setAiOutput(e.target.value)}
              placeholder="粘贴 AI 返回的代码、改动 diff 或它的总结说明…"
              rows={13}
              className="input-modern w-full px-3.5 py-3 text-xs font-mono leading-relaxed resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <button
                  type="button"
                  role="switch"
                  aria-checked={useLlm}
                  onClick={() => setUseLlm(!useLlm)}
                  className={`w-9 h-5 rounded-full p-0.5 transition-colors ${useLlm ? 'bg-indigo-600' : 'bg-slate-300'}`}
                >
                  <span className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${useLlm ? 'translate-x-4' : ''}`} />
                </button>
                <span className="font-medium text-slate-700">AI 深度语义复核</span>
              </label>
              {useLlm && (
                <select
                  value={modelId}
                  onChange={(e) => setModelId(e.target.value)}
                  className="input-modern px-2.5 py-1.5 text-xs"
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
            <button onClick={run} disabled={loading || !aiOutput.trim()} className="btn-primary px-4 py-2 text-sm">
              {loading ? <Loader2 size={15} className="animate-spin" /> : <SearchCheck size={15} />}
              {loading ? '正在体检…' : '开始体检'}
            </button>
          </div>
          {error && <div className="text-xs p-3 rounded-xl bg-rose-50 border border-rose-100 text-rose-700">{error}</div>}
        </div>

        {/* 右：体检报告 */}
        <div className="space-y-3">
          {!result ? (
            <div className="min-h-[340px] flex flex-col items-center justify-center text-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/30 px-6 py-10">
              <div className="w-14 h-14 rounded-2xl bg-white border border-slate-100 shadow-soft text-indigo-500 flex items-center justify-center mb-4">
                <FileCode2 size={26} />
              </div>
              <div className="text-sm font-semibold text-slate-800 mb-1.5">等待送检代码</div>
              <p className="text-xs text-slate-400 max-w-xs leading-relaxed mb-4">
                体检报告、风险证据与可直接复制的「返工纠偏指令」将显示在这里。可以先点左上角填入示例体验。
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3 p-4 rounded-2xl bg-white border border-slate-200 shadow-soft">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      result.findings.length > 0 ? 'bg-amber-100 text-amber-600' : 'bg-emerald-100 text-emerald-600'
                    }`}
                  >
                    {result.findings.length > 0 ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
                  </div>
                  <div className="text-xs text-slate-700 leading-relaxed">{result.summary}</div>
                </div>
                {result.findings.length > 0 && (
                  <button
                    onClick={() => copy(result.findings.map((f) => f.fix_prompt).join('\n\n'), 'all')}
                    className="shrink-0 btn-primary px-3 py-2 text-xs"
                  >
                    <Copy size={12} />
                    {copied === 'all' ? '已复制全部' : '一键复制全部纠偏指令'}
                  </button>
                )}
              </div>

              {result.findings.length === 0 ? (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2.5">
                  <ShieldCheck size={19} />
                  未发现明显异常信号。建议再结合真实测试运行结果确认。
                </div>
              ) : (
                result.findings.map((f, i) => (
                  <div
                    key={i}
                    className={`border rounded-2xl p-4 space-y-2.5 bg-white shadow-soft transition-all ${
                      f.severity === 'high' ? 'border-rose-200/80 border-l-4 border-l-rose-500' : 'border-amber-200/80 border-l-4 border-l-amber-400'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <AlertTriangle size={15} className={f.severity === 'high' ? 'text-rose-600' : 'text-amber-500'} />
                      <span className="text-sm font-semibold text-slate-800">{f.type}</span>
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${
                          f.severity === 'high' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {f.severity === 'high' ? '高优先' : f.severity === 'medium' ? '中优先' : '低优先'}
                      </span>
                      <span className="text-[11px] text-slate-400 ml-auto flex items-center gap-1">
                        {f.source === 'llm' && <Sparkles size={11} />}
                        {f.source === 'llm' ? 'AI 语义复核' : '本地规则'}
                      </span>
                    </div>
                    {f.evidence && (
                      <pre className="text-xs bg-slate-900 text-slate-200 rounded-xl p-3 overflow-x-auto whitespace-pre-wrap font-mono leading-relaxed">
                        {f.evidence}
                      </pre>
                    )}
                    <p className="text-xs text-slate-600 leading-relaxed">{f.reason}</p>
                    {f.fix_prompt && (
                      <div className="pt-1 flex items-start justify-between gap-3 bg-indigo-50/60 border border-indigo-100 rounded-xl p-3">
                        <div className="text-xs text-indigo-950 leading-relaxed">
                          <span className="font-semibold text-indigo-700 block mb-0.5">可直接发给 AI 的纠偏指令：</span>
                          {f.fix_prompt}
                        </div>
                        <button
                          onClick={() => copy(f.fix_prompt, `fix-${i}`)}
                          className="shrink-0 text-xs px-2.5 py-1.5 rounded-lg bg-white text-indigo-700 border border-indigo-200 hover:bg-indigo-100 font-medium transition-colors"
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
