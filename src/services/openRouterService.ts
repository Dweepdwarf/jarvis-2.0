import {
  buildOpenAIChatMessages,
  classifyOpenRouterError,
  type ChatHistoryItem,
  type ClassifiedApiError,
  type OpenAIChatMessage,
} from './chatHelpers.ts';
import { DEFAULT_OPENROUTER_MODEL } from './credentialStore.ts';

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const OPENROUTER_CHAT_URL = `${OPENROUTER_BASE_URL}/chat/completions`;
const OPENROUTER_KEY_URL = `${OPENROUTER_BASE_URL}/key`;
const REQUEST_TIMEOUT_MS = 30_000;

export interface OpenRouterUsageSnapshot {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface OpenRouterKeyInfo {
  valid: boolean;
  label?: string;
  usage?: number;
  limit?: number | null;
  limitRemaining?: number | null;
  isFreeTier?: boolean;
  rateLimit?: { requests?: number; interval?: string } | null;
}

export interface SessionUsageStats {
  totalRequests: number;
  failedRequests: number;
  rateLimitHits: number;
  fallbackUses: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  lastModel: string | null;
  lastRateLimitAt: string | null;
  lastRequestAt: string | null;
}

const sessionStats: SessionUsageStats = {
  totalRequests: 0,
  failedRequests: 0,
  rateLimitHits: 0,
  fallbackUses: 0,
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
  lastModel: null,
  lastRateLimitAt: null,
  lastRequestAt: null,
};

export function getSessionUsageStats(): SessionUsageStats {
  return { ...sessionStats };
}

function recordUsage(model: string, usage?: OpenRouterUsageSnapshot | null, usedFallback = false): void {
  sessionStats.totalRequests++;
  sessionStats.lastModel = model;
  sessionStats.lastRequestAt = new Date().toISOString();
  if (usedFallback) sessionStats.fallbackUses++;
  if (usage) {
    sessionStats.promptTokens += usage.promptTokens;
    sessionStats.completionTokens += usage.completionTokens;
    sessionStats.totalTokens += usage.totalTokens;
  }
}

function recordError(code: ClassifiedApiError['code']): void {
  sessionStats.failedRequests++;
  if (code === 'RATE_LIMITED') {
    sessionStats.rateLimitHits++;
    sessionStats.lastRateLimitAt = new Date().toISOString();
  }
}

function sanitizeHttpOrigin(raw: string | undefined): string | undefined {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Ignore invalid URL
  }
  return undefined;
}

