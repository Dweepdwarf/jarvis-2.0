import React, { useRef, useState } from 'react';
import { Minimize2, RotateCcw } from 'lucide-react';
import {
  EMOTION_LIST,
  EMOTION_PROFILES,
  EXPRESSIVE_EMOTIONS,
  getEmotionProfile,
  PRIMARY_EMOTIONS,
} from '../controllers/EmotionController';
import { DESKTOP_ARCHITECTURE_BLUEPRINT } from '../data/seedData';
import {
  ACCENT_COLORS,
  SPHERE_PALETTE_PRESETS,
  normalizeCustomPalette,
} from '../services/spherePalette';
import type {
  EmotionKey,
  GestureBinding,
  JarvisSettings,
  ParticleQuality,
  SphereState,
} from '../types/jarvis';
import { ApiIntegrationsSettings } from './ApiIntegrationsSettings';
import { HandGestureSettings } from './HandGestureSettings';
import { clearSavedFloatingPosition } from './MouseController';
import { AtomicSphere } from './sphere/AtomicSphere';
import { VoiceSettingsSection } from './VoiceSettingsSection';

interface SettingsPanelProps {
  settings: JarvisSettings;
  emotion: EmotionKey;
  sphereState: SphereState;
  gestures: GestureBinding[];
  micActive: boolean;
  onUpdateSettings: (patch: Partial<JarvisSettings>) => void;
  onToggleGesture: (id: string) => void;
  onDisableMic: () => void;
  onEnterFloatingMode: () => void;
  onResetAll: () => void;
  onOpenSetupWizard: () => void;
  onCredentialsChanged?: () => void;
}

type SettingsTab =
  | 'appearance'
  | 'emotions'
  | 'floating'
  | 'gestures'
  | 'voice'
  | 'integrations'
  | 'privacy';

const TABS: Array<{ key: SettingsTab; label: string }> = [
  { key: 'appearance', label: 'Appearance & Sphere' },
  { key: 'emotions', label: 'Sphere & Emotions' },
  { key: 'floating', label: 'Mouse & Floating' },
  { key: 'gestures', label: 'Camera & Gestures' },
  { key: 'voice', label: 'Voice & Conversation' },
  { key: 'integrations', label: 'API & Integrations' },
  { key: 'privacy', label: 'Startup & Privacy' },
];

const QUALITY_OPTIONS: Array<{ key: ParticleQuality; label: string; note: string }> = [
  { key: 'low', label: 'Eco', note: '1,280 particles · Lightest GPU draw' },
  { key: 'balanced', label: 'Balanced', note: '2,320 particles · Smooth battery use' },
  { key: 'high', label: 'High', note: '3,720 particles · Tuned for RTX 3050' },
  { key: 'ultra', label: 'Ultra', note: '5,360 particles · Maximum atomic detail' },
];

