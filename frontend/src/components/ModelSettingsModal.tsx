import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, PlugZap, Plus, Trash2, X } from 'lucide-react';
import { api } from '../api';
import type { ModelPreset, ModelProfile, ProviderType } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  profiles: ModelProfile[];
  onRefresh: () => Promise<void>;
}

const EMPTY_FORM = {
  id: '',
  name: '',
  provider: 'openai_compatible' as ProviderType,
  base_url: '',
  model: '',
  api_key: '',
  temperature: 0.3,
  max_tokens: 4096,
  timeout: 120,
};

export default function ModelSettingsModal({ open, onClose, profiles, onRefresh }: Props) {
  const [presets, setPresets] = useState<ModelPreset[]>([]);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [editing, setEditing] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (open) api.presets().then(setPresets).catch(() => {});
  }, [open]);

  if (!open) return null;

  const applyPreset = (name: string) => {
    const p = presets.find((x) => x.name === name);
    if (!p) return;
    setForm((f) => ({
      ...f,
      name: p.name,
      provider: p.provider,
      base_url: p.base_url,
      model: p.model,
    }));
    setEditing(true);
    setTestMsg(null);
  };

  const startEdit = (m: ModelProfile) => {
    setForm({
      id: m.id,
      name: m.name,
      provider: m.provider,
      base_url: m.base_url,
      model: m.model,
      api_key: '',
      temperature: m.temperature,
      max_tokens: m.max_tokens,
      timeout: m.timeout,
    });
    setEditing(true);
    setTestMsg(null);
    setErr('');
  };

  const handleSave = async () => {
    setSaving(true);
    setErr('');
    try {
      await api.saveModel({
        ...form,
        id: form.id || '',
        api_key: form.api_key || null as any,
      });
      await onRefresh();
      setForm({ ...EMPTY_FORM });
      setEditing(false);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestMsg(null);
    try {
      const res = await api.testModel({ ...form, api_key: form.api_key || '' });
      setTestMsg({ ok: true, text: `连接成功（${res.latency_ms} ms），模型回复：${res.reply}` });
    } catch (e: any) {
      setTestMsg({ ok: false, text: e.message });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-medium">模型设置</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              密钥仅保存在本机（优先写入系统钥匙串），请求由本地后端直连模型服务商，不经过任何第三方中转。
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* 左侧：已配置列表 + 快速添加 */}
          <div className="space-y-4">
            <div>
              <div className="text-sm font-medium text-slate-700 mb-2">已配置的模型（{profiles.length}）</div>
              {profiles.length === 0 ? (
                <div className="text-sm text-slate-500 bg-slate-50 rounded-xl p-4 border border-dashed border-slate-200">
                  还没有配置模型。从右侧「快速选择预设」挑一个常用的，填入 API Key 保存即可；本地 Ollama 无需 Key。
                </div>
              ) : (
                <div className="space-y-2">
                  {profiles.map((m) => (
                    <div key={m.id} className="flex items-center justify-between border border-slate-200 rounded-xl p-3">
                      <div className="min-w-0">
                        <div className="font-medium text-sm text-slate-800 truncate">{m.name}</div>
                        <div className="text-xs text-slate-500 truncate">
                          {m.model} · {m.has_api_key ? `Key: ${m.api_key_masked}` : m.provider === 'ollama' ? '本地免 Key' : '未填 Key'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => startEdit(m)}
                          className="text-xs px-2.5 py-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50"
                        >
                          编辑
                        </button>
                        <button
                          onClick={async () => {
                            await api.deleteModel(m.id);
                            await onRefresh();
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="删除"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="text-sm font-medium text-slate-700 mb-2">快速选择预设</div>
              <div className="flex flex-wrap gap-2">
                {presets.map((p) => (
                  <button
                    key={p.name}
                    onClick={() => applyPreset(p.name)}
                    className="text-xs px-2.5 py-1.5 rounded-full border border-slate-200 hover:border-indigo-300 hover:text-indigo-700 hover:bg-indigo-50 text-slate-600"
                  >
                    <Plus size={12} className="inline mr-1" />
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 右侧：编辑表单 */}
          <div className="space-y-3 bg-slate-50 rounded-xl p-4 border border-slate-100">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700">{form.id ? '编辑模型配置' : '新增模型配置'}</span>
              {editing && (
                <button
                  onClick={() => {
                    setForm({ ...EMPTY_FORM });
                    setEditing(false);
                    setTestMsg(null);
                  }}
                  className="text-xs text-slate-500 hover:text-slate-700"
                >
                  清空新建
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-slate-600 space-y-1">
                <span>显示名称</span>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="如 DeepSeek"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm"
                />
              </label>
              <label className="text-xs text-slate-600 space-y-1">
                <span>接口协议</span>
                <select
                  value={form.provider}
                  onChange={(e) => setForm({ ...form, provider: e.target.value as ProviderType })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm"
                >
                  <option value="openai_compatible">OpenAI 兼容（含 DeepSeek/通义/Ollama）</option>
                  <option value="ollama">Ollama 本地</option>
                  <option value="anthropic">Anthropic Claude</option>
                  <option value="gemini">Google Gemini</option>
                </select>
              </label>
            </div>

            <label className="block text-xs text-slate-600 space-y-1">
              <span>Base URL</span>
              <input
                value={form.base_url}
                onChange={(e) => setForm({ ...form, base_url: e.target.value })}
                placeholder="https://api.deepseek.com 或 http://localhost:11434/v1"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-mono"
              />
            </label>

            <label className="block text-xs text-slate-600 space-y-1">
              <span>模型 ID</span>
              <input
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                placeholder="如 deepseek-chat / qwen-plus / gpt-4o"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-mono"
              />
            </label>

            <label className="block text-xs text-slate-600 space-y-1">
              <span>API Key {form.id ? '（留空表示不修改已保存的 Key）' : ''}</span>
              <input
                type="password"
                value={form.api_key}
                onChange={(e) => setForm({ ...form, api_key: e.target.value })}
                placeholder="sk-..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-mono"
              />
            </label>

            {testMsg && (
              <div
                className={`text-xs p-2.5 rounded-lg flex items-start gap-2 ${
                  testMsg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                }`}
              >
                <CheckCircle2 size={14} className="shrink-0 mt-0.5" />
                <span className="break-all">{testMsg.text}</span>
              </div>
            )}
            {err && <div className="text-xs p-2.5 rounded-lg bg-rose-50 text-rose-700">{err}</div>}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={handleTest}
                disabled={testing || !form.base_url || !form.model}
                className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50"
              >
                {testing ? <Loader2 size={15} className="animate-spin" /> : <PlugZap size={15} />}
                测试连接
              </button>
              <button
                onClick={handleSave}
                disabled={saving || !form.name || !form.base_url || !form.model}
                className="px-4 py-2 text-sm rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving ? '保存中…' : '保存配置'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
