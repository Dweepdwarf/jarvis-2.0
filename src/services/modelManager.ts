import type { TaskCategory, UserAiPreferences } from './credentialStore.ts';

export interface OpenRouterModelInfo {
  id: string;
  name: string;
  description: string;
  contextLength: number;
  promptPricePerMillion: number | null;
  completionPricePerMillion: number | null;
  isFree: boolean;
  supportsTools: boolean;
  supportsStructuredOutput: boolean;
  supportsVision: boolean;
  supportsAudio: boolean;
}

export interface TaskCategoryDescriptor {
  key: TaskCategory;
  label: string;
  description: string;
}

export const TASK_CATEGORIES: TaskCategoryDescriptor[] = [
  { key: 'general', label: 'General conversation', description: 'Everyday companion chat and Q&A' },
  { key: 'reasoning', label: 'Advanced reasoning', description: 'Multi-step logic, math, and strategy' },
  { key: 'research', label: 'Research', description: 'Synthesis, comparisons, and summaries' },
  { key: 'creative', label: 'Creative writing', description: 'Drafting, tone, and storytelling' },
  { key: 'coding', label: 'Coding', description: 'Code generation, debugging, and reviews' },
  { key: 'quick', label: 'Quick responses', description: 'Fast low-latency voice and short turns' },
  { key: 'emotion', label: 'Emotional analysis', description: 'Nuanced tone reading & memory extraction' },
  { key: 'agent', label: 'Agent tasks', description: 'Structured multi-step agent planning' },
];

const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';
const CACHE_TTL_MS = 10 * 60 * 1000;

let cachedModels: OpenRouterModelInfo[] = [];
let cacheTimestampMs = 0;

function parsePricePerMillion(raw: unknown): number | null {
  if (typeof raw === 'string' || typeof raw === 'number') {
    const num = Number(raw);
    if (Number.isFinite(num) && num >= 0) {
      return Number((num * 1_000_000).toFixed(4));
    }
  }
  return null;
}

function normalizeModel(entry: unknown): OpenRouterModelInfo | null {
  if (!entry || typeof entry !== 'object') return null;
  const item = entry as Record<string, unknown>;
  const id = typeof item.id === 'string' ? item.id.trim() : '';
  if (!id) return null;

  const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : id;
  const description = typeof item.description === 'string' ? item.description.trim().slice(0, 220) : '';
  const contextLength =
    typeof item.context_length === 'number' && Number.isFinite(item.context_length)
      ? item.context_length
      : 0;

  const pricing =
    item.pricing && typeof item.pricing === 'object'
      ? (item.pricing as Record<string, unknown>)
      : {};
  const promptPricePerMillion = parsePricePerMillion(pricing.prompt);
  const completionPricePerMillion = parsePricePerMillion(pricing.completion);

  const isFree =
    id === 'openrouter/free' ||
    id.endsWith(':free') ||
    (promptPricePerMillion === 0 && completionPricePerMillion === 0);

  const supportedParams = Array.isArray(item.supported_parameters)
    ? item.supported_parameters.filter((p): p is string => typeof p === 'string')
    : [];
  const arch =
    item.architecture && typeof item.architecture === 'object'
      ? (item.architecture as Record<string, unknown>)
      : {};
  const inputModalities = Array.isArray(arch.input_modalities)
    ? arch.input_modalities.filter((m): m is string => typeof m === 'string')
    : [];
  const modalityStr = typeof arch.modality === 'string' ? arch.modality.toLowerCase() : '';

  return {
    id,
    name,
    description,
    contextLength,
    promptPricePerMillion,
    completionPricePerMillion,
    isFree,
    supportsTools: supportedParams.includes('tools'),
    supportsStructuredOutput:
      supportedParams.includes('response_format') ||
      supportedParams.includes('structured_outputs'),
    supportsVision:
      inputModalities.includes('image') || modalityStr.includes('image'),
    supportsAudio:
      inputModalities.includes('audio') || modalityStr.includes('audio'),
  };
}

