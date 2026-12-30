export type ProviderType = 'openai_compatible' | 'ollama' | 'anthropic' | 'gemini';

export interface ModelProfile {
  id: string;
  name: string;
  provider: ProviderType;
  base_url: string;
  model: string;
  api_key_masked?: string;
  has_api_key?: boolean;
  temperature: number;
  max_tokens: number;
  timeout: number;
}

export interface ModelPreset {
  name: string;
  provider: ProviderType;
  base_url: string;
  model: string;
}

export interface TierItem {
  tier: string;
  label: string;
  content: string;
  char_count: number;
  char_limit: number | null;
  within_limit: boolean | null;
}

export interface ChangeItem {
  issue: string;
  rewrite: string;
  why: string;
}

export interface ProtectionReport {
  original_chars: number;
  optimized_chars: number;
  char_delta: number;
  protected_tokens_checked: number;
  missing_protected_tokens: string[];
  missing_modifiers: string[];
  negation_preserved: boolean;
  original_negations: string[];
  optimized_negations: string[];
  verdict: string;
  disclaimer: string;
  source: string;
}

export interface ScoreDimension {
  key: string;
  label: string;
  score: number;
  max: number;
}

export interface ScoreSet {
  total: number;
  dimensions: ScoreDimension[];
}

export interface OptimizeResult {
  scenario: string;
  language: string;
  tiers: TierItem[];
  changes: ChangeItem[];
  placeholders: string[];
  optional_question: string | null;
  model_adaptations: Record<string, string>;
  protection: Record<string, ProtectionReport>;
  scores: { before: ScoreSet | null; after: ScoreSet | null; disclaimer: string } | null;
  meta: Record<string, any>;
}

export interface GuardFinding {
  code: string;
  type: string;
  severity: string;
  evidence: string;
  reason: string;
  fix_prompt: string;
  source: string;
}

export interface GuardResult {
  summary: string;
  findings: GuardFinding[];
  rule_hits: number;
  llm_checked: boolean;
}

export interface LibraryItem {
  id: string;
  title: string;
  original: string;
  optimized: string;
  category: string;
  tags: string[];
  favorite: boolean;
  created_at: number;
  updated_at: number;
}

export interface CompactProtection {
  source: string;
  missing_protected_tokens: string[];
  missing_count: number;
  negation_preserved: boolean;
  verdict: string;
}

export interface CompareSide {
  output: string;
  mode: 'template' | 'system';
  sent_system: string;
  sent_user: string;
  prompt_chars: number;
  elapsed_ms: number;
  error: string;
}

export interface PairJudge {
  winner: 'original' | 'optimized' | 'tie';
  original_score: number;
  optimized_score: number;
  delta: number;
  reason: string;
  advice_for_loser: string;
  source: string;
}

export interface CompareRun {
  id: string;
  mode: 'compare';
  created_at: number;
  elapsed_ms: number;
  title: string;
  partial?: boolean;
  original_prompt: string;
  optimized_prompt: string;
  test_input: string;
  rubric: string;
  original: CompareSide;
  optimized: CompareSide;
  judge: PairJudge | null;
  judge_error: string;
  protection: CompactProtection;
  meta: Record<string, any>;
  summary: Record<string, any>;
}

export interface TestCaseItem {
  id?: string;
  label: string;
  input: string;
  expected: string;
  is_val?: boolean;
}

export interface CaseResult {
  id: string;
  label: string;
  index?: number;
  input: string;
  expected: string;
  is_val?: boolean;
  mode: string;
  sent_system: string;
  sent_user: string;
  output: string;
  score: number | null;
  passed: boolean;
  strengths: string[];
  weaknesses: string[];
  suggestion: string;
  reason: string;
  score_source: string;
  run_ms: number;
  elapsed_ms: number;
  error: string;
}

export interface RoundSummary {
  round: number;
  parent_round?: number | null;
  prompt: string;
  avg_score: number;
  train_avg_score?: number | null;
  val_avg_score?: number | null;
  val_pass_rate?: number | null;
  pass_rate: number;
  min_score: number | null;
  max_score: number | null;
  error_count: number;
  protection: CompactProtection;
  pareto_optimal?: boolean;
  best_round_so_far?: number;
  best_score_so_far?: number;
}

export interface RoundResult {
  round: number;
  parent_round?: number | null;
  prompt: string;
  elapsed_ms: number;
  protection: CompactProtection;
  avg_score: number;
  train_avg_score?: number | null;
  val_avg_score?: number | null;
  val_pass_rate?: number | null;
  pass_rate: number;
  min_score: number | null;
  max_score: number | null;
  success_count: number;
  error_count: number;
  case_count: number;
  cases: CaseResult[];
  analysis: string;
  changes: ChangeItem[];
  reflections?: { next_round: number; analysis: string; changes: ChangeItem[] }[];
  pareto_optimal?: boolean;
}

export interface IterationResult {
  id: string;
  mode: 'iterate';
  created_at: number;
  elapsed_ms: number;
  title: string;
  partial: boolean;
  error?: string;
  initial_prompt: string;
  best_prompt: string;
  best_round: number;
  baseline_prompt: string;
  baseline_score: number | null;
  best_score: number | null;
  delta_score: number;
  score_metric?: 'val' | 'overall';
  overfitting_warning?: string;
  improved: boolean;
  stop_reason: string;
  test_cases: TestCaseItem[];
  config: Record<string, any>;
  meta: Record<string, any>;
  rounds: RoundResult[];
  summary: Record<string, any>;
}

export interface ArenaCell {
  variant_index: number;
  variant_label: string;
  column_index?: number;
  model_id: string;
  model_name: string;
  model_code: string;
  output: string;
  mode: string;
  sent_system: string;
  sent_user: string;
  score: number | null;
  passed: boolean;
  strengths: string[];
  weaknesses: string[];
  suggestion: string;
  reason: string;
  score_source: string;
  run_ms: number;
  elapsed_ms: number;
  error: string;
}

export interface ArenaRow {
  variant_index: number;
  label: string;
  prompt: string;
  avg_score: number | null;
  min_score: number | null;
  max_score: number | null;
  pass_count: number;
  success_count: number;
  error_count: number;
  cells: ArenaCell[];
}

export interface ArenaRun {
  id: string;
  mode: 'arena';
  created_at: number;
  elapsed_ms: number;
  title: string;
  partial?: boolean;
  error?: string;
  test_input: string;
  rubric: string;
  variants: { label: string; prompt: string }[];
  models: { model_id: string; model_name: string; model_code: string }[];
  rows: ArenaRow[];
  rankings: { rank: number; variant_index: number; label: string; avg_score: number; min_score: number | null }[];
  best_variant_index: number | null;
  stable_variant_index: number | null;
  best_variant_per_model: { model_id: string; model_name: string; best_variant_label: string; score: number | null }[];
  insights: string[];
  protections_vs_first: ({ variant_label: string } & CompactProtection)[];
  meta: Record<string, any>;
  summary: Record<string, any>;
}

export interface EvalHistoryItem {
  id: string;
  mode: 'compare' | 'iterate' | 'arena';
  created_at: number;
  elapsed_ms: number;
  title: string;
  partial: boolean;
  summary: Record<string, any>;
}

export interface HealthInfo {
  ok: boolean;
  bridge: {
    skills_dir: string;
    optimizer_pro: { installed: boolean; analyzer_script: boolean };
    coding_prompt: { installed: boolean; checklist: boolean };
    prompt_alchemy: { installed: boolean };
  };
}
