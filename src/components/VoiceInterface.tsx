import React, { useState } from 'react';
import { ArrowUp, Loader2, Mic, MicOff, Minimize2, Square } from 'lucide-react';
import type { SphereState, VoiceTransportMode } from '../types/jarvis';

interface VoiceInterfaceProps {
  sphereState: SphereState;
  audioLevel: number;
  isGenerating?: boolean;
  voiceActive: boolean;
  micActive?: boolean;
  transportMode?: VoiceTransportMode;
  voiceCaption: string;
  onSendMessage: (text: string) => void;
  onToggleVoice: () => void;
  onInterruptSpeech?: () => void;
  onEnterFloatingMode: () => void;
}

export const VoiceInterface: React.FC<VoiceInterfaceProps> = ({
  sphereState,
  audioLevel,
  isGenerating = false,
  voiceActive,
  micActive = false,
  transportMode = 'idle',
  voiceCaption,
  onSendMessage,
  onToggleVoice,
  onInterruptSpeech,
  onEnterFloatingMode,
}) => {
  const [draft, setDraft] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || isGenerating) return;
    onSendMessage(clean);
    setDraft('');
  };

  const bars = [0.35, 0.72, 1.0, 0.65, 0.4];
  const isSpeaking = sphereState === 'speaking';
  const isListening = sphereState === 'listening' || sphereState === 'interrupted';

  return (
    <div className="w-full max-w-[680px] mx-auto px-4">
      {voiceCaption || micActive ? (
        <div
          className={`mb-3 flex items-center justify-center gap-2.5 text-[12px] tracking-[0.01em] ${
            sphereState === 'error' ? 'text-[#8B8B96]' : 'text-[#A8A8B3]'
          }`}
        >
          {micActive && (
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-emerald-400"
              title="Microphone active"
              aria-label="Microphone is active"
            />
          )}
          {isGenerating && (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#A78BFA]" aria-hidden="true" />
          )}
          {(isListening || isSpeaking || micActive) && (
            <span className="flex items-end gap-[2px] h-3" aria-hidden="true">
              {bars.map((mult, idx) => {
                const h = Math.max(2, Math.round(2 + audioLevel * mult * 11));
                return (
                  <span
                    key={idx}
                    className={`w-[2px] rounded-full transition-all duration-75 ${
                      micActive && isListening ? 'bg-emerald-300/90' : 'bg-[#A78BFA]/85'
                    }`}
                    style={{ height: `${h}px` }}
                  />
                );
              })}
            </span>
          )}
          <span className="truncate max-w-[85%]">
            {voiceCaption || (micActive ? 'Microphone active' : '')}
          </span>
          {voiceActive && isSpeaking && onInterruptSpeech && (
            <button
              type="button"
              onClick={onInterruptSpeech}
              className="shrink-0 rounded-md border border-white/[0.12] px-2 py-0.5 text-[11px] text-[#E4E4EA] hover:border-white/[0.28]"
            >
              Interrupt
            </button>
          )}
        </div>
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#0B0B0F]/92 px-2.5 py-2 transition-colors duration-200 focus-within:border-[#7C3AED]/45"
      >
        <button
          type="button"
          onClick={onToggleVoice}
          title={voiceActive || micActive ? 'Stop voice & turn microphone off' : 'Start voice conversation'}
          aria-label={voiceActive || micActive ? 'Stop voice and disable microphone' : 'Start voice conversation'}
          aria-pressed={voiceActive || micActive}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-150 ${
            voiceActive || micActive
              ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/35 hover:bg-emerald-500/30'
              : 'text-[#8B8B96] hover:bg-white/[0.05] hover:text-[#F2F2F5]'
          }`}
        >
          {voiceActive || micActive ? (
            <MicOff className="h-4 w-4" />
          ) : (
            <Mic className="h-4 w-4" />
          )}
        </button>

        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={isGenerating}
          placeholder={
            isGenerating
              ? 'JARVIS is thinking…'
              : micActive
                ? 'Listening… or type a message'
                : 'Message JARVIS…'
          }
          aria-label="Message JARVIS"
          className="h-9 min-w-0 flex-1 bg-transparent text-[14px] text-[#F2F2F5] placeholder-[#5C5C66] outline-none disabled:opacity-60"
        />

        <div className="flex shrink-0 items-center gap-1">
          {voiceActive && (
            <button
              type="button"
              onClick={onToggleVoice}
              title="Stop voice session immediately"
              aria-label="Stop voice session"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-red-300 transition-colors duration-150 hover:bg-red-500/15"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          )}

          <button
            type="button"
            onClick={onEnterFloatingMode}
            title="Preview compact floating sphere"
            aria-label="Enter compact floating mode"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-[#8B8B96] transition-colors duration-150 hover:bg-white/[0.05] hover:text-[#F2F2F5]"
          >
            <Minimize2 className="h-4 w-4" />
          </button>

          <button
            type="submit"
            disabled={!draft.trim() || isGenerating}
            aria-label={isGenerating ? 'Generating response' : 'Send message'}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F2F2F5] text-[#050507] transition-all duration-150 hover:bg-white disabled:cursor-not-allowed disabled:bg-white/[0.08] disabled:text-[#5C5C66]"
          >
            {isGenerating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowUp className="h-4 w-4" />
            )}
          </button>
        </div>
      </form>

      <div className="mt-2.5 flex items-center justify-center gap-2 text-[11px] tracking-[0.01em] text-[#5C5C66]">
        <span>
          {transportMode === 'browser-voice'
            ? 'Voice active · Local STT + OpenRouter'
            : 'OpenRouter chat & voice'}
        </span>
        <span aria-hidden="true">·</span>
        <span>Camera, desktop &amp; background wake planned</span>
      </div>
    </div>
  );
};