export async function fetchOpenRouterModels(
  forceRefresh = false,
): Promise<{ ok: true; models: OpenRouterModelInfo[]; cached: boolean } | { ok: false; error: string }> {
  const now = Date.now();
  if (!forceRefresh && cachedModels.length > 0 && now - cacheTimestampMs < CACHE_TTL_MS) {
    return { ok: true, models: cachedModels, cached: true };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(OPENROUTER_MODELS_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        error: `Failed to fetch OpenRouter catalog (HTTP ${res.status}).`,
      };
    }
    const payload = (await res.json()) as { data?: unknown[] };
    const rawList = Array.isArray(payload.data) ? payload.data : [];
    const normalized = rawList
      .map(normalizeModel)
      .filter((m): m is OpenRouterModelInfo => m !== null)
      .sort((a, b) => {
        if (a.id === 'openrouter/free') return -1;
        if (b.id === 'openrouter/free') return 1;
        if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

    cachedModels = normalized;
    cacheTimestampMs = now;
    return { ok: true, models: normalized, cached: false };
  } catch {
    if (cachedModels.length > 0) {
      return { ok: true, models: cachedModels, cached: true };
    }
    return {
      ok: false,
      error: 'Unable to reach OpenRouter model catalog right now.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function getCachedModelInfo(modelId: string): OpenRouterModelInfo | null {
  return cachedModels.find((m) => m.id === modelId) ?? null;
}

export interface ModelRoutingPlan {
  primary: string;
  fallback: string | null;
  task: TaskCategory;
  supportsTools: boolean;
  supportsStructuredOutput: boolean;
}

/**
 * Selects the primary model and a single distinct fallback model for a task.
 * Never returns an infinite loop; at most 1 fallback candidate is chosen.
 */
export function buildModelRoutingPlan(
  task: TaskCategory,
  prefs: UserAiPreferences,
): ModelRoutingPlan {
  const configuredForTask = prefs.taskModels[task];
  const primary = (configuredForTask && configuredForTask.trim()) || prefs.primaryModel || 'openrouter/free';

  const fallbackCandidate = prefs.fallbackModel?.trim() || 'openrouter/free';
  const fallback = fallbackCandidate !== primary ? fallbackCandidate : null;

  const info = getCachedModelInfo(primary);
  return {
    primary,
    fallback,
    task,
    // If catalog hasn't loaded yet, assume structured JSON can be attempted (openRouterService retries cleanly without json_object if rejected)
    supportsTools: info ? info.supportsTools : false,
    supportsStructuredOutput: info ? info.supportsStructuredOutput : true,
  };
}

/**
 * Lightweight deterministic task classifier so routing adds zero extra latency or API cost.
 */
export function classifyPromptTask(prompt: string, viaVoice = false): TaskCategory {
  const lower = prompt.toLowerCase().trim();

  if (
    /\b(code|bug|debug|typescript|javascript|python|react|sql|api|function|refactor|compile|error|stack trace|css|html|regex|git|docker)\b/.test(
      lower,
    )
  ) {
    return 'coding';
  }
  if (
    /\b(research|compare|analyze|analyse|sources|citations|summarize|summarise|report|benchmark|deep dive|literature)\b/.test(
      lower,
    )
  ) {
    return 'research';
  }
  if (
    /\b(write a story|poem|essay|script|creative|brainstorm|tagline|lyrics|draft an email|rewrite this)\b/.test(
      lower,
    )
  ) {
    return 'creative';
  }
  if (
    /\b(why|prove|derive|calculate|logic|architecture|trade-?off|strategy|step by step|solve|equation)\b/.test(
      lower,
    )
  ) {
    return 'reasoning';
  }
  if (
    /\b(plan|schedule|workflow|automate|checklist|roadmap|organize|project plan|agent|delegate)\b/.test(
      lower,
    )
  ) {
    return 'agent';
  }
  if (viaVoice || lower.length < 40) {
    return 'quick';
  }
  return 'general';
}
