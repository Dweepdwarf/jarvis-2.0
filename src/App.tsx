import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  Brain,
  Home,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Minimize2,
  Settings,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ActivityPanel } from './components/ActivityPanel';
import { AgentPanel } from './components/AgentPanel';
import { ChatInterface } from './components/ChatInterface';
import { Dashboard } from './components/Dashboard';
import { FloatingAssistant } from './components/FloatingAssistant';
import { MemoryPanel } from './components/MemoryPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { SetupWizard } from './components/SetupWizard';
import { getEmotionProfile } from './controllers/EmotionController';
import {
  DEFAULT_SETTINGS,
  INITIAL_ACTIVITY,
  INITIAL_AGENTS,
  INITIAL_CONVERSATIONS,
  INITIAL_GESTURES,
} from './data/seedData';
import { auth, logOut, signInWithGoogle } from './lib/firebase';
import { aiAssistantService, fetchCredentialsOverview } from './services/aiClient';
import { memoryRepository } from './services/memoryClient';
import {
  getAccentPreset,
  normalizeCustomPalette,
  parseSpherePaletteCommand,
} from './services/spherePalette';
import { voiceOrchestrator } from './services/voiceOrchestrator';
import {
  createId,
  formatTimeShort,
  playSubtleChime,
} from './services/simulator';
import type {
  ActivityEvent,
  ConversationThread,
  EmotionKey,
  FloatingPosition,
  GestureBinding,
  JarvisSettings,
  MemoryItem,
  NavSection,
  PendingSensitiveMemory,
  SphereState,
  VoiceTransportMode,
} from './types/jarvis';

const SETTINGS_STORAGE_KEY = 'jarvis.settings.v1';
const WIZARD_DISMISSED_KEY = 'jarvis.setupWizardDismissed.v1';

const NAV_ITEMS: Array<{
  key: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'home', label: 'Home', icon: Home },
  { key: 'conversations', label: 'Conversations', icon: MessageSquare },
  { key: 'memory', label: 'Memory', icon: Brain },
  { key: 'agents', label: 'Agents', icon: Bot },
  { key: 'activity', label: 'Activity', icon: Activity },
  { key: 'settings', label: 'Settings', icon: Settings },
];

function loadInitialSettings(): JarvisSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<JarvisSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        sphereCustomPalette: normalizeCustomPalette(
          parsed.sphereCustomPalette,
          DEFAULT_SETTINGS.sphereCustomPalette,
        ),
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_SETTINGS;
}

