import type {
  AssistantModelRequest,
  AssistantModelResponse,
  IAssistantModelService,
} from './contracts';
import { authFetch, optionalAuthHeaders } from '../lib/firebase';
import { normalizeEmotion } from './chatHelpers';
import type {
  EmotionAnalysis,
  EmotionKey,
  MemoryCategory,
  MemoryItem,
  PendingSensitiveMemory,
} from '../types/jarvis';
import type {
  CredentialProviderId,
  CredentialStatusSummary,
} from './credentialVaultContract';
import type { OpenRouterModelInfo } from './modelManager';
import type { TaskCategory, UserAiPreferences } from './credentialStore';

export class AiApiError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(message: string, code = 'API_ERROR', status?: number) {
    super(message);
    this.name = 'AiApiError';
    this.code = code;
    this.status = status;
  }
}

async function getOptionalHeaders(): Promise<Record<string, string>> {
  try {
    return await optionalAuthHeaders();
  } catch {
    return {};
  }
}

function parseEmotionAnalysis(
  raw: unknown,
  fallbackEmotion: unknown,
): EmotionAnalysis | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const ea = raw as Record<string, unknown>;
  const source =
    ea.source === 'user_command' || ea.source === 'baseline' || ea.source === 'autonomous'
      ? ea.source
      : 'autonomous';
  const secondary: EmotionKey[] = Array.isArray(ea.userSecondaryEmotions)
    ? ea.userSecondaryEmotions
        .map((item) => normalizeEmotion(item, 'neutral'))
        .filter((e) => e !== 'neutral')
    : [];
  return {
    userEmotion: normalizeEmotion(ea.userEmotion, 'neutral'),
    userSecondaryEmotions: Array.from(new Set(secondary)),
    jarvisEmotion: normalizeEmotion(ea.jarvisEmotion ?? fallbackEmotion, 'neutral'),
    confidence:
      typeof ea.confidence === 'number' && Number.isFinite(ea.confidence)
        ? Math.max(0, Math.min(1, ea.confidence))
        : 0.5,
    source,
    reason: typeof ea.reason === 'string' && ea.reason.trim() ? ea.reason.trim() : undefined,
    transitionedFrom:
      typeof ea.transitionedFrom === 'string'
        ? normalizeEmotion(ea.transitionedFrom, 'neutral')
        : undefined,
    resetToAuto: ea.resetToAuto === true ? true : undefined,
  };
}

function mapPayloadToResponse(payload: Record<string, unknown>): AssistantModelResponse {
  const text = typeof payload.text === 'string' ? payload.text.trim() : '';
  if (!text) {
    throw new AiApiError(
      'Received an empty response from the AI server. Please try again.',
      'EMPTY_RESPONSE',
      502,
    );
  }

  const emotionAnalysis = parseEmotionAnalysis(payload.emotionAnalysis, payload.suggestedEmotion);
  const suggestedEmotion =
    emotionAnalysis?.jarvisEmotion ?? normalizeEmotion(payload.suggestedEmotion, 'neutral');
  const responseSource =
    payload.source === 'local' || payload.source === 'simulation'
      ? payload.source
      : 'openrouter';

  return {
    text,
    suggestedEmotion,
    emotionAnalysis,
    source: responseSource,
    model: typeof payload.model === 'string' ? payload.model : undefined,
    task: typeof payload.task === 'string' ? payload.task : undefined,
    agent: typeof payload.agent === 'string' ? payload.agent : undefined,
    usedFallback: payload.usedFallback === true ? true : undefined,
    memoriesUsed: Array.isArray(payload.memoriesUsed)
      ? (payload.memoriesUsed as Array<{ id: string; title: string; category: MemoryCategory }>)
      : undefined,
    memoriesSaved: Array.isArray(payload.memoriesSaved)
      ? (payload.memoriesSaved as MemoryItem[])
      : undefined,
    pendingSensitiveMemories: Array.isArray(payload.pendingSensitiveMemories)
      ? (payload.pendingSensitiveMemories as PendingSensitiveMemory[])
      : undefined,
    memoryStatus:
      payload.memoryStatus === 'active' ||
      payload.memoryStatus === 'disabled' ||
      payload.memoryStatus === 'unauthenticated' ||
      payload.memoryStatus === 'error'
        ? payload.memoryStatus
        : undefined,
  };
}

/**
 * OpenRouter-backed client adapter implementing IAssistantModelService.
 * Never accesses API keys or external AI providers directly from the browser.
 */
export class OpenRouterAssistantService implements IAssistantModelService {
  private readonly endpoint = '/api/chat';
  private readonly streamEndpoint = '/api/chat/stream';

