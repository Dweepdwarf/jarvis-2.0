import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Brain,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mic,
  Play,
  ShieldCheck,
  Sparkles,
  Square,
  X,
  XCircle,
} from 'lucide-react';
import {
  fetchCredentialsOverview,
  saveProviderApiKey,
  testProviderConnection,
  updateAiPreferences,
} from '../services/aiClient';
import { microphoneService } from '../services/microphoneService';
import {
  browserTtsPreviewService,
  elevenLabsPreviewPlayer,
} from '../services/voiceOrchestrator';
import type { EmotionKey, JarvisSettings } from '../types/jarvis';

interface SetupWizardProps {
  open: boolean;
  settings: JarvisSettings;
  currentEmotion: EmotionKey;
  onUpdateSettings: (patch: Partial<JarvisSettings>) => void;
  onClose: (dismissed: boolean) => void;
  onComplete: () => void;
}

const TOTAL_STEPS = 8;

const STEP_LABELS = [
  'Welcome',
  'OpenRouter key',
  'Test connection',
  'Select model',
  'ElevenLabs voice',
  'Preview voice',
  'Microphone',
  'Ready',
];

export const SetupWizard: React.FC<SetupWizardProps> = ({
  open,
  settings,
  currentEmotion,
  onUpdateSettings,
  onClose,
  onComplete,
}) => {
  const [step, setStep] = useState(0);
  const [orKey, setOrKey] = useState('');
  const [showOrKey, setShowOrKey] = useState(false);
  const [orConfigured, setOrConfigured] = useState(false);
  const [orMasked, setOrMasked] = useState<string | null>(null);
  const [orBusy, setOrBusy] = useState(false);
  const [orMessage, setOrMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const [selectedModel, setSelectedModel] = useState('openrouter/free');
  const [savingModel, setSavingModel] = useState(false);

  const [elKey, setElKey] = useState('');
  const [showElKey, setShowElKey] = useState(false);
  const [elVoiceId, setElVoiceId] = useState(settings.elevenLabsVoiceId || '');
  const [elConfigured, setElConfigured] = useState(false);
  const [elBusy, setElBusy] = useState(false);
  const [elMessage, setElMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const [previewing, setPreviewing] = useState(false);

  const [micTesting, setMicTesting] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micStatus, setMicStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setOrKey('');
    setElKey('');
    setOrMessage(null);
    setElMessage(null);
    setMicStatus(null);
    void fetchCredentialsOverview()
      .then((data) => {
        setOrConfigured(data.providers.openrouter.configured);
        setOrMasked(data.providers.openrouter.maskedKey);
        setElConfigured(data.providers.elevenlabs.configured);
        setSelectedModel(data.preferences.primaryModel || 'openrouter/free');
        setElVoiceId(data.preferences.elevenLabsVoiceId || '');
      })
      .catch(() => null);
  }, [open]);

  useEffect(() => {
    return () => {
      if (micTesting) microphoneService.stop();
      elevenLabsPreviewPlayer.cancel();
      browserTtsPreviewService.cancel();
    };
  }, [micTesting]);

  if (!open) return null;

  const handleSaveOpenRouter = async () => {
    if (!orKey.trim()) return;
    setOrBusy(true);
    setOrMessage(null);
    try {
      const res = await saveProviderApiKey('openrouter', orKey.trim());
      setOrKey('');
      setOrConfigured(true);
      setOrMasked(res.status.maskedKey);
      setOrMessage({ ok: true, text: `Verified and saved (${res.status.maskedKey ?? 'masked'}).` });
    } catch (err) {
      setOrMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to save OpenRouter key.',
      });
    } finally {
      setOrBusy(false);
    }
  };

  const handleTestOpenRouter = async () => {
    setOrBusy(true);
    setOrMessage(null);
    try {
      await testProviderConnection('openrouter');
      setOrConfigured(true);
      setOrMessage({ ok: true, text: 'OpenRouter connection is live and ready.' });
    } catch (err) {
      setOrMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'OpenRouter connection test failed.',
      });
    } finally {
      setOrBusy(false);
    }
  };

  const handleSaveModel = async (modelId: string) => {
    const clean = modelId.trim() || 'openrouter/free';
    setSelectedModel(clean);
    setSavingModel(true);
    try {
      await updateAiPreferences({ primaryModel: clean });
    } finally {
      setSavingModel(false);
    }
  };

  const handleSaveElevenLabs = async () => {
    if (!elKey.trim()) return;
    setElBusy(true);
    setElMessage(null);
    try {
      const res = await saveProviderApiKey('elevenlabs', elKey.trim(), {
        voiceId: elVoiceId.trim() || undefined,
      });
      setElKey('');
      setElConfigured(true);
      if (elVoiceId.trim()) onUpdateSettings({ elevenLabsVoiceId: elVoiceId.trim() });
      setElMessage({
        ok: true,
        text: `ElevenLabs verified and saved (${res.status.maskedKey ?? 'masked'}).`,
      });
    } catch (err) {
      setElMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to save ElevenLabs key.',
      });
    } finally {
      setElBusy(false);
    }
  };

  const handlePreviewVoice = async () => {
    if (previewing) {
      elevenLabsPreviewPlayer.cancel();
      browserTtsPreviewService.cancel();
      setPreviewing(false);
      return;
    }
    setPreviewing(true);
    const text = 'Good evening. I am JARVIS. Your voice setup is working cleanly.';
    if (elConfigured) {
      const ok = await elevenLabsPreviewPlayer.speak(text, {
        voiceId: elVoiceId.trim() || undefined,
        emotion: currentEmotion,
        speed: Math.max(0.7, Math.min(1.2, settings.speechPace)),
        volume: settings.voiceVolume,
      });
      if (ok) {
        setPreviewing(false);
        return;
      }
    }
    await browserTtsPreviewService.speak(text, {
      rate: settings.speechPace,
      pitch: 0.96,
      volume: settings.voiceVolume,
      lang: settings.preferredLanguage === 'auto' ? 'en-GB' : settings.preferredLanguage,
    });
    setPreviewing(false);
  };

  const handleToggleMicTest = async () => {
    if (micTesting) {
      microphoneService.stop();
      setMicTesting(false);
      setMicLevel(0);
      setMicStatus('Microphone test stopped.');
      return;
    }
    const res = await microphoneService.start({
      sensitivity: settings.listeningSensitivity,
      capturePcm16k: false,
      callbacks: {
        onLevel: (lvl) => setMicLevel(lvl),
        onError: (msg) => {
          setMicStatus(msg);
          setMicTesting(false);
        },
      },
    });
    if (!res.ok) {
      setMicStatus(res.error ?? 'Microphone access was denied or unavailable.');
      return;
    }
    setMicTesting(true);
    setMicStatus('Microphone access granted. Live input level active locally.');
  };

  const finishWizard = () => {
    if (micTesting) microphoneService.stop();
    setMicTesting(false);
    onComplete();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="JARVIS Setup Wizard"
    >
      <div className="flex w-full max-w-xl flex-col rounded-2xl border border-white/[0.1] bg-[#0B0B0F] shadow-2xl overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-white/[0.06] px-6 py-4">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#A78BFA]">
              Step {step + 1} of {TOTAL_STEPS} · {STEP_LABELS[step]}
            </div>
            <div className="mt-2 flex gap-1">
              {STEP_LABELS.map((label, idx) => (
                <div
                  key={label}
                  className={`h-1 w-8 rounded-full transition-colors ${
                    idx <= step ? 'bg-[#7C3AED]' : 'bg-white/[0.1]'
                  }`}
                />
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (micTesting) microphoneService.stop();
              onClose(true);
            }}
            aria-label="Skip setup wizard"
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] text-[#8B8B96] hover:bg-white/[0.05] hover:text-[#F2F2F5]"
          >
            Skip
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-[260px] p-6 space-y-5">
          {step === 0 && (
            <div className="space-y-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#7C3AED]/30 bg-[#7C3AED]/15 text-[#C4B5FD]">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="text-[20px] font-medium tracking-[-0.02em] text-[#F2F2F5]">
                Welcome to JARVIS
              </h2>
              <p className="text-[13px] leading-relaxed text-[#A1A1AA]">
                This optional setup connects your personal OpenRouter API key so JARVIS can think, reason, and respond—plus optional ElevenLabs voice synthesis and microphone verification. You can skip any step and adjust everything later in Settings → API &amp; Integrations.
              </p>
              <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-[11px] text-[#8B8B96]">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#A78BFA]" />
                <span>Keys are encrypted server-side with AES-256-GCM and never stored in browser localStorage.</span>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <Brain className="h-5 w-5 text-[#A78BFA]" />
                <h2 className="text-[17px] font-medium text-[#F2F2F5]">Connect OpenRouter</h2>
              </div>
              <p className="text-[13px] text-[#8B8B96]">
                {orConfigured
                  ? `OpenRouter is already configured (${orMasked ?? 'active'}). You can replace it below or continue to the next step.`
                  : 'Enter your personal OpenRouter API key from openrouter.ai/keys. It unlocks free and paid models through one unified gateway.'}
              </p>
              <div className="relative">
                <input
                  type={showOrKey ? 'text' : 'password'}
                  autoComplete="off"
                  value={orKey}
                  onChange={(e) => setOrKey(e.target.value)}
                  placeholder="sk-or-v1-..."
                  className="w-full rounded-xl border border-white/[0.1] bg-[#14141B] py-2.5 pl-3.5 pr-10 font-mono text-[13px] text-[#F2F2F5] placeholder-[#5C5C66] outline-none focus:border-[#7C3AED]/60"
                />
                <button
                  type="button"
                  onClick={() => setShowOrKey((v) => !v)}
                  className="absolute inset-y-0 right-2 flex items-center px-1.5 text-[#6E6E7A] hover:text-[#F2F2F5]"
                >
                  {showOrKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <button
                type="button"
                disabled={orBusy || !orKey.trim()}
                onClick={() => void handleSaveOpenRouter()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#F2F2F5] px-4 py-2 text-[12px] font-medium text-[#050507] hover:bg-white disabled:opacity-40"
              >
                {orBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save &amp; verify key
              </button>
              {orMessage && (
                <div className={`flex items-center gap-2 text-[12px] ${orMessage.ok ? 'text-emerald-300' : 'text-red-300'}`}>
                  {orMessage.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                  <span>{orMessage.text}</span>
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-[17px] font-medium text-[#F2F2F5]">Test OpenRouter connection</h2>
              <p className="text-[13px] text-[#8B8B96]">
                Run a quick live check against OpenRouter to confirm your key is accepted.
              </p>
              <button
                type="button"
                disabled={!orConfigured || orBusy}
                onClick={() => void handleTestOpenRouter()}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#14141B] px-4 py-2 text-[12px] font-medium text-[#F2F2F5] hover:border-white/[0.25] disabled:opacity-40"
              >
                {orBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Run connection test
              </button>
              {!orConfigured && (
                <p className="text-[12px] text-amber-300">
                  No OpenRouter key saved yet. Go back to add one, or skip to explore the UI first.
                </p>
              )}
              {orMessage && (
                <div className={`flex items-center gap-2 text-[12px] ${orMessage.ok ? 'text-emerald-300' : 'text-red-300'}`}>
                  {orMessage.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                  <span>{orMessage.text}</span>
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-[17px] font-medium text-[#F2F2F5]">Select your primary AI model</h2>
              <p className="text-[13px] text-[#8B8B96]">
                Start free with OpenRouter&apos;s automatic free router, or enter any model ID you prefer.
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[
                  { id: 'openrouter/free', label: 'openrouter/free', desc: 'Recommended · Zero cost free router' },
                  { id: 'openai/gpt-4o-mini', label: 'openai/gpt-4o-mini', desc: 'Fast & low cost (requires credits)' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={savingModel}
                    onClick={() => void handleSaveModel(opt.id)}
                    className={`rounded-xl border p-3.5 text-left transition-colors ${
                      selectedModel === opt.id
                        ? 'border-[#7C3AED]/60 bg-[#7C3AED]/15 text-[#F2F2F5]'
                        : 'border-white/[0.08] text-[#A1A1AA] hover:border-white/[0.2]'
                    }`}
                  >
                    <div className="font-mono text-[12px] font-medium">{opt.label}</div>
                    <div className="mt-1 text-[11px] text-[#8B8B96]">{opt.desc}</div>
                  </button>
                ))}
              </div>
              <label className="block">
                <span className="text-[11px] text-[#8B8B96]">Or type a custom model ID</span>
                <div className="mt-1 flex gap-2">
                  <input
                    type="text"
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="flex-1 rounded-lg border border-white/[0.1] bg-[#14141B] px-3 py-2 font-mono text-[12px] text-[#F2F2F5] outline-none focus:border-[#7C3AED]/60"
                  />
                  <button
                    type="button"
                    disabled={savingModel}
                    onClick={() => void handleSaveModel(selectedModel)}
                    className="rounded-lg border border-white/[0.12] px-3 py-2 text-[12px] text-[#F2F2F5] hover:border-white/[0.25]"
                  >
                    Save
                  </button>
                </div>
              </label>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <AudioLines className="h-5 w-5 text-[#A78BFA]" />
                <h2 className="text-[17px] font-medium text-[#F2F2F5]">
                  Optional: ElevenLabs voice
                </h2>
              </div>
              <p className="text-[13px] text-[#8B8B96]">
                {elConfigured
                  ? 'ElevenLabs is already connected. You can continue or update your key below.'
                  : 'Skip this step to use free local browser speech, or add your ElevenLabs API key for a deep, natural British-influenced male voice.'}
              </p>
              <div className="relative">
                <input
                  type={showElKey ? 'text' : 'password'}
                  autoComplete="off"
                  value={elKey}
                  onChange={(e) => setElKey(e.target.value)}
                  placeholder="ElevenLabs API key (optional)"
                  className="w-full rounded-xl border border-white/[0.1] bg-[#14141B] py-2.5 pl-3.5 pr-10 font-mono text-[13px] text-[#F2F2F5] placeholder-[#5C5C66] outline-none focus:border-[#7C3AED]/60"
                />
                <button
                  type="button"
                  onClick={() => setShowElKey((v) => !v)}
                  className="absolute inset-y-0 right-2 flex items-center px-1.5 text-[#6E6E7A] hover:text-[#F2F2F5]"
                >
                  {showElKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <input
                type="text"
                value={elVoiceId}
                onChange={(e) => setElVoiceId(e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 48))}
                placeholder="Voice ID (optional — default Daniel)"
                className="w-full rounded-xl border border-white/[0.1] bg-[#14141B] px-3.5 py-2 font-mono text-[12px] text-[#F2F2F5] placeholder-[#5C5C66] outline-none focus:border-[#7C3AED]/60"
              />
              <button
                type="button"
                disabled={elBusy || !elKey.trim()}
                onClick={() => void handleSaveElevenLabs()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#F2F2F5] px-4 py-2 text-[12px] font-medium text-[#050507] hover:bg-white disabled:opacity-40"
              >
                {elBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save ElevenLabs key
              </button>
              {elMessage && (
                <div className={`flex items-center gap-2 text-[12px] ${elMessage.ok ? 'text-emerald-300' : 'text-red-300'}`}>
                  {elMessage.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                  <span>{elMessage.text}</span>
                </div>
              )}
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <h2 className="text-[17px] font-medium text-[#F2F2F5]">Preview JARVIS&apos;s voice</h2>
              <p className="text-[13px] text-[#8B8B96]">
                {elConfigured
                  ? 'Plays a sample using your configured ElevenLabs voice (falls back to browser speech if unavailable).'
                  : 'ElevenLabs is skipped, so this preview uses your local browser speech synthesis.'}
              </p>
              <button
                type="button"
                onClick={() => void handlePreviewVoice()}
                className="inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-[#14141B] px-4 py-2.5 text-[13px] font-medium text-[#F2F2F5] hover:border-white/[0.25]"
              >
                {previewing ? (
                  <>
                    <Square className="h-4 w-4 fill-current" />
                    Stop preview
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    Play voice sample
                  </>
                )}
              </button>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <Mic className="h-5 w-5 text-[#A78BFA]" />
                <h2 className="text-[17px] font-medium text-[#F2F2F5]">Microphone permission test</h2>
              </div>
              <p className="text-[13px] text-[#8B8B96]">
                Test your microphone locally. No audio is recorded or uploaded during this check.
              </p>
              <button
                type="button"
                onClick={() => void handleToggleMicTest()}
                className="inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-[#14141B] px-4 py-2.5 text-[13px] font-medium text-[#F2F2F5] hover:border-white/[0.25]"
              >
                <Mic className="h-4 w-4" />
                {micTesting ? 'Stop mic test' : 'Test microphone'}
              </button>
              {micTesting && (
                <div className="space-y-1">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-[#A78BFA] transition-all duration-75"
                      style={{ width: `${Math.min(100, Math.round(micLevel * 100))}%` }}
                    />
                  </div>
                </div>
              )}
              {micStatus && <p className="text-[12px] text-[#A1A1AA]">{micStatus}</p>}
            </div>
          )}

          {step === 7 && (
            <div className="space-y-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h2 className="text-[20px] font-medium tracking-[-0.02em] text-[#F2F2F5]">
                JARVIS is ready
              </h2>
              <ul className="space-y-2 text-[13px] text-[#A1A1AA]">
                <li>
                  OpenRouter: <span className="text-[#F2F2F5]">{orConfigured ? `Connected (${selectedModel})` : 'Not configured yet'}</span>
                </li>
                <li>
                  Voice output: <span className="text-[#F2F2F5]">{elConfigured ? 'ElevenLabs + local fallback' : 'Local browser speech'}</span>
                </li>
                <li>
                  Manage keys, model catalog, and usage anytime in <span className="text-[#F2F2F5]">Settings → API &amp; Integrations</span>.
                </li>
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/[0.06] px-6 py-4">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12px] text-[#A1A1AA] hover:text-[#F2F2F5] disabled:opacity-30"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>

          {step < TOTAL_STEPS - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F2F2F5] px-4 py-2 text-[12px] font-medium text-[#050507] hover:bg-white"
            >
              Next
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={finishWizard}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F2F2F5] px-4 py-2 text-[12px] font-medium text-[#050507] hover:bg-white"
            >
              Finish &amp; start
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