const ToggleRow: React.FC<{
  title: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}> = ({ title, description, checked, onToggle }) => (
  <div className="flex items-center justify-between gap-6 py-4">
    <div className="min-w-0">
      <div className="text-[13px] font-medium text-[#F2F2F5]">{title}</div>
      <p className="mt-0.5 text-[12px] text-[#8B8B96]">{description}</p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
        checked ? 'bg-[#7C3AED]' : 'bg-white/[0.12]'
      }`}
    >
      <span
        className={`absolute top-1 left-1 h-4 w-4 rounded-full bg-[#F2F2F5] transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  emotion,
  sphereState,
  gestures,
  micActive,
  onUpdateSettings,
  onToggleGesture,
  onDisableMic,
  onEnterFloatingMode,
  onResetAll,
  onOpenSetupWizard,
  onCredentialsChanged,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const [previewEmotion, setPreviewEmotion] = useState<EmotionKey>(emotion);
  const [resetNote, setResetNote] = useState<string | null>(null);
  const previewCardRef = useRef<HTMLDivElement | null>(null);
  const currentEmo = getEmotionProfile(emotion);
  const previewEmo = getEmotionProfile(previewEmotion);

  const handleSelectPreview = (next: EmotionKey, scrollToCard = false) => {
    setPreviewEmotion(next);
    if (scrollToCard) {
      previewCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleResetPosition = () => {
    clearSavedFloatingPosition();
    setResetNote('Floating sphere position reset to default corner.');
    window.setTimeout(() => setResetNote(null), 2800);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#050507] px-6 py-8 md:px-10">
      <div className="mx-auto max-w-[1040px]">
        <header className="border-b border-white/[0.06] pb-6">
          <h1 className="text-[24px] font-medium tracking-[-0.02em] text-[#F2F2F5]">
            Settings
          </h1>
          <p className="mt-1.5 text-[14px] text-[#8B8B96]">
            Preferences persist locally in browser state. Microphone access is requested only when you explicitly start voice mode or run a test.
          </p>
        </header>

        {/* Horizontal Tab Bar */}
        <div className="mt-6 flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.05] bg-[#0B0B0F] p-1 w-fit">
          {TABS.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#191922] text-[#F2F2F5]'
                    : 'text-[#8B8B96] hover:text-[#F2F2F5]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="mt-8 pb-12">
          {activeTab === 'appearance' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px]">
              <div className="space-y-6">
                <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B0F] p-6 space-y-6">
                  <h2 className="text-[14px] font-medium text-[#F2F2F5]">
                    Sphere appearance &amp; motion
                  </h2>

                  <label className="block">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="text-[#A1A1AA]">Sphere size</span>
                      <span className="font-mono text-[#F2F2F5] tabular-nums">
                        {Math.round(settings.sphereSize * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.72}
                      max={1.28}
                      step={0.02}
                      value={settings.sphereSize}
                      onChange={(e) =>
                        onUpdateSettings({ sphereSize: parseFloat(e.target.value) })
                      }
                      className="mt-3 w-full"
                    />
                  </label>

                  <label className="block">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="text-[#A1A1AA]">Animation speed</span>
                      <span className="font-mono text-[#F2F2F5] tabular-nums">
                        {settings.animationSpeed.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.35}
                      max={1.85}
                      step={0.05}
                      value={settings.animationSpeed}
                      onChange={(e) =>
                        onUpdateSettings({ animationSpeed: parseFloat(e.target.value) })
                      }
                      className="mt-3 w-full"
                    />
                  </label>

                  <label className="block">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="text-[#A1A1AA]">Luminous brightness</span>
                      <span className="font-mono text-[#F2F2F5] tabular-nums">
                        {Math.round(settings.sphereBrightness * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.55}
                      max={1.35}
                      step={0.05}
                      value={settings.sphereBrightness}
                      onChange={(e) =>
                        onUpdateSettings({ sphereBrightness: parseFloat(e.target.value) })
                      }
                      className="mt-3 w-full"
                    />
                  </label>

                  <label className="block">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="text-[#A1A1AA]">Opacity</span>
                      <span className="font-mono text-[#F2F2F5] tabular-nums">
                        {Math.round((settings.sphereOpacity ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.45}
                      max={1.0}
                      step={0.05}
                      value={settings.sphereOpacity ?? 1}
                      onChange={(e) =>
                        onUpdateSettings({ sphereOpacity: parseFloat(e.target.value) })
                      }
                      className="mt-3 w-full"
                    />
                  </label>

                  <label className="block">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="text-[#A1A1AA]">Energy pulse</span>
                      <span className="font-mono text-[#F2F2F5] tabular-nums">
                        {(settings.sphereEnergyPulse ?? 1).toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.3}
                      max={1.8}
                      step={0.05}
                      value={settings.sphereEnergyPulse ?? 1}
                      onChange={(e) =>
                        onUpdateSettings({ sphereEnergyPulse: parseFloat(e.target.value) })
                      }
                      className="mt-3 w-full"
                    />
                  </label>
                </div>

                <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B0F] p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-[14px] font-medium text-[#F2F2F5]">
                        Sphere colour studio
                      </h2>
                      <p className="mt-0.5 text-[12px] text-[#8B8B96]">
                        Choose automatic emotion colours or lock a custom palette.
                      </p>
                    </div>
                    <div className="flex rounded-lg border border-white/[0.08] bg-[#050507] p-0.5 text-[12px]">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ sphereColorMode: 'emotion' })}
                        className={`rounded-md px-3 py-1 transition-colors ${
                          settings.sphereColorMode === 'emotion'
                            ? 'bg-[#191922] text-[#F2F2F5]'
                            : 'text-[#8B8B96] hover:text-[#F2F2F5]'
                        }`}
                      >
                        Emotion
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ sphereColorMode: 'custom' })}
                        className={`rounded-md px-3 py-1 transition-colors ${
                          settings.sphereColorMode === 'custom'
                            ? 'bg-[#191922] text-[#F2F2F5]'
                            : 'text-[#8B8B96] hover:text-[#F2F2F5]'
                        }`}
                      >
                        Custom
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {SPHERE_PALETTE_PRESETS.map((preset) => {
                      const active =
                        settings.sphereColorMode === 'custom' &&
                        settings.sphereCustomPalette?.primary?.toLowerCase() ===
                          preset.palette.primary.toLowerCase();
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              sphereColorMode: 'custom',
                              sphereCustomPalette: { ...preset.palette },
                            })
                          }
                          className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                            active
                              ? 'border-white/[0.24] bg-[#14141B] text-[#F2F2F5]'
                              : 'border-white/[0.06] bg-transparent text-[#A1A1AA] hover:border-white/[0.14]'
                          }`}
                        >
                          <span
                            className="h-5 w-5 shrink-0 rounded-full border border-white/[0.16]"
                            style={{
                              background: `radial-gradient(circle at 30% 30%, ${preset.palette.highlight}, ${preset.palette.primary} 60%, ${preset.palette.secondary})`,
                            }}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-[12px] font-medium">{preset.name}</div>
                            <div className="truncate text-[10px] text-[#5C5C66]">
                              {preset.description}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-3 gap-3 border-t border-white/[0.06] pt-4">
                    {(
                      [
                        { key: 'primary', label: 'Primary' },
                        { key: 'core', label: 'Core' },
                        { key: 'orbit', label: 'Orbit' },
                      ] as const
                    ).map((slot) => (
                      <label key={slot.key} className="flex items-center gap-2 text-[12px] text-[#A1A1AA]">
                        <input
                          type="color"
                          value={normalizeCustomPalette(settings.sphereCustomPalette)[slot.key]}
                          onChange={(e) => {
                            const base = normalizeCustomPalette(settings.sphereCustomPalette);
                            onUpdateSettings({
                              sphereColorMode: 'custom',
                              sphereCustomPalette: {
                                ...base,
                                [slot.key]: e.target.value,
                              },
                            });
                          }}
                          className="h-7 w-7 cursor-pointer rounded border border-white/[0.1] bg-transparent"
                        />
                        <span>{slot.label}</span>
                      </label>
                    ))}
                  </div>

                  <div className="border-t border-white/[0.06] pt-4">
                    <div className="mb-2 text-[12px] text-[#A1A1AA]">Interface accent</div>
                    <div className="flex flex-wrap gap-2">
                      {ACCENT_COLORS.map((acc) => {
                        const selected =
                          (settings.accentColor ?? '#7C3AED').toLowerCase() ===
                          acc.hex.toLowerCase();
                        return (
                          <button
                            key={acc.key}
                            type="button"
                            onClick={() => onUpdateSettings({ accentColor: acc.hex })}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] transition-colors ${
                              selected
                                ? 'border-white/[0.28] bg-white/[0.08] text-[#F2F2F5]'
                                : 'border-white/[0.06] text-[#8B8B96] hover:border-white/[0.14]'
                            }`}
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: acc.hex }}
                            />
                            {acc.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B0F] p-6">
                  <h2 className="text-[14px] font-medium text-[#F2F2F5]">
                    Performance profile
                  </h2>
                  <p className="mt-1 text-[12px] text-[#8B8B96]">
                    Balanced for Windows 11 · Ryzen 5 7535HS · 16 GB RAM · RTX 3050 (6 GB).
                  </p>
                  <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {QUALITY_OPTIONS.map((opt) => {
                      const active = settings.particleQuality === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => onUpdateSettings({ particleQuality: opt.key })}
                          className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                            active
                              ? 'border-[#7C3AED]/60 bg-[#14141B] text-[#F2F2F5]'
                              : 'border-white/[0.06] bg-transparent text-[#A1A1AA] hover:border-white/[0.14]'
                          }`}
                        >
                          <div className="text-[13px] font-medium">{opt.label}</div>
                          <div className="mt-0.5 text-[11px] text-[#5C5C66]">{opt.note}</div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 border-t border-white/[0.06] pt-2">
                    <ToggleRow
                      title="Reduced motion"
                      description="Softens particle swirl speed and orbital cadence for calmer viewing."
                      checked={settings.reducedMotion}
                      onToggle={() =>
                        onUpdateSettings({ reducedMotion: !settings.reducedMotion })
                      }
                    />
                  </div>
                </div>
              </div>

              {/* Live Sphere Preview */}
              <div className="flex flex-col items-center rounded-2xl border border-white/[0.07] bg-[#0B0B0F] p-5 h-fit">
                <div className="w-full aspect-square max-w-[260px]">
                  <AtomicSphere
                    emotion={emotion}
                    state={sphereState}
                    sizeMultiplier={settings.sphereSize}
                    animationSpeed={settings.animationSpeed}
                    brightness={settings.sphereBrightness}
                    sphereOpacity={settings.sphereOpacity}
                    energyPulse={settings.sphereEnergyPulse}
                    colorMode={settings.sphereColorMode}
                    customPalette={settings.sphereCustomPalette}
                    particleQuality={settings.particleQuality}
                    reducedMotion={settings.reducedMotion}
                    cursorFollow={settings.cursorFollowEnabled}
                    mouseSensitivity={settings.mouseSensitivity}
                    variant="preview"
                  />
                </div>
                <div className="mt-2 text-center">
                  <div className="text-[13px] font-medium text-[#F2F2F5]">
                    Live preview
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#5C5C66]">
                    {currentEmo.label} · {settings.particleQuality} density
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'emotions' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B0F] px-6 py-2 divide-y divide-white/[0.06]">
                <ToggleRow
                  title="Autonomous emotional intelligence"
                  description="Shifts tone and sphere expression naturally from conversational context. You can also command switches directly in chat (for example, 'switch to focus' or 'auto mode')."
                  checked={settings.autoExpressiveTransitions}
                  onToggle={() =>
                    onUpdateSettings({
                      autoExpressiveTransitions: !settings.autoExpressiveTransitions,
                    })
                  }
                />
                <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[#F2F2F5]">
                      Baseline idle emotion
                    </div>
                    <p className="mt-0.5 text-[12px] text-[#8B8B96]">
                      Default resting palette used when starting fresh or resetting expression.
                    </p>
                  </div>
                  <select
                    aria-label="Baseline idle emotion"
                    value={settings.defaultEmotion}
                    onChange={(e) =>
                      onUpdateSettings({ defaultEmotion: e.target.value as EmotionKey })
                    }
                    className="rounded-lg border border-white/[0.1] bg-[#14141B] px-3 py-2 text-[12px] text-[#F2F2F5] outline-none focus:border-[#7C3AED]/60"
                  >
                    {EMOTION_LIST.map((emo) => (
                      <option key={emo.key} value={emo.key}>
                        {emo.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Isolated Live Preview + 9-part Emotional Intelligence Inspector */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-[290px_1fr]">
                <div
                  ref={previewCardRef}
                  className="flex flex-col items-center rounded-2xl border border-white/[0.07] bg-[#0B0B0F] p-5 h-fit lg:sticky lg:top-6"
                >
                  <div className="w-full aspect-square max-w-[248px]">
                    <AtomicSphere
                      emotion={previewEmotion}
                      state={previewEmotion === 'sleepiness' ? 'sleeping' : 'idle'}
                      sizeMultiplier={settings.sphereSize}
                      animationSpeed={settings.animationSpeed}
                      brightness={settings.sphereBrightness}
                      particleQuality={settings.particleQuality}
                      reducedMotion={settings.reducedMotion}
                      cursorFollow={settings.cursorFollowEnabled}
                      mouseSensitivity={settings.mouseSensitivity}
                      variant="preview"
                    />
                  </div>
                  <div className="mt-2 text-center">
                    <div className="flex items-center justify-center gap-2 text-[13px] font-medium text-[#F2F2F5]">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: previewEmo.primary }}
                        aria-hidden="true"
                      />
                      <span>{previewEmo.label}</span>
                    </div>
                    <div className="mt-1 text-[11px] text-[#5C5C66]">
                      Preview only · Live autonomous state: {currentEmo.label}
                    </div>
                    {previewEmotion !== emotion && (
                      <button
                        type="button"
                        onClick={() => setPreviewEmotion(emotion)}
                        className="mt-3 rounded-lg border border-white/[0.1] px-3 py-1.5 text-[11px] text-[#A1A1AA] transition-colors hover:border-white/[0.2] hover:text-[#F2F2F5]"
                      >
                        Reset preview to live state
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B0F] p-6 space-y-5">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-[15px] font-medium text-[#F2F2F5]">
                        {previewEmo.label}
                      </h2>
                      <span className="text-[11px] uppercase tracking-[0.08em] text-[#5C5C66]">
                        {previewEmo.category === 'primary'
                          ? 'Primary Emotion'
                          : previewEmo.category === 'expressive'
                            ? 'Expressive State'
                            : 'Default Baseline'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-[#C4C4CE]">
                      {previewEmo.definition}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-white/[0.06] pt-4">
                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5C5C66]">
                        Recognition conditions
                      </div>
                      <ul className="mt-2 space-y-1 text-[12px] text-[#A1A1AA] list-disc pl-4">
                        {previewEmo.recognitionConditions.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5C5C66]">
                        Behavioural characteristics
                      </div>
                      <ul className="mt-2 space-y-1 text-[12px] text-[#A1A1AA] list-disc pl-4">
                        {previewEmo.behavioralCharacteristics.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5C5C66]">
                        Conversational tone
                      </div>
                      <p className="mt-2 text-[12px] leading-relaxed text-[#A1A1AA]">
                        {previewEmo.conversationalTone}
                      </p>
                    </div>

                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5C5C66]">
                        Empathy &amp; reasoning rules
                      </div>
                      <ul className="mt-2 space-y-1 text-[12px] text-[#A1A1AA] list-disc pl-4">
                        {previewEmo.empathyAndReasoningRules.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5C5C66]">
                        Sphere colour &amp; visual behaviour
                      </div>
                      <p className="mt-2 text-[12px] leading-relaxed text-[#A1A1AA]">
                        {previewEmo.sphereVisualBehavior}
                      </p>
                    </div>

                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5C5C66]">
                        Particle &amp; orbital animation
                      </div>
                      <p className="mt-2 text-[12px] leading-relaxed text-[#A1A1AA]">
                        {previewEmo.animationCharacteristics}
                      </p>
                    </div>
                  </div>

                  <div className="border-t border-white/[0.06] pt-4">
                    <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5C5C66]">
                      Natural transition rules
                    </div>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {previewEmo.transitionRules.map((rule) => {
                        const target = getEmotionProfile(rule.to);
                        return (
                          <button
                            key={rule.to}
                            type="button"
                            onClick={() => setPreviewEmotion(rule.to)}
                            className="flex flex-col rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-left transition-colors hover:border-white/[0.14]"
                          >
                            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#E4E4EA]">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: target.primary }}
                                aria-hidden="true"
                              />
                              → {target.label}
                            </span>
                            <span className="mt-0.5 text-[11px] text-[#8B8B96]">
                              {rule.condition}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="border-t border-white/[0.06] pt-4">
                    <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5C5C66]">
                      Example responses
                    </div>
                    <div className="mt-2 space-y-2">
                      {previewEmo.exampleResponses.map((ex) => (
                        <blockquote
                          key={ex}
                          className="rounded-lg border-l-2 border-white/[0.14] bg-white/[0.02] px-3 py-2 text-[12px] italic text-[#C4C4CE]"
                        >
                          &ldquo;{ex}&rdquo;
                        </blockquote>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Manual Emotion Preview Picker (never alters autonomous state) */}
              <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B0F] p-6 space-y-5">
                <div>
                  <h2 className="text-[14px] font-medium text-[#F2F2F5]">
                    Manual emotion previews (22 states + baseline)
                  </h2>
                  <p className="mt-1 text-[12px] text-[#8B8B96]">
                    Click any state to inspect its definition and preview it on the sphere above. Previews stay isolated and never interfere with JARVIS&apos;s autonomous emotional state.
                  </p>
                </div>

                <div>
                  <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.06em] text-[#5C5C66]">
                    Default &amp; Six Primary Emotions
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {[EMOTION_PROFILES.neutral, ...PRIMARY_EMOTIONS].map((emo) => {
                      const active = emo.key === previewEmotion;
                      return (
                        <button
                          key={emo.key}
                          type="button"
                          onClick={() => handleSelectPreview(emo.key, true)}
                          className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                            active
                              ? 'border-white/[0.24] bg-[#16161D]'
                              : 'border-white/[0.05] hover:border-white/[0.12]'
                          }`}
                        >
                          <span
                            className="mt-1 h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: emo.primary }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium text-[#F2F2F5]">
                              {emo.label}
                            </div>
                            <div className="mt-0.5 text-[11px] leading-snug text-[#5C5C66] line-clamp-2">
                              {emo.description}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.06em] text-[#5C5C66]">
                    Sixteen Additional Expressive States
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {EXPRESSIVE_EMOTIONS.map((emo) => {
                      const active = emo.key === previewEmotion;
                      return (
                        <button
                          key={emo.key}
                          type="button"
                          onClick={() => handleSelectPreview(emo.key, true)}
                          className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                            active
                              ? 'border-white/[0.24] bg-[#16161D]'
                              : 'border-white/[0.05] hover:border-white/[0.12]'
                          }`}
                        >
                          <span
                            className="mt-1 h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: emo.primary }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium text-[#F2F2F5]">
                              {emo.label}
                            </div>
                            <div className="mt-0.5 text-[11px] leading-snug text-[#5C5C66] line-clamp-2">
                              {emo.description}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'floating' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B0F] px-6 py-5 space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-[14px] font-medium text-[#F2F2F5]">
                      Compact floating mode (in-app simulation)
                    </h2>
                    <p className="mt-1 text-[12px] text-[#8B8B96]">
                      Preview the frameless draggable purple sphere. Double-click the sphere to expand back here.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onEnterFloatingMode}
                    className="inline-flex items-center gap-2 self-start rounded-lg bg-[#F2F2F5] px-4 py-2 text-[12px] font-medium text-[#050507] hover:bg-white whitespace-nowrap shrink-0"
                  >
                    <Minimize2 className="h-3.5 w-3.5" />
                    Preview floating sphere
                  </button>
                </div>

                <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                  <ToggleRow
                    title="Follow mouse movement"
                    description="Subtle parallax tilt lets the sphere respond smoothly to cursor position."
                    checked={settings.cursorFollowEnabled}
                    onToggle={() =>
                      onUpdateSettings({ cursorFollowEnabled: !settings.cursorFollowEnabled })
                    }
                  />
                  <ToggleRow
                    title="Lock sphere position"
                    description="Prevents accidental dragging while in compact floating mode."
                    checked={settings.sphereLocked}
                    onToggle={() =>
                      onUpdateSettings({ sphereLocked: !settings.sphereLocked })
                    }
                  />
                  <ToggleRow
                    title="Remember last position"
                    description="Saves floating coordinates locally between sessions."
                    checked={settings.rememberPosition}
                    onToggle={() =>
                      onUpdateSettings({ rememberPosition: !settings.rememberPosition })
                    }
                  />
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 border-t border-white/[0.06] pt-4">
                  <label className="block">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[#A1A1AA]">Mouse sensitivity</span>
                      <span className="font-mono text-[#F2F2F5] tabular-nums">
                        {settings.mouseSensitivity.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={2.0}
                      step={0.05}
                      value={settings.mouseSensitivity}
                      onChange={(e) =>
                        onUpdateSettings({ mouseSensitivity: parseFloat(e.target.value) })
                      }
                      className="mt-3 w-full"
                    />
                  </label>

                  <label className="block">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[#A1A1AA]">Compact sphere diameter</span>
                      <span className="font-mono text-[#F2F2F5] tabular-nums">
                        {settings.floatingCompactSize} px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={116}
                      max={210}
                      step={4}
                      value={settings.floatingCompactSize}
                      onChange={(e) =>
                        onUpdateSettings({
                          floatingCompactSize: parseInt(e.target.value, 10),
                        })
                      }
                      className="mt-3 w-full"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between border-t border-white/[0.06] pt-4">
                  <span className="text-[12px] text-[#5C5C66]">
                    {resetNote ?? 'Restore the compact sphere to its default lower-right anchor.'}
                  </span>
                  <button
                    type="button"
                    onClick={handleResetPosition}
                    className="inline-flex items-center gap-1.5 text-[12px] text-[#A1A1AA] hover:text-[#F2F2F5] whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset position
                  </button>
                </div>
              </div>

              {/* Transparent Windows Companion Blueprint */}
              <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B0F] p-6">
                <h3 className="text-[14px] font-medium text-[#F2F2F5]">
                  Planned Windows 11 desktop wrapper architecture
                </h3>
                <p className="mt-1 text-[12px] text-[#8B8B96]">
                  A browser tab cannot float above Chrome or other Windows apps. Stage 4 wraps this exact UI inside a native transparent host.
                </p>
                <div className="mt-4 divide-y divide-white/[0.06] border-t border-white/[0.06]">
                  {DESKTOP_ARCHITECTURE_BLUEPRINT.map((row) => (
                    <div key={row.layer} className="py-3.5 grid grid-cols-1 gap-1 sm:grid-cols-[220px_1fr] sm:gap-4">
                      <div>
                        <div className="text-[13px] font-medium text-[#F2F2F5]">
                          {row.layer}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#A78BFA]">{row.tech}</div>
                      </div>
                      <p className="text-[12px] leading-relaxed text-[#8B8B96]">
                        {row.responsibility}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'gestures' && (
            <HandGestureSettings
              settings={settings}
              gestures={gestures}
              onUpdateSettings={onUpdateSettings}
              onToggleGesture={onToggleGesture}
            />
          )}

          {activeTab === 'voice' && (
            <VoiceSettingsSection
              settings={settings}
              currentEmotion={emotion}
              micActive={micActive}
              onUpdateSettings={onUpdateSettings}
              onDisableMic={onDisableMic}
              onOpenEmotionSettings={() => setActiveTab('emotions')}
              onOpenIntegrations={() => setActiveTab('integrations')}
            />
          )}

          {activeTab === 'integrations' && (
            <ApiIntegrationsSettings
              settings={settings}
              currentEmotion={emotion}
              onUpdateSettings={onUpdateSettings}
              onOpenSetupWizard={onOpenSetupWizard}
              onCredentialsChanged={onCredentialsChanged}
            />
          )}

          {activeTab === 'privacy' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B0F] px-6 py-2 divide-y divide-white/[0.06]">
                <ToggleRow
                  title="Launch on Windows startup (future desktop option)"
                  description="Stored as a preference placeholder for the planned Tauri/Electron companion."
                  checked={settings.launchOnStartupPlaceholder}
                  onToggle={() =>
                    onUpdateSettings({
                      launchOnStartupPlaceholder: !settings.launchOnStartupPlaceholder,
                    })
                  }
                />
                <ToggleRow
                  title="Start minimised to floating sphere (future desktop option)"
                  description="When installed as a Windows app, launch directly in compact mode."
                  checked={settings.startMinimizedPlaceholder}
                  onToggle={() =>
                    onUpdateSettings({
                      startMinimizedPlaceholder: !settings.startMinimizedPlaceholder,
                    })
                  }
                />
              </div>

              <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B0F] p-6">
                <h2 className="text-[14px] font-medium text-[#F2F2F5]">
                  Privacy &amp; integration boundaries
                </h2>
                <p className="mt-1.5 max-w-[65ch] text-[13px] leading-relaxed text-[#8B8B96]">
                  Text chat and voice reasoning route through the server to OpenRouter using your configured API key (encrypted server-side with AES-256-GCM; never exposed to the browser or localStorage). Optional ElevenLabs voice synthesis runs server-side with automatic local browser TTS fallback. Standby wake-word detection stays local in the browser, microphone access only opens on explicit action with a live indicator, and raw audio is never recorded by default. When signed in with Google, long-term memories are stored privately in PostgreSQL. Camera, hand gestures, Gmail, WhatsApp, background Windows wake word, and desktop automation remain unintegrated previews.
                </p>
                <button
                  type="button"
                  onClick={onResetAll}
                  className="mt-5 rounded-lg border border-white/[0.1] bg-[#14141B] px-4 py-2 text-[12px] font-medium text-[#F2F2F5] transition-colors hover:border-red-500/40 hover:text-red-200"
                >
                  Reset local preferences &amp; sample data
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
