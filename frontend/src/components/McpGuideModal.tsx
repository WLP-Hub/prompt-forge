import React, { useEffect, useState } from 'react';
import { Check, Copy, Plug, ShieldCheck, Terminal, X } from 'lucide-react';
import { api } from '../api';

interface Props {
  open: boolean;
  onClose: () => void;
}

const TOOL_DESC: Record<string, string> = {
  promptforge_optimize: '优化提示词：输入大白话或草稿，返回极简/标准/专业三档 + 原意核对。',
  promptforge_guard_code: 'AI 代码体检：编码助手改完代码后自检假完成、弱化测试、伪称已运行，并返回纠偏指令。',
  promptforge_compare: '同题对比：让助手改完提示词后自动验证“新版是否真的比原版好”。',
};

export default function McpGuideModal({ open, onClose }: Props) {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof api.mcpInfo>> | null>(null);
  const [copied, setCopied] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      api.mcpInfo().then(setInfo).catch((e) => setError(e.message));
    }
  }, [open]);

  if (!open) return null;

  const copy = async (text: string, key: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(''), 1600);
  };

  const claudeCmd = info
    ? info.claude_command ||
      `claude mcp add promptforge -e PROMPT_FORGE_URL=http://127.0.0.1:8765 -- "${info.python}" "${info.script}"`
    : '';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[86vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <Plug size={18} className="text-indigo-600" />
            MCP 接入：把 PromptForge 装进你的编码助手
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4 text-xs leading-relaxed text-slate-600">
          {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700">{error}</div>}
          <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3.5 text-indigo-900">
            配置后，Claude Code、Cursor、WorkBuddy 等支持 MCP 的助手可以在对话里直接调用本工具优化提示词、给代码体检。
            <strong>使用时请保持本页面服务（127.0.0.1:8765）处于启动状态</strong>（MCP 会自动调用本服务已配好的模型与 Key）。
          </div>

          <div>
            <div className="text-sm font-medium text-slate-800 mb-2">提供 3 个工具</div>
            <div className="space-y-2">
              {(info?.tools || Object.keys(TOOL_DESC)).map((t) => (
                <div key={t} className="border border-slate-200 rounded-xl p-3 bg-slate-50/60">
                  <code className="text-indigo-700 font-semibold">{t}</code>
                  <div className="mt-0.5">{TOOL_DESC[t] || ''}</div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-sm font-medium text-slate-800">方式一：JSON 配置（WorkBuddy / Cursor / Claude Desktop）</span>
              {info && (
                <button
                  onClick={() => copy(info.config_json, 'json')}
                  className="flex items-center gap-1 text-indigo-600 hover:underline"
                >
                  {copied === 'json' ? <Check size={13} /> : <Copy size={13} />}
                  {copied === 'json' ? '已复制' : '复制 JSON'}
                </button>
              )}
            </div>
            <pre className="bg-slate-900 text-slate-200 rounded-xl p-3.5 overflow-x-auto text-xs">
              {info?.config_json || '正在加载本机路径…'}
            </pre>
            <p className="mt-1.5 text-slate-500">
              WorkBuddy 桌面版路径：用户目录 <code>~/.workbuddy/mcp.json</code>（注意不是 <code>.mcp.json</code>），把上面{' '}
              <code>mcpServers.promptforge</code> 合并进去，保存后在连接器管理页点击「信任」启用。Cursor 路径：项目{' '}
              <code>.cursor/mcp.json</code> 或全局设置 → MCP。
            </p>
          </div>

          {claudeCmd && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
                  <Terminal size={15} /> 方式二：Claude Code 命令行一键添加
                </span>
                <button
                  onClick={() => copy(claudeCmd, 'cmd')}
                  className="flex items-center gap-1 text-indigo-600 hover:underline"
                >
                  {copied === 'cmd' ? <Check size={13} /> : <Copy size={13} />}
                  {copied === 'cmd' ? '已复制' : '复制命令'}
                </button>
              </div>
              <pre className="bg-slate-900 text-slate-200 rounded-xl p-3.5 overflow-x-auto">{claudeCmd}</pre>
            </div>
          )}
          {info?.frozen && (
            <p className="text-xs text-emerald-700 bg-emerald-50 rounded-xl p-2.5">
              检测到当前是绿色 exe 运行模式：MCP 配置已自动使用 exe 自身的 --mcp 模式，即使本 exe 移动位置或朋友电脑没装 Python 也能直接接入。
            </p>
          )}

          <div className="flex items-start gap-2 text-slate-500 border-t border-slate-100 pt-3">
            <ShieldCheck size={15} className="text-emerald-600 shrink-0 mt-0.5" />
            <span>
              安全说明：MCP 桥接进程只通过 127.0.0.1 本机回环访问你的 PromptForge 服务，不读取、不传输你的密钥文件，也不监听外部端口。
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
