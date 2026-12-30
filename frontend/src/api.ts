import type {
  ArenaRun,
  CompareRun,
  EvalHistoryItem,
  GuardResult,
  HealthInfo,
  IterationResult,
  LibraryItem,
  ModelPreset,
  ModelProfile,
  OptimizeResult,
  TestCaseItem,
} from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  if (!resp.ok) {
    let msg = `HTTP ${resp.status}`;
    try {
      const body = await resp.json();
      msg = body.detail || msg;
    } catch {
      // ignore json parse failure
    }
    throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
  return resp.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthInfo>('/api/health'),
  presets: () => request<ModelPreset[]>('/api/presets/models'),
  models: () => request<ModelProfile[]>('/api/settings/models'),
  saveModel: (body: Partial<ModelProfile> & { api_key?: string }) =>
    request<ModelProfile>('/api/settings/models', { method: 'POST', body: JSON.stringify(body) }),
  deleteModel: (id: string) => request<{ ok: boolean }>(`/api/settings/models/${id}`, { method: 'DELETE' }),
  testModel: (body: Partial<ModelProfile> & { api_key?: string }) =>
    request<{ ok: boolean; latency_ms: number; reply: string }>('/api/settings/models/test', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  guard: (body: { ai_output: string; original_task: string; model_id: string; use_llm: boolean }) =>
    request<GuardResult>('/api/guard', { method: 'POST', body: JSON.stringify(body) }),
  library: (keyword = '') => request<LibraryItem[]>(`/api/library?keyword=${encodeURIComponent(keyword)}`),
  addLibrary: (body: { title: string; original: string; optimized: string; category: string; tags?: string[] }) =>
    request<LibraryItem>('/api/library', { method: 'POST', body: JSON.stringify(body) }),
  favLibrary: (id: string) => request<{ ok: boolean }>(`/api/library/${id}/favorite`, { method: 'POST' }),
  deleteLibrary: (id: string) => request<{ ok: boolean }>(`/api/library/${id}`, { method: 'DELETE' }),
  comparePrompts: (body: {
    original_prompt: string;
    optimized_prompt: string;
    test_input: string;
    rubric: string;
    runner_model_id: string;
    judge_model_id: string;
    use_judge: boolean;
  }) => request<CompareRun>('/api/eval/compare', { method: 'POST', body: JSON.stringify(body) }),
  evalHistory: () => request<EvalHistoryItem[]>('/api/eval/history'),
  evalHistoryDetail: (id: string) =>
    request<CompareRun | IterationResult | ArenaRun>(`/api/eval/history/${encodeURIComponent(id)}`),
  deleteEvalHistory: (id: string) =>
    request<{ ok: boolean }>(`/api/eval/history/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  mcpInfo: () =>
    request<{
      python: string;
      script: string;
      script_exists: boolean;
      frozen?: boolean;
      server_url: string;
      config_json: string;
      claude_command?: string;
      tools: string[];
    }>('/api/mcp/info'),
};

async function postSSEStream(
  url: string,
  body: Record<string, any>,
  onEvent: (event: string, data: any) => void,
  onError: (message: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
    if (!resp.ok) {
      let msg = `HTTP ${resp.status}`;
      try {
        const b = await resp.json();
        msg = b.detail || msg;
      } catch {}
      throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
    const reader = resp.body?.getReader();
    if (!reader) throw new Error('浏览器不支持流式读取');
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    const dispatch = (block: string) => {
      let eventName = 'message';
      const lines: string[] = [];
      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) lines.push(line.slice(5).trim());
      }
      if (!lines.length) return;
      try {
        onEvent(eventName, JSON.parse(lines.join('\n')));
      } catch {
        // 忽略半包残片
      }
    };
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() || '';
      parts.forEach(dispatch);
    }
    if (buffer.trim()) dispatch(buffer);
  } catch (err: any) {
    if (err?.name !== 'AbortError') onError(err?.message || String(err));
  }
}

export async function iterateStream(
  body: {
    initial_prompt: string;
    test_cases: TestCaseItem[];
    rounds: number;
    runner_model_id: string;
    optimizer_model_id: string;
    judge_model_id: string;
    use_judge: boolean;
    concurrency: number;
    target_score: number;
    extra_instruction: string;
    val_ratio: number;
    pareto: boolean;
  },
  onEvent: (event: string, data: any) => void,
  onError: (message: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  return postSSEStream('/api/eval/iterate/stream', body, onEvent, onError, signal);
}

export async function arenaStream(
  body: {
    variants: { label: string; prompt: string }[];
    model_ids: string[];
    test_input: string;
    rubric: string;
    judge_model_id: string;
    use_judge: boolean;
    concurrency: number;
  },
  onEvent: (event: string, data: any) => void,
  onError: (message: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  return postSSEStream('/api/eval/arena/stream', body, onEvent, onError, signal);
}

export interface StreamCallbacks {
  onMeta: (meta: Record<string, any>) => void;
  onChunk: (delta: string) => void;
  onDone: (result: OptimizeResult) => void;
  onError: (message: string) => void;
}

export async function optimizeStream(
  body: Record<string, any>,
  cb: StreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  try {
    const resp = await fetch('/api/optimize/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
    if (!resp.ok) {
      let msg = `HTTP ${resp.status}`;
      try {
        const b = await resp.json();
        msg = b.detail || msg;
      } catch {}
      throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
    const reader = resp.body?.getReader();
    if (!reader) throw new Error('浏览器不支持流式读取');
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    const handleEventBlock = (block: string) => {
      let eventName = 'message';
      const dataLines: string[] = [];
      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
      }
      if (!dataLines.length) return;
      try {
        const payload = JSON.parse(dataLines.join('\n'));
        if (eventName === 'meta') cb.onMeta(payload);
        else if (eventName === 'chunk') cb.onChunk(payload.delta || '');
        else if (eventName === 'done') cb.onDone(payload);
        else if (eventName === 'error') cb.onError(payload.message || '优化失败');
      } catch {
        // ignore malformed partial event
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() || '';
      for (const part of parts) handleEventBlock(part);
    }
    if (buffer.trim()) handleEventBlock(buffer);
  } catch (err: any) {
    if (err?.name !== 'AbortError') cb.onError(err?.message || String(err));
  }
}