function buildHeaders(apiKey: string): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey.trim()}`,
    'Content-Type': 'application/json',
    'X-Title': (process.env.OPENROUTER_APP_NAME ?? '').trim().slice(0, 64) || 'JARVIS',
  };
  const siteUrl = sanitizeHttpOrigin(process.env.OPENROUTER_SITE_URL);
  if (siteUrl) {
    headers['HTTP-Referer'] = siteUrl;
  }
  return headers;
}

function extractAssistantText(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return '';
  const first = choices[0] as { message?: { content?: unknown } } | undefined;
  const content = first?.message?.content;

  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (
          part &&
          typeof part === 'object' &&
          'text' in part &&
          typeof (part as { text?: unknown }).text === 'string'
        ) {
          return (part as { text: string }).text;
        }
        return '';
      })
      .join('')
      .trim();
  }
  return '';
}

function extractUsage(payload: unknown): OpenRouterUsageSnapshot | null {
  if (!payload || typeof payload !== 'object') return null;
  const u = (payload as { usage?: Record<string, unknown> }).usage;
  if (!u || typeof u !== 'object') return null;
  const promptTokens = typeof u.prompt_tokens === 'number' ? u.prompt_tokens : 0;
  const completionTokens = typeof u.completion_tokens === 'number' ? u.completion_tokens : 0;
  const totalTokens =
    typeof u.total_tokens === 'number' ? u.total_tokens : promptTokens + completionTokens;
  if (totalTokens === 0 && promptTokens === 0 && completionTokens === 0) return null;
  return { promptTokens, completionTokens, totalTokens };
}

function extractErrorMessage(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const errObj = (payload as { error?: unknown }).error;
  if (typeof errObj === 'string') return errObj;
  if (
    errObj &&
    typeof errObj === 'object' &&
    'message' in errObj &&
    typeof (errObj as { message?: unknown }).message === 'string'
  ) {
    return (errObj as { message: string }).message;
  }
  return '';
}

/**
 * Validates an OpenRouter API key via the official /api/v1/key endpoint
 * and returns account usage/limit details without exposing the key.
 */
export async function testOpenRouterConnection(
  apiKey: string,
): Promise<{ ok: true; info: OpenRouterKeyInfo } | { ok: false; error: ClassifiedApiError }> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return {
      ok: false,
      error: {
        status: 400,
        code: 'MISSING_API_KEY',
        message: 'OpenRouter API key is required.',
        retryable: false,
      },
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(OPENROUTER_KEY_URL, {
      method: 'GET',
      headers: buildHeaders(cleanKey),
      signal: controller.signal,
    });

    let payload: unknown = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    if (!res.ok) {
      return {
        ok: false,
        error: classifyOpenRouterError(res.status, extractErrorMessage(payload) || `HTTP ${res.status}`),
      };
    }

    const data =
      payload && typeof payload === 'object' && 'data' in payload
        ? ((payload as { data?: Record<string, unknown> }).data ?? {})
        : {};

    return {
      ok: true,
      info: {
        valid: true,
        label: typeof data.label === 'string' ? data.label : undefined,
        usage: typeof data.usage === 'number' ? data.usage : undefined,
        limit: typeof data.limit === 'number' || data.limit === null ? data.limit : undefined,
        limitRemaining:
          typeof data.limit_remaining === 'number' || data.limit_remaining === null
            ? data.limit_remaining
            : undefined,
        isFreeTier: typeof data.is_free_tier === 'boolean' ? data.is_free_tier : undefined,
        rateLimit:
          data.rate_limit && typeof data.rate_limit === 'object'
            ? (data.rate_limit as { requests?: number; interval?: string })
            : null,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    return { ok: false, error: classifyOpenRouterError(undefined, msg) };
  } finally {
    clearTimeout(timer);
  }
}

export type OpenRouterCompletionResult =
  | {
      ok: true;
      text: string;
      model: string;
      usage: OpenRouterUsageSnapshot | null;
      usedFallback: boolean;
    }
  | { ok: false; error: ClassifiedApiError };

async function sendCompletionOnce(params: {
  apiKey: string;
  model: string;
  messages: OpenAIChatMessage[];
  jsonMode: boolean;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  tools?: unknown[];
  signal?: AbortSignal;
}): Promise<
  | { ok: true; text: string; model: string; usage: OpenRouterUsageSnapshot | null }
  | { ok: false; status?: number; message: string }
> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort(params.signal?.reason ?? new Error('Cancelled'));
  if (params.signal) {
    if (params.signal.aborted) {
      return { ok: false, message: 'Cancelled' };
    }
    params.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(
    () => controller.abort(new Error('OpenRouter request TIMEOUT')),
    params.timeoutMs ?? REQUEST_TIMEOUT_MS,
  );

  const body: Record<string, unknown> = {
    model: params.model,
    messages: params.messages,
  };
  if (params.jsonMode) {
    body.response_format = { type: 'json_object' };
  }
  if (typeof params.temperature === 'number') {
    body.temperature = params.temperature;
  }
  if (typeof params.maxTokens === 'number' && params.maxTokens > 0) {
    body.max_tokens = Math.floor(params.maxTokens);
  }
  if (Array.isArray(params.tools) && params.tools.length > 0) {
    body.tools = params.tools;
  }

  try {
    const res = await fetch(OPENROUTER_CHAT_URL, {
      method: 'POST',
      headers: buildHeaders(params.apiKey),
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    let payload: unknown = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        message: extractErrorMessage(payload) || `HTTP ${res.status}`,
      };
    }

    const text = extractAssistantText(payload);
    const resolvedModel =
      payload &&
      typeof payload === 'object' &&
      'model' in payload &&
      typeof (payload as { model?: unknown }).model === 'string' &&
      (payload as { model: string }).model.trim()
        ? (payload as { model: string }).model.trim()
        : params.model;

    return { ok: true, text, model: resolvedModel, usage: extractUsage(payload) };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err ?? '') };
  } finally {
    clearTimeout(timer);
    if (params.signal) {
      params.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function shouldFallbackToNextModel(status?: number, code?: ClassifiedApiError['code']): boolean {
  return (
    code === 'RATE_LIMITED' ||
    code === 'MODEL_NOT_FOUND' ||
    code === 'UPSTREAM_ERROR' ||
    status === 402 ||
    status === 404 ||
    status === 429 ||
    (typeof status === 'number' && status >= 500)
  );
}

/**
 * Executes an OpenRouter chat completion with automatic JSON-mode retry
 * and at most one fallback model attempt (never infinite loops).
 */
export async function createOpenRouterCompletion(params: {
  apiKey: string | null;
  model?: string;
  fallbackModel?: string | null;
  systemInstruction: string;
  prompt: string;
  history?: ChatHistoryItem[];
  jsonMode?: boolean;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  tools?: unknown[];
  signal?: AbortSignal;
}): Promise<OpenRouterCompletionResult> {
  const apiKey = (params.apiKey ?? '').trim();
  if (!apiKey) {
    return {
      ok: false,
      error: {
        status: 503,
        code: 'MISSING_API_KEY',
        message:
          'No OpenRouter API key is configured. Open Settings → API & Integrations (or the Setup Wizard) to add your own key.',
        retryable: false,
      },
    };
  }

  const messages = buildOpenAIChatMessages(
    params.systemInstruction,
    params.prompt,
    params.history ?? [],
  );

  const primaryModel = params.model?.trim() || DEFAULT_OPENROUTER_MODEL;
  const candidates: string[] = [primaryModel];
  if (params.fallbackModel && params.fallbackModel.trim() && params.fallbackModel.trim() !== primaryModel) {
    candidates.push(params.fallbackModel.trim());
  }

  let lastError: ClassifiedApiError = classifyOpenRouterError(undefined, 'No model attempted');

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const usedFallback = i > 0;
    let jsonMode = params.jsonMode !== false;

    for (let jsonAttempt = 0; jsonAttempt < 2; jsonAttempt++) {
      const result = await sendCompletionOnce({
        apiKey,
        model,
        messages,
        jsonMode,
        temperature: params.temperature,
        maxTokens: params.maxTokens,
        timeoutMs: params.timeoutMs,
        tools: params.tools,
        signal: params.signal,
      });

      if (result.ok) {
        if (!result.text) {
          lastError = {
            status: 502,
            code: 'EMPTY_RESPONSE',
            message: 'OpenRouter returned an empty response. Please try again.',
            retryable: false,
          };
          break;
        }
        recordUsage(result.model, result.usage, usedFallback);
        return {
          ok: true,
          text: result.text,
          model: result.model,
          usage: result.usage,
          usedFallback,
        };
      }

      const msgLower = result.message.toLowerCase();
      if (
        jsonMode &&
        result.status === 400 &&
        (msgLower.includes('response_format') ||
          msgLower.includes('json') ||
          msgLower.includes('unsupported'))
      ) {
        jsonMode = false;
        continue;
      }

      lastError = classifyOpenRouterError(result.status, result.message);
      if (lastError.code === 'INVALID_API_KEY') {
        recordError(lastError.code);
        return { ok: false, error: lastError };
      }

      if (i < candidates.length - 1 && shouldFallbackToNextModel(result.status, lastError.code)) {
        // Proceed to single fallback model
        break;
      }

      recordError(lastError.code);
      return { ok: false, error: lastError };
    }
  }

  recordError(lastError.code);
  return { ok: false, error: lastError };
}

/**
 * Streams OpenRouter chat completion deltas via SSE parsing, calling onDelta for each text chunk.
 * Falls back once to the fallback model if the primary model fails before emitting any content.
 */
export async function streamOpenRouterCompletion(params: {
  apiKey: string | null;
  model?: string;
  fallbackModel?: string | null;
  systemInstruction: string;
  prompt: string;
  history?: ChatHistoryItem[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  onDelta: (chunk: string) => void;
}): Promise<OpenRouterCompletionResult> {
  const apiKey = (params.apiKey ?? '').trim();
  if (!apiKey) {
    return {
      ok: false,
      error: {
        status: 503,
        code: 'MISSING_API_KEY',
        message:
          'No OpenRouter API key is configured. Open Settings → API & Integrations (or the Setup Wizard) to add your own key.',
        retryable: false,
      },
    };
  }

  const messages = buildOpenAIChatMessages(
    params.systemInstruction,
    params.prompt,
    params.history ?? [],
  );

  const primaryModel = params.model?.trim() || DEFAULT_OPENROUTER_MODEL;
  const candidates: string[] = [primaryModel];
  if (params.fallbackModel && params.fallbackModel.trim() && params.fallbackModel.trim() !== primaryModel) {
    candidates.push(params.fallbackModel.trim());
  }

  let lastError: ClassifiedApiError = classifyOpenRouterError(undefined, 'No model attempted');

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const usedFallback = i > 0;
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new Error('OpenRouter stream TIMEOUT')),
      params.timeoutMs ?? REQUEST_TIMEOUT_MS,
    );
    const onParentAbort = () => controller.abort();
    params.signal?.addEventListener('abort', onParentAbort, { once: true });

    let accumulated = '';
    let resolvedModel = model;
    let usage: OpenRouterUsageSnapshot | null = null;

    try {
      const res = await fetch(OPENROUTER_CHAT_URL, {
        method: 'POST',
        headers: buildHeaders(apiKey),
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          ...(typeof params.temperature === 'number' ? { temperature: params.temperature } : {}),
          ...(typeof params.maxTokens === 'number' && params.maxTokens > 0
            ? { max_tokens: Math.floor(params.maxTokens) }
            : {}),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        let errPayload: unknown = null;
        try {
          errPayload = await res.json();
        } catch {
          errPayload = null;
        }
        lastError = classifyOpenRouterError(
          res.status,
          extractErrorMessage(errPayload) || `HTTP ${res.status}`,
        );
        if (lastError.code === 'INVALID_API_KEY') {
          recordError(lastError.code);
          return { ok: false, error: lastError };
        }
        if (i < candidates.length - 1 && shouldFallbackToNextModel(res.status, lastError.code)) {
          continue;
        }
        recordError(lastError.code);
        return { ok: false, error: lastError };
      }

      if (!res.body) {
        lastError = classifyOpenRouterError(502, 'Stream body unavailable');
        continue;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let newlineIdx: number;
        while ((newlineIdx = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, newlineIdx).trim();
          buffer = buffer.slice(newlineIdx + 1);
          if (!line || line.startsWith(':') || !line.startsWith('data:')) continue;
          const dataStr = line.slice(5).trim();
          if (!dataStr || dataStr === '[DONE]') continue;

          try {
            const parsed = JSON.parse(dataStr) as {
              model?: string;
              choices?: Array<{ delta?: { content?: string }; text?: string }>;
              usage?: Record<string, unknown>;
              error?: { message?: string; code?: number };
            };
            if (parsed.error) {
              throw new Error(parsed.error.message || 'OpenRouter streaming error');
            }
            if (typeof parsed.model === 'string' && parsed.model.trim()) {
              resolvedModel = parsed.model.trim();
            }
            const deltaText =
              parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.text ?? '';
            if (typeof deltaText === 'string' && deltaText.length > 0) {
              accumulated += deltaText;
              params.onDelta(deltaText);
            }
            const parsedUsage = extractUsage(parsed);
            if (parsedUsage) {
              usage = parsedUsage;
            }
          } catch (chunkErr) {
            if (chunkErr instanceof Error && chunkErr.message.includes('OpenRouter streaming error')) {
              throw chunkErr;
            }
            // Ignore malformed keep-alive fragments
          }
        }
      }

      if (!accumulated.trim()) {
        lastError = {
          status: 502,
          code: 'EMPTY_RESPONSE',
          message: 'OpenRouter returned an empty streamed response.',
          retryable: false,
        };
        if (i < candidates.length - 1) continue;
        recordError(lastError.code);
        return { ok: false, error: lastError };
      }

      recordUsage(resolvedModel, usage, usedFallback);
      return {
        ok: true,
        text: accumulated.trim(),
        model: resolvedModel,
        usage,
        usedFallback,
      };
    } catch (err) {
      if (params.signal?.aborted) {
        return {
          ok: false,
          error: {
            status: 499,
            code: 'UPSTREAM_ERROR',
            message: 'Request cancelled.',
            retryable: false,
          },
        };
      }
      lastError = classifyOpenRouterError(undefined, err instanceof Error ? err.message : String(err ?? ''));
      if (accumulated.length === 0 && i < candidates.length - 1) {
        continue;
      }
      recordError(lastError.code);
      return { ok: false, error: lastError };
    } finally {
      clearTimeout(timer);
      params.signal?.removeEventListener('abort', onParentAbort);
    }
  }

  recordError(lastError.code);
  return { ok: false, error: lastError };
}