  async sendMessage(req: AssistantModelRequest): Promise<AssistantModelResponse> {
    const authHeaders = await getOptionalHeaders();
    let response: Response;
    try {
      response = await fetch(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          prompt: req.prompt,
          conversationId: req.conversationId,
          history: req.history,
          currentEmotion: req.currentEmotion ?? 'neutral',
          viaVoice: req.viaVoice === true,
        }),
        signal: req.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      throw new AiApiError(
        'Network error: unable to reach the JARVIS server. Please check your connection and try again.',
        'NETWORK_ERROR',
      );
    }

    let payload: Record<string, unknown> | null = null;
    try {
      payload = (await response.json()) as Record<string, unknown>;
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const serverMessage =
        payload && typeof payload.error === 'string' && payload.error.trim()
          ? payload.error.trim()
          : `Request failed (${response.status}). Please try again.`;
      const code = payload && typeof payload.code === 'string' ? payload.code : 'API_ERROR';
      throw new AiApiError(serverMessage, code, response.status);
    }

    return mapPayloadToResponse(payload ?? {});
  }

  async streamMessage(
    req: AssistantModelRequest,
    callbacks: {
      onDelta: (delta: string) => void;
      onMeta?: (meta: { task?: string; agent?: string; model?: string }) => void;
    },
  ): Promise<AssistantModelResponse> {
    const authHeaders = await getOptionalHeaders();
    let response: Response;
    try {
      response = await fetch(this.streamEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          prompt: req.prompt,
          conversationId: req.conversationId,
          history: req.history,
          currentEmotion: req.currentEmotion ?? 'neutral',
          viaVoice: req.viaVoice === true,
          stream: true,
        }),
        signal: req.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      throw new AiApiError(
        'Network error: unable to reach the JARVIS server. Please check your connection.',
        'NETWORK_ERROR',
      );
    }

    if (!response.ok || !response.body) {
      let payload: Record<string, unknown> | null = null;
      try {
        payload = (await response.json()) as Record<string, unknown>;
      } catch {
        payload = null;
      }
      const message =
        payload && typeof payload.error === 'string' && payload.error.trim()
          ? payload.error.trim()
          : `Streaming request failed (${response.status}).`;
      const code = payload && typeof payload.code === 'string' ? payload.code : 'API_ERROR';
      throw new AiApiError(message, code, response.status);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalResponse: AssistantModelResponse | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sepIdx: number;
      while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, sepIdx);
        buffer = buffer.slice(sepIdx + 2);
        let eventName = 'message';
        let dataLine = '';
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) continue;
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(dataLine) as Record<string, unknown>;
        } catch {
          continue;
        }
        if (eventName === 'meta') {
          callbacks.onMeta?.({
            task: typeof parsed.task === 'string' ? parsed.task : undefined,
            agent: typeof parsed.agent === 'string' ? parsed.agent : undefined,
            model: typeof parsed.model === 'string' ? parsed.model : undefined,
          });
        } else if (eventName === 'delta' && typeof parsed.delta === 'string') {
          callbacks.onDelta(parsed.delta);
        } else if (eventName === 'error') {
          throw new AiApiError(
            typeof parsed.error === 'string' ? parsed.error : 'Streaming error.',
            typeof parsed.code === 'string' ? parsed.code : 'UPSTREAM_ERROR',
            typeof parsed.status === 'number' ? parsed.status : 502,
          );
        } else if (eventName === 'done') {
          finalResponse = mapPayloadToResponse(parsed);
        }
      }
    }

    if (!finalResponse) {
      throw new AiApiError('Stream ended unexpectedly without a response.', 'EMPTY_RESPONSE', 502);
    }
    return finalResponse;
  }
}

export const aiAssistantService = new OpenRouterAssistantService();

// --- Credentials, Model Catalog, Usage & Preferences API Clients ---

export interface CredentialsOverview {
  ok: boolean;
  scope: 'user' | 'local-workspace';
  authenticated: boolean;
  storage: {
    mode: string;
    encryption: string;
    keySource: string;
    desktopTarget: string;
  };
  providers: {
    openrouter: CredentialStatusSummary;
    elevenlabs: CredentialStatusSummary;
  };
  preferences: UserAiPreferences;
  sessionUsage: {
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
  };
  openRouterBaseUrl: string;
  taskCategories: Array<{ key: TaskCategory; label: string; description: string }>;
}