export default function App() {
  const [section, setSection] = useState<NavSection>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [floatingMode, setFloatingMode] = useState(false);

  const [settings, setSettings] = useState<JarvisSettings>(loadInitialSettings);
  const [emotion, setEmotion] = useState<EmotionKey>(() => loadInitialSettings().defaultEmotion);
  const [sphereState, setSphereState] = useState<SphereState>('idle');
  const [audioLevel, setAudioLevel] = useState(0);

  const [voiceActive, setVoiceActive] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [transportMode, setTransportMode] = useState<VoiceTransportMode>('idle');
  const [voiceCaption, setVoiceCaption] = useState('');
  const [lastAssistantReply, setLastAssistantReply] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [threads, setThreads] = useState<ConversationThread[]>(INITIAL_CONVERSATIONS);
  const [activeThreadId, setActiveThreadId] = useState<string>(INITIAL_CONVERSATIONS[0].id);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [memoryItems, setMemoryItems] = useState<MemoryItem[]>([]);
  const [memoryLoading, setMemoryLoading] = useState(false);
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [autoMemoryExtraction, setAutoMemoryExtraction] = useState(true);
  const [pendingSensitive, setPendingSensitive] = useState<PendingSensitiveMemory[]>([]);
  const [activity, setActivity] = useState<ActivityEvent[]>(INITIAL_ACTIVITY);
  const [gestures, setGestures] = useState<GestureBinding[]>(INITIAL_GESTURES);
  const [wizardOpen, setWizardOpen] = useState(false);

  const threadsRef = useRef<ConversationThread[]>(threads);
  const activeThreadIdRef = useRef<string>(activeThreadId);
  const emotionRef = useRef<EmotionKey>(emotion);
  const requestIdRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isGeneratingRef = useRef<boolean>(false);

  useEffect(() => {
    threadsRef.current = threads;
  }, [threads]);

  useEffect(() => {
    activeThreadIdRef.current = activeThreadId;
  }, [activeThreadId]);

  useEffect(() => {
    emotionRef.current = emotion;
  }, [emotion]);

  // Persist user UI preferences locally (memories are stored exclusively in PostgreSQL)
  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors
    }
  }, [settings]);

  // Sync selected interface accent colour to CSS variables
  useEffect(() => {
    const preset = getAccentPreset(settings.accentColor);
    const root = document.documentElement.style;
    root.setProperty('--jarvis-accent', preset.hex);
    root.setProperty('--jarvis-accent-soft', preset.soft);
    root.setProperty('--jarvis-accent-tint', preset.tint);
    root.setProperty('--jarvis-accent-glow', `${preset.hex}3d`);
  }, [settings.accentColor]);

  const loadMemories = useCallback(async () => {
    if (!auth.currentUser) {
      setMemoryItems([]);
      setMemoryError(null);
      setMemoryLoading(false);
      return;
    }
    setMemoryLoading(true);
    setMemoryError(null);
    try {
      const [rows, memSettings] = await Promise.all([
        memoryRepository.list(),
        memoryRepository.getSettings(),
      ]);
      setMemoryItems(rows);
      setAutoMemoryExtraction(memSettings.autoMemoryExtraction);
    } catch (err) {
      setMemoryError(
        err instanceof Error ? err.message : 'Unable to load memories from the database.',
      );
    } finally {
      setMemoryLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthLoading(false);
      if (user) {
        void loadMemories();
      } else {
        setMemoryItems([]);
        setMemoryError(null);
        setPendingSensitive([]);
      }
    });
    return () => unsubscribe();
  }, [loadMemories]);

  // Offer optional first-time Setup Wizard once when OpenRouter is not yet configured
  useEffect(() => {
    let cancelled = false;
    let dismissed = false;
    try {
      dismissed = window.localStorage.getItem(WIZARD_DISMISSED_KEY) === '1';
    } catch {
      dismissed = false;
    }
    if (dismissed) return undefined;

    void fetchCredentialsOverview()
      .then((overview) => {
        if (!cancelled && !overview.providers.openrouter.configured) {
          setWizardOpen(true);
        }
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, []);

  // Escape exits compact floating mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && floatingMode) {
        setFloatingMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [floatingMode]);

  const stopVoiceSession = useCallback(() => {
    voiceOrchestrator.stop();
    setVoiceActive(false);
    setMicActive(false);
    setTransportMode('idle');
    setAudioLevel(0);
    setVoiceCaption('');
    if (!isGeneratingRef.current) {
      setSphereState('idle');
    }
  }, []);

  // Safe unmount cleanup + network disconnect recovery
  useEffect(() => {
    const handleOffline = () => {
      if (voiceOrchestrator.isRunning) {
        voiceOrchestrator.stop();
        setVoiceActive(false);
        setMicActive(false);
        setTransportMode('idle');
        setAudioLevel(0);
        setSphereState('error');
        setVoiceCaption('Offline · Network connection lost. Voice stopped safely.');
      }
    };
    const handleOnline = () => {
      setSphereState((prev) => (prev === 'error' ? 'idle' : prev));
      setVoiceCaption((prev) => (prev.startsWith('Offline') ? 'Back online · Ready for text or voice.' : prev));
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      abortControllerRef.current?.abort();
      voiceOrchestrator.dispose();
    };
  }, []);

  const pushActivity = useCallback(
    (
      kind: ActivityEvent['kind'],
      title: string,
      detail: string,
      emo?: EmotionKey,
    ) => {
      setActivity((prev) => [
        {
          id: createId('act'),
          kind,
          title,
          detail,
          timestamp: `Today · ${formatTimeShort()}`,
          emotion: emo,
        },
        ...prev,
      ]);
    },
    [],
  );

  const handleUpdateSettings = useCallback((patch: Partial<JarvisSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (voiceOrchestrator.isRunning) {
        voiceOrchestrator.updateConfig({
          listeningMode: next.listeningMode,
          wakeWordEnabled: next.wakeWordEnabled,
          preferredLanguage: next.preferredLanguage,
          autoLanguageDetection: next.autoLanguageDetection,
          speechInterruptionEnabled: next.speechInterruptionEnabled,
          autoResponsePlayback: next.autoResponsePlayback,
          inactivityTimeoutSec: next.inactivityTimeoutSec,
          listeningSensitivity: next.listeningSensitivity,
          emotionalVoiceDelivery: next.emotionalVoiceDelivery,
          speechPace: next.speechPace,
          voiceVolume: next.voiceVolume,
          selectedMicId: next.selectedMicId,
          selectedVoiceUri: next.selectedVoiceUri,
          voiceOutputProvider: next.voiceOutputProvider,
          elevenLabsVoiceId: next.elevenLabsVoiceId,
        });
      }
      return next;
    });
  }, []);

  const appendTranscriptMessage = useCallback(
    (role: 'user' | 'assistant', content: string, language?: string) => {
      const targetThreadId = activeThreadIdRef.current;
      const msg = {
        id: createId('msg'),
        role,
        content,
        timestamp: formatTimeShort(),
        emotion: role === 'assistant' ? emotionRef.current : undefined,
        source: role === 'assistant' ? ('openrouter' as const) : undefined,
        viaVoice: true,
        language,
      };
      setThreads((prev) =>
        prev.map((t) =>
          t.id === targetThreadId
            ? {
                ...t,
                updatedAt: 'Just now',
                preview: content,
                title:
                  role === 'user' && t.messages.length <= 1 && t.title === 'New conversation'
                    ? content.slice(0, 38)
                    : t.title,
                messages: [...t.messages, msg],
              }
            : t,
        ),
      );
      if (role === 'assistant') {
        setLastAssistantReply(content);
      }
    },
    [],
  );

  const sendMessageCore = useCallback(
    async (
      rawText: string,
      options?: { viaVoice?: boolean; language?: string; keepVoiceActive?: boolean },
    ): Promise<{ reply: string; userEmotion: EmotionKey; jarvisEmotion: EmotionKey } | null> => {
      const text = rawText.trim();
      if (!text || isGeneratingRef.current) return null;

      if (!options?.keepVoiceActive && voiceOrchestrator.isRunning) {
        stopVoiceSession();
      }

      // Instant local handling for sphere colour & appearance commands (text and voice!)
      const paletteCommand = parseSpherePaletteCommand(text);
      if (paletteCommand) {
        const nowTime = formatTimeShort();
        const targetId = activeThreadIdRef.current;
        if (paletteCommand.kind === 'reset_emotion') {
          setSettings((prev) => ({ ...prev, sphereColorMode: 'emotion' }));
          const replyText = 'Restored automatic emotion-driven colours for the sphere.';
          setLastAssistantReply(replyText);
          setThreads((prev) =>
            prev.map((t) =>
              t.id === targetId
                ? {
                    ...t,
                    updatedAt: 'Just now',
                    preview: replyText,
                    messages: [
                      ...t.messages,
                      { id: createId('msg'), role: 'user', content: text, timestamp: nowTime, viaVoice: options?.viaVoice },
                      { id: createId('msg'), role: 'assistant', content: replyText, timestamp: nowTime, emotion: emotionRef.current, source: 'local', viaVoice: options?.viaVoice },
                    ],
                  }
                : t,
            ),
          );
          pushActivity('settings', 'Sphere colours reset', 'Returned to automatic emotional colours.', emotionRef.current);
          return { reply: replyText, userEmotion: 'neutral', jarvisEmotion: emotionRef.current };
        }
        if (paletteCommand.palette) {
          setSettings((prev) => ({
            ...prev,
            sphereColorMode: 'custom',
            sphereCustomPalette: { ...paletteCommand.palette! },
          }));
          const replyText = `Done. Switched sphere appearance to ${paletteCommand.label}.`;
          setLastAssistantReply(replyText);
          setThreads((prev) =>
            prev.map((t) =>
              t.id === targetId
                ? {
                    ...t,
                    updatedAt: 'Just now',
                    preview: replyText,
                    messages: [
                      ...t.messages,
                      { id: createId('msg'), role: 'user', content: text, timestamp: nowTime, viaVoice: options?.viaVoice },
                      { id: createId('msg'), role: 'assistant', content: replyText, timestamp: nowTime, emotion: emotionRef.current, source: 'local', viaVoice: options?.viaVoice },
                    ],
                  }
                : t,
            ),
          );
          pushActivity('settings', 'Sphere colour changed', `Applied ${paletteCommand.label}.`, emotionRef.current);
          return { reply: replyText, userEmotion: 'neutral', jarvisEmotion: emotionRef.current };
        }
      }

      setChatError(null);
      setIsGenerating(true);
      isGeneratingRef.current = true;

      const requestId = ++requestIdRef.current;
      const targetThreadId = activeThreadIdRef.current;
      const currentThread = threadsRef.current.find((t) => t.id === targetThreadId);

      // Build clean multi-turn context from real conversation turns (both text & voice!)
      const history = (currentThread?.messages ?? [])
        .filter((m) => !m.isError && !m.simulatedNote)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const nowStr = formatTimeShort();
      const userMsg = {
        id: createId('msg'),
        role: 'user' as const,
        content: text,
        timestamp: nowStr,
        viaVoice: options?.viaVoice,
        language: options?.language,
      };

      setThreads((prev) =>
        prev.map((t) =>
          t.id === targetThreadId
            ? {
                ...t,
                updatedAt: 'Just now',
                preview: text,
                title:
                  t.messages.length <= 1 && t.title === 'New conversation'
                    ? text.slice(0, 38)
                    : t.title,
                messages: [...t.messages, userMsg],
              }
            : t,
        ),
      );

      if (settings.chimeEnabled && !options?.viaVoice) {
        playSubtleChime('soft');
      }

      setSphereState('thinking');
      setVoiceCaption('Thinking · Generating response via OpenRouter…');

      const draftAssistantId = !options?.viaVoice ? createId('msg') : null;
      let streamedText = '';

      try {
        const requestPayload = {
          prompt: text,
          conversationId: targetThreadId,
          history,
          currentEmotion: emotionRef.current,
          viaVoice: options?.viaVoice === true,
          signal: controller.signal,
        };

        const reply = draftAssistantId
          ? await aiAssistantService.streamMessage(requestPayload, {
              onMeta: (meta) => {
                if (requestId !== requestIdRef.current) return;
                if (meta.agent && meta.agent !== 'JARVIS Core') {
                  setVoiceCaption(`Thinking · ${meta.agent} via OpenRouter…`);
                }
              },
              onDelta: (delta) => {
                if (requestId !== requestIdRef.current) return;
                streamedText += delta;
                setLastAssistantReply(streamedText);
                setThreads((prev) =>
                  prev.map((t) => {
                    if (t.id !== targetThreadId) return t;
                    const exists = t.messages.some((m) => m.id === draftAssistantId);
                    if (!exists) {
                      return {
                        ...t,
                        updatedAt: 'Just now',
                        preview: streamedText,
                        messages: [
                          ...t.messages,
                          {
                            id: draftAssistantId,
                            role: 'assistant' as const,
                            content: streamedText,
                            timestamp: formatTimeShort(),
                            emotion: emotionRef.current,
                            state: 'thinking' as const,
                            source: 'openrouter' as const,
                          },
                        ],
                      };
                    }
                    return {
                      ...t,
                      updatedAt: 'Just now',
                      preview: streamedText,
                      messages: t.messages.map((m) =>
                        m.id === draftAssistantId ? { ...m, content: streamedText } : m,
                      ),
                    };
                  }),
                );
              },
            })
          : await aiAssistantService.sendMessage(requestPayload);

        if (requestId !== requestIdRef.current) return null;

        const analysis = reply.emotionAnalysis;
        const isCommand = analysis?.source === 'user_command';
        const resetToAuto = analysis?.resetToAuto === true;

        if (resetToAuto && !settings.autoExpressiveTransitions) {
          setSettings((prev) => ({ ...prev, autoExpressiveTransitions: true }));
        }

        const shouldSwitchEmotion = isCommand || resetToAuto || settings.autoExpressiveTransitions;
        const nextEmotion = shouldSwitchEmotion ? reply.suggestedEmotion : emotionRef.current;

        if (shouldSwitchEmotion && nextEmotion !== emotionRef.current) {
          setEmotion(nextEmotion);
          const nextProfile = getEmotionProfile(nextEmotion);
          const userLabel = analysis
            ? getEmotionProfile(analysis.userEmotion).label
            : nextProfile.label;
          pushActivity(
            'emotion',
            `Expression shifted to ${nextProfile.label}`,
            analysis?.reason ??
              `User state: ${userLabel} · Confidence ${Math.round((analysis?.confidence ?? 0.5) * 100)}%`,
            nextEmotion,
          );
        }

        setLastAssistantReply(reply.text);
        if (!options?.keepVoiceActive) {
          setSphereState('idle');
          setVoiceCaption('');
        }
        if (settings.chimeEnabled && !options?.viaVoice) {
          playSubtleChime('reply');
        }

        const noteParts: string[] = [];
        if (reply.memoriesUsed && reply.memoriesUsed.length > 0) {
          noteParts.push(
            `Used ${reply.memoriesUsed.length} ${reply.memoriesUsed.length === 1 ? 'memory' : 'memories'}`,
          );
        }
        if (reply.memoriesSaved && reply.memoriesSaved.length > 0) {
          noteParts.push(
            `Saved ${reply.memoriesSaved.length} ${reply.memoriesSaved.length === 1 ? 'note' : 'notes'}`,
          );
          void loadMemories();
        }
        if (reply.pendingSensitiveMemories && reply.pendingSensitiveMemories.length > 0) {
          setPendingSensitive((prev) => [
            ...reply.pendingSensitiveMemories!,
            ...prev,
          ]);
        }

        const finalMsgId = draftAssistantId ?? createId('msg');
        const assistantMsg = {
          id: finalMsgId,
          role: 'assistant' as const,
          content: reply.text,
          timestamp: formatTimeShort(),
          emotion: nextEmotion,
          emotionAnalysis: analysis,
          state: options?.keepVoiceActive ? ('speaking' as const) : ('idle' as const),
          source: reply.source,
          modelLabel: reply.model ?? 'openrouter/free',
          task: reply.task,
          agent: reply.agent,
          usedFallback: reply.usedFallback,
          memoryNote: noteParts.length > 0 ? noteParts.join(' · ') : undefined,
          viaVoice: options?.viaVoice,
          language: options?.language,
        };

        setThreads((prev) =>
          prev.map((t) => {
            if (t.id !== targetThreadId) return t;
            const hasDraft = draftAssistantId && t.messages.some((m) => m.id === draftAssistantId);
            return {
              ...t,
              updatedAt: 'Just now',
              preview: reply.text,
              messages: hasDraft
                ? t.messages.map((m) => (m.id === draftAssistantId ? assistantMsg : m))
                : [...t.messages, assistantMsg],
            };
          }),
        );

        pushActivity(
          options?.viaVoice ? 'voice' : 'interaction',
          options?.viaVoice ? 'Voice reply generated' : 'OpenRouter response generated',
          text.slice(0, 90),
          reply.suggestedEmotion,
        );

        return {
          reply: reply.text,
          userEmotion: analysis?.userEmotion ?? 'neutral',
          jarvisEmotion: nextEmotion,
        };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return null;
        if (requestId !== requestIdRef.current) return null;

        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : 'Unable to generate a response right now. Please try again.';

        setSphereState('error');
        setChatError(message);
        setVoiceCaption('OpenRouter request failed · You can retry below');
        setLastAssistantReply(null);

        const errorMsg = {
          id: draftAssistantId ?? createId('msg'),
          role: 'assistant' as const,
          content: message,
          timestamp: formatTimeShort(),
          state: 'error' as const,
          isError: true,
        };

        setThreads((prev) =>
          prev.map((t) => {
            if (t.id !== targetThreadId) return t;
            const hasDraft = draftAssistantId && t.messages.some((m) => m.id === draftAssistantId);
            return {
              ...t,
              updatedAt: 'Just now',
              messages: hasDraft
                ? t.messages.map((m) => (m.id === draftAssistantId ? errorMsg : m))
                : [...t.messages, errorMsg],
            };
          }),
        );

        pushActivity('state', 'OpenRouter request failed', message.slice(0, 110));
        return null;
      } finally {
        if (requestId === requestIdRef.current) {
          isGeneratingRef.current = false;
          setIsGenerating(false);
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
        }
      }
    },
    [
      loadMemories,
      pushActivity,
      settings.autoExpressiveTransitions,
      settings.chimeEnabled,
      stopVoiceSession,
    ],
  );

  const handleSendMessage = useCallback(
    (rawText: string) => {
      void sendMessageCore(rawText);
    },
    [sendMessageCore],
  );

  const handleToggleVoice = useCallback(async () => {
    if (voiceActive || voiceOrchestrator.isRunning) {
      stopVoiceSession();
      pushActivity('voice', 'Voice session stopped', 'Microphone released immediately.');
      return;
    }

    setChatError(null);
    setVoiceActive(true);
    if (settings.chimeEnabled) {
      playSubtleChime('wake');
    }

    const activeThread = threadsRef.current.find((t) => t.id === activeThreadIdRef.current);
    const history = (activeThread?.messages ?? [])
      .filter((m) => !m.isError && !m.simulatedNote)
      .map((m) => ({ role: m.role, content: m.content }));

    const authToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null;

    pushActivity(
      'voice',
      'Voice session started',
      `Mode: ${settings.listeningMode} · Language: ${settings.preferredLanguage}`,
    );

    await voiceOrchestrator.start(
      {
        listeningMode: settings.listeningMode,
        wakeWordEnabled: settings.wakeWordEnabled,
        preferredLanguage: settings.preferredLanguage,
        autoLanguageDetection: settings.autoLanguageDetection,
        speechInterruptionEnabled: settings.speechInterruptionEnabled,
        autoResponsePlayback: settings.autoResponsePlayback,
        inactivityTimeoutSec: settings.inactivityTimeoutSec,
        listeningSensitivity: settings.listeningSensitivity,
        emotionalVoiceDelivery: settings.emotionalVoiceDelivery,
        speechPace: settings.speechPace,
        voiceVolume: settings.voiceVolume,
        selectedMicId: settings.selectedMicId,
        selectedVoiceUri: settings.selectedVoiceUri,
        voiceOutputProvider: settings.voiceOutputProvider,
        elevenLabsVoiceId: settings.elevenLabsVoiceId,
        currentEmotion: emotionRef.current,
        history,
        authToken,
      },
      {
        onStatusChange: (status, caption) => {
          setVoiceCaption(caption);
          if (status === 'standby-wake') {
            setSphereState('sleeping');
          } else if (status === 'listening') {
            setSphereState('listening');
          } else if (status === 'thinking' || status === 'connecting') {
            setSphereState('thinking');
          } else if (status === 'speaking') {
            setSphereState('speaking');
          } else if (status === 'interrupted') {
            setSphereState('interrupted');
          } else if (status === 'error' || status === 'offline') {
            setSphereState('error');
          } else {
            setSphereState('idle');
          }
        },
        onTransportChange: (mode) => {
          setTransportMode(mode);
        },
        onAudioLevel: (lvl) => {
          setAudioLevel(lvl);
        },
        onTranscriptMessage: (role, text, language) => {
          appendTranscriptMessage(role, text, language);
        },
        onFallbackUserUtterance: async (text, language) => {
          return await sendMessageCore(text, {
            viaVoice: true,
            language,
            keepVoiceActive: true,
          });
        },
        onError: (message) => {
          setChatError(message);
          pushActivity('voice', 'Voice error', message.slice(0, 120));
        },
        onMicStateChange: (active) => {
          setMicActive(active);
        },
        onInterrupted: () => {
          pushActivity('voice', 'Speech interrupted', 'Returned immediately to listening.');
        },
        onSessionStopped: () => {
          setVoiceActive(false);
          setMicActive(false);
          setTransportMode('idle');
          setAudioLevel(0);
        },
      },
    );
  }, [
    appendTranscriptMessage,
    pushActivity,
    sendMessageCore,
    settings,
    stopVoiceSession,
    voiceActive,
  ]);

  const handleInterruptSpeech = useCallback(() => {
    voiceOrchestrator.interruptPlayback();
  }, []);

  const handleEnterFloatingMode = useCallback(() => {
    setFloatingMode(true);
    pushActivity(
      'floating',
      'Entered compact floating preview',
      'Draggable frameless sphere active inside this window.',
    );
  }, [pushActivity]);

  const handleCreateThread = useCallback(() => {
    setChatError(null);
    const newThread: ConversationThread = {
      id: createId('thread'),
      title: 'New conversation',
      updatedAt: 'Just now',
      preview: 'Ready for OpenRouter chat.',
      messages: [
        {
          id: createId('msg'),
          role: 'assistant',
          content:
            "Started a new conversation with JARVIS via OpenRouter. Send a message and I'll keep track of context within this thread.",
          timestamp: formatTimeShort(),
          emotion: settings.defaultEmotion,
          simulatedNote: 'Thread prompt',
        },
      ],
    };
    setThreads((prev) => [newThread, ...prev]);
    setActiveThreadId(newThread.id);
  }, [settings.defaultEmotion]);

  const handleDeleteThread = useCallback(
    (id: string) => {
      setThreads((prev) => {
        const next = prev.filter((t) => t.id !== id);
        if (next.length > 0 && activeThreadId === id) {
          setActiveThreadId(next[0].id);
        }
        return next;
      });
    },
    [activeThreadId],
  );

  const handleSignIn = useCallback(async () => {
    try {
      await signInWithGoogle();
      pushActivity('settings', 'Signed in with Google', 'Persistent memory connected.');
    } catch (err) {
      setMemoryError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.',
      );
    }
  }, [pushActivity]);

  const handleSignOut = useCallback(async () => {
    try {
      await logOut();
      setMemoryItems([]);
      setPendingSensitive([]);
      setMemoryError(null);
      pushActivity('settings', 'Signed out', 'Disconnected from persistent memory session.');
    } catch (err) {
      setMemoryError(err instanceof Error ? err.message : 'Failed to sign out.');
    }
  }, [pushActivity]);

  const handleAddMemory = useCallback(
    async (
      entry: Omit<MemoryItem, 'id' | 'updatedAt'>,
      options?: { confirmSensitive?: boolean },
    ) => {
      const saved = await memoryRepository.save(
        { ...entry, id: '', updatedAt: '' },
        options,
      );
      setMemoryItems((prev) => [saved, ...prev]);
      pushActivity('settings', 'Saved persistent memory', saved.title);
    },
    [pushActivity],
  );

  const handleUpdateMemory = useCallback(
    async (
      id: string,
      entry: Omit<MemoryItem, 'id' | 'updatedAt'>,
      options?: { confirmSensitive?: boolean },
    ) => {
      const updated = await memoryRepository.update(id, entry, options);
      setMemoryItems((prev) => prev.map((m) => (m.id === id ? updated : m)));
      pushActivity('settings', 'Updated persistent memory', updated.title);
    },
    [pushActivity],
  );

  const handleRemoveMemory = useCallback(
    async (id: string) => {
      await memoryRepository.remove(id);
      setMemoryItems((prev) => prev.filter((m) => m.id !== id));
      pushActivity('settings', 'Deleted persistent memory', id);
    },
    [pushActivity],
  );

  const handleClearAllMemories = useCallback(async () => {
    await memoryRepository.clearAll();
    setMemoryItems([]);
    setPendingSensitive([]);
    pushActivity('settings', 'Cleared all persistent memories', 'Removed from PostgreSQL.');
  }, [pushActivity]);

  const handleToggleAutoExtraction = useCallback(
    async (next: boolean) => {
      try {
        const updated = await memoryRepository.updateSettings({
          autoMemoryExtraction: next,
        });
        setAutoMemoryExtraction(updated.autoMemoryExtraction);
        pushActivity(
          'settings',
          `Auto memory extraction ${updated.autoMemoryExtraction ? 'enabled' : 'paused'}`,
          'Preference saved to your account.',
        );
      } catch (err) {
        setMemoryError(
          err instanceof Error ? err.message : 'Unable to update memory preference.',
        );
      }
    },
    [pushActivity],
  );

  const handleApprovePending = useCallback(
    async (index: number) => {
      const cand = pendingSensitive[index];
      if (!cand) return;
      try {
        const saved = await memoryRepository.save(
          {
            id: '',
            updatedAt: '',
            category: cand.category,
            title: cand.title,
            content: cand.content,
            sourceLabel: 'Approved from chat',
            isSensitive: true,
            projectGoal: cand.projectGoal,
            projectDecisions: cand.projectDecisions,
            projectProgress: cand.projectProgress,
            projectNextSteps: cand.projectNextSteps,
          },
          { confirmSensitive: true },
        );
        setMemoryItems((prev) => [saved, ...prev]);
        setPendingSensitive((prev) => prev.filter((_, i) => i !== index));
        pushActivity('settings', 'Approved sensitive memory', saved.title);
      } catch (err) {
        setMemoryError(
          err instanceof Error ? err.message : 'Unable to save sensitive memory.',
        );
      }
    },
    [pendingSensitive, pushActivity],
  );

  const handleDismissPending = useCallback((index: number) => {
    setPendingSensitive((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const handleToggleGesture = useCallback((id: string) => {
    setGestures((prev) =>
      prev.map((g) => (g.id === id ? { ...g, enabled: !g.enabled } : g)),
    );
  }, []);

  const handleResetAll = useCallback(() => {
    abortControllerRef.current?.abort();
    requestIdRef.current += 1;
    isGeneratingRef.current = false;
    setIsGenerating(false);
    setChatError(null);
    stopVoiceSession();
    setSettings(DEFAULT_SETTINGS);
    setEmotion(DEFAULT_SETTINGS.defaultEmotion);
    setSphereState('idle');
    setThreads(INITIAL_CONVERSATIONS);
    setActiveThreadId(INITIAL_CONVERSATIONS[0].id);
    setGestures(INITIAL_GESTURES);
    setActivity(INITIAL_ACTIVITY);
    setLastAssistantReply(null);
    setVoiceCaption('');
    try {
      window.localStorage.removeItem(SETTINGS_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, [stopVoiceSession]);

  const handlePositionSaved = useCallback(
    (pos: FloatingPosition) => {
      pushActivity(
        'floating',
        'Floating sphere position saved',
        `Coordinates stored locally (${Math.round(pos.x)}, ${Math.round(pos.y)}).`,
      );
    },
    [pushActivity],
  );

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-[#050507] text-[#F2F2F5]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-[228px] shrink-0 flex-col border-r border-white/[0.06] bg-[#07070A]">
        <div className="px-6 pt-7 pb-6">
          <div className="text-[15px] font-medium tracking-[0.22em] text-[#F2F2F5]">
            JARVIS
          </div>
          <div className="mt-1 text-[11px] text-[#5C5C66]">
            Desktop Companion · Phase 4
          </div>
        </div>

        <nav className="flex-1 px-3 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSection(item.key)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
                  active
                    ? 'bg-[#121218] text-[#F2F2F5]'
                    : 'text-[#8B8B96] hover:bg-white/[0.03] hover:text-[#D4D4DC]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-[#FCA5A5]' : 'text-[#5C5C66]'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/[0.06] p-3 space-y-1">
          {authUser ? (
            <div className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[12px] text-[#A1A1AA]">
              <span className="truncate min-w-0" title={authUser.email ?? 'Signed in'}>
                {authUser.email ?? 'Signed in'}
              </span>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                aria-label="Sign out"
                title="Sign out"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#5C5C66] hover:bg-white/[0.06] hover:text-[#F2F2F5]"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleSignIn()}
              disabled={authLoading}
              className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] text-[#C4C4CE] transition-colors hover:bg-white/[0.04] hover:text-[#F2F2F5] whitespace-nowrap disabled:opacity-50"
            >
              <LogIn className="h-4 w-4 shrink-0 text-[#A78BFA]" />
              <span>Sign in for Memory</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleEnterFloatingMode}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] text-[#8B8B96] transition-colors hover:bg-white/[0.03] hover:text-[#F2F2F5] whitespace-nowrap"
          >
            <Minimize2 className="h-4 w-4 shrink-0 text-[#5C5C66]" />
            <span>Floating Mode</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar & Slide Drawer */}
      <div className="md:hidden fixed top-0 left-0 right-0 z-40 flex items-center justify-between border-b border-white/[0.06] bg-[#07070A] px-4 py-3">
        <span className="text-[14px] font-medium tracking-[0.2em] text-[#F2F2F5]">
          JARVIS
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-label="Toggle navigation menu"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8B8B96] hover:text-[#F2F2F5]"
        >
          {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {mobileMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/70 pt-14"
          onClick={() => setMobileMenuOpen(false)}
        >
          <nav
            className="w-60 h-full border-r border-white/[0.06] bg-[#07070A] p-3 space-y-1"
            onClick={(e) => e.stopPropagation()}
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setSection(item.key);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-medium ${
                    active ? 'bg-[#121218] text-[#F2F2F5]' : 'text-[#8B8B96]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            {authUser ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void handleSignOut();
                }}
                className="mt-4 flex w-full items-center gap-3 border-t border-white/[0.06] px-3.5 pt-4 pb-2 text-[13px] text-[#8B8B96]"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span className="truncate">Sign out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void handleSignIn();
                }}
                className="mt-4 flex w-full items-center gap-3 border-t border-white/[0.06] px-3.5 pt-4 pb-2 text-[13px] text-[#C4C4CE]"
              >
                <LogIn className="h-4 w-4 shrink-0 text-[#A78BFA]" />
                <span>Sign in for Memory</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                handleEnterFloatingMode();
              }}
              className="flex w-full items-center gap-3 px-3.5 py-2.5 text-[13px] text-[#8B8B96]"
            >
              <Minimize2 className="h-4 w-4 shrink-0" />
              <span>Floating Mode</span>
            </button>
          </nav>
        </div>
      )}

      {/* Main Content Stage */}
      <main className="flex-1 min-w-0 h-full pt-[53px] md:pt-0">
        {section === 'home' && (
          <Dashboard
            emotion={emotion}
            sphereState={sphereState}
            audioLevel={audioLevel}
            settings={settings}
            lastAssistantReply={lastAssistantReply}
            isGenerating={isGenerating}
            chatError={chatError}
            voiceActive={voiceActive}
            micActive={micActive}
            transportMode={transportMode}
            voiceCaption={voiceCaption}
            onSendMessage={handleSendMessage}
            onToggleVoice={() => void handleToggleVoice()}
            onInterruptSpeech={handleInterruptSpeech}
            onEnterFloatingMode={handleEnterFloatingMode}
          />
        )}

        {section === 'conversations' && (
          <ChatInterface
            threads={threads}
            activeThreadId={activeThreadId}
            isGenerating={isGenerating}
            pendingSensitive={pendingSensitive}
            onApprovePending={handleApprovePending}
            onDismissPending={handleDismissPending}
            onSelectThread={(id) => {
              setChatError(null);
              setActiveThreadId(id);
            }}
            onCreateThread={handleCreateThread}
            onDeleteThread={handleDeleteThread}
            onSendMessage={handleSendMessage}
          />
        )}

        {section === 'memory' && (
          <MemoryPanel
            items={memoryItems}
            isAuthenticated={Boolean(authUser)}
            authLoading={authLoading}
            userEmail={authUser?.email ?? null}
            loading={memoryLoading}
            error={memoryError}
            autoExtraction={autoMemoryExtraction}
            pendingSensitive={pendingSensitive}
            onSignIn={handleSignIn}
            onAddItem={handleAddMemory}
            onUpdateItem={handleUpdateMemory}
            onRemoveItem={handleRemoveMemory}
            onClearAll={handleClearAllMemories}
            onToggleAutoExtraction={handleToggleAutoExtraction}
            onApprovePending={handleApprovePending}
            onDismissPending={handleDismissPending}
            onRefresh={loadMemories}
          />
        )}

        {section === 'agents' && <AgentPanel agents={INITIAL_AGENTS} />}

        {section === 'activity' && (
          <ActivityPanel
            events={activity}
            onClearEvents={() => setActivity([])}
          />
        )}

        {section === 'settings' && (
          <SettingsPanel
            settings={settings}
            emotion={emotion}
            sphereState={sphereState}
            gestures={gestures}
            micActive={micActive}
            onUpdateSettings={handleUpdateSettings}
            onToggleGesture={handleToggleGesture}
            onDisableMic={stopVoiceSession}
            onEnterFloatingMode={handleEnterFloatingMode}
            onResetAll={handleResetAll}
            onOpenSetupWizard={() => setWizardOpen(true)}
            onCredentialsChanged={() => {
              pushActivity('settings', 'AI provider settings updated', 'API credentials or model preferences changed.');
            }}
          />
        )}
      </main>

      {/* Compact Floating Assistant Simulation Overlay */}
      {floatingMode && (
        <FloatingAssistant
          emotion={emotion}
          sphereState={sphereState}
          audioLevel={audioLevel}
          settings={settings}
          onExpand={() => setFloatingMode(false)}
          onToggleLock={() =>
            handleUpdateSettings({ sphereLocked: !settings.sphereLocked })
          }
          onTriggerVoice={() => void handleToggleVoice()}
          onPositionSaved={handlePositionSaved}
        />
      )}

      {/* Optional First-Time Setup Wizard */}
      <SetupWizard
        open={wizardOpen}
        settings={settings}
        currentEmotion={emotion}
        onUpdateSettings={handleUpdateSettings}
        onClose={(dismissed) => {
          setWizardOpen(false);
          if (dismissed) {
            try {
              window.localStorage.setItem(WIZARD_DISMISSED_KEY, '1');
            } catch {
              // Ignore
            }
          }
        }}
        onComplete={() => {
          setWizardOpen(false);
          try {
            window.localStorage.setItem(WIZARD_DISMISSED_KEY, '1');
          } catch {
            // Ignore
          }
          pushActivity('settings', 'Setup wizard completed', 'Provider configuration saved.');
        }}
      />
    </div>
  );
}