export async function fetchCredentialsOverview(): Promise<CredentialsOverview> {
  const headers = await getOptionalHeaders();
  const res = await fetch('/api/credentials', { headers });
  if (!res.ok) {
    throw new AiApiError('Unable to load API configuration.', 'API_ERROR', res.status);
  }
  return (await res.json()) as CredentialsOverview;
}

export async function saveProviderApiKey(
  provider: CredentialProviderId,
  apiKey: string,
  options?: { voiceId?: string; skipTest?: boolean },
): Promise<{
  ok: boolean;
  status: CredentialStatusSummary;
  verification?: { ok: boolean; info?: unknown; subscription?: unknown };
  preferences?: UserAiPreferences;
}> {
  const headers = await getOptionalHeaders();
  const res = await fetch(`/api/credentials/${provider}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({
      apiKey,
      voiceId: options?.voiceId,
      skipTest: options?.skipTest,
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new AiApiError(
      typeof payload.error === 'string' ? payload.error : 'Failed to save API key.',
      typeof payload.code === 'string' ? payload.code : 'API_ERROR',
      res.status,
    );
  }
  return payload as {
    ok: boolean;
    status: CredentialStatusSummary;
    verification?: { ok: boolean; info?: unknown; subscription?: unknown };
    preferences?: UserAiPreferences;
  };
}

export async function removeProviderApiKey(
  provider: CredentialProviderId,
): Promise<{ ok: boolean; status: CredentialStatusSummary }> {
  const headers = await getOptionalHeaders();
  const res = await fetch(`/api/credentials/${provider}`, {
    method: 'DELETE',
    headers,
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new AiApiError('Failed to remove API key.', 'API_ERROR', res.status);
  }
  return payload as { ok: boolean; status: CredentialStatusSummary };
}

export async function testProviderConnection(
  provider: CredentialProviderId,
  apiKey?: string,
): Promise<Record<string, unknown>> {
  const headers = await getOptionalHeaders();
  const res = await fetch(`/api/credentials/${provider}/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(apiKey ? { apiKey } : {}),
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new AiApiError(
      typeof payload.error === 'string' ? payload.error : 'Connection test failed.',
      typeof payload.code === 'string' ? payload.code : 'API_ERROR',
      res.status,
    );
  }
  return payload;
}

export async function updateAiPreferences(
  patch: Partial<{
    primaryModel: string;
    fallbackModel: string;
    taskModels: Partial<Record<TaskCategory, string>>;
    elevenLabsVoiceId: string;
    elevenLabsModelId: string;
  }>,
): Promise<UserAiPreferences> {
  const headers = await getOptionalHeaders();
  const res = await fetch('/api/preferences', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(patch),
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new AiApiError(
      typeof payload.error === 'string' ? payload.error : 'Failed to save preferences.',
      typeof payload.code === 'string' ? payload.code : 'API_ERROR',
      res.status,
    );
  }
  return payload.preferences as UserAiPreferences;
}

export async function fetchOpenRouterCatalog(params?: {
  q?: string;
  freeOnly?: boolean;
  refresh?: boolean;
}): Promise<{ models: OpenRouterModelInfo[]; total: number; cached: boolean }> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.freeOnly) qs.set('free', '1');
  if (params?.refresh) qs.set('refresh', '1');
  const res = await fetch(`/api/openrouter/models?${qs.toString()}`);
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new AiApiError(
      typeof payload.error === 'string' ? payload.error : 'Failed to load models.',
      'API_ERROR',
      res.status,
    );
  }
  return {
    models: Array.isArray(payload.models) ? (payload.models as OpenRouterModelInfo[]) : [],
    total: typeof payload.total === 'number' ? payload.total : 0,
    cached: payload.cached === true,
  };
}

export async function fetchOpenRouterUsage(): Promise<{
  configured: boolean;
  account: {
    label?: string;
    usage?: number;
    limit?: number | null;
    limitRemaining?: number | null;
    isFreeTier?: boolean;
    rateLimit?: { requests?: number; interval?: string } | null;
  } | null;
  error?: string;
  session: CredentialsOverview['sessionUsage'];
}> {
  const headers = await getOptionalHeaders();
  const res = await fetch('/api/openrouter/usage', { headers });
  return res.json();
}

export async function fetchElevenLabsUsage(): Promise<{
  configured: boolean;
  subscription: {
    tier: string;
    status: string;
    characterCount: number;
    characterLimit: number;
    nextResetUnix: number | null;
    voiceLimit: number | null;
  } | null;
  error?: string;
}> {
  const headers = await getOptionalHeaders();
  const res = await fetch('/api/voice/elevenlabs/usage', { headers });
  return res.json();
}

// Re-export authFetch so unused warning doesn't happen if needed later
export { authFetch };
