import React, { useState } from 'react';
import { getEmotionProfile } from '../controllers/EmotionController';
import { getSphereStateProfile } from '../controllers/SphereStateController';
import type { EmotionKey, JarvisSettings, SphereState, VoiceTransportMode } from '../types/jarvis';
import { AtomicSphere } from './sphere/AtomicSphere';
import { VoiceInterface } from './VoiceInterface';

interface DashboardProps {
  emotion: EmotionKey;
  sphereState: SphereState;
  audioLevel: number;
  settings: JarvisSettings;
  lastAssistantReply: string | null;
  isGenerating: boolean;
  chatError: string | null;
  voiceActive: boolean;
  micActive: boolean;
  transportMode: VoiceTransportMode;
  voiceCaption: string;
  onSendMessage: (text: string) => void;
  onToggleVoice: () => void;
  onInterruptSpeech: () => void;
  onEnterFloatingMode: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  emotion,
  sphereState,
  audioLevel,
  settings,
  lastAssistantReply,
  isGenerating,
  chatError,
  voiceActive,
  micActive,
  transportMode,
  voiceCaption,
  onSendMessage,
  onToggleVoice,
  onInterruptSpeech,
  onEnterFloatingMode,
}) => {
  const [disintegration, setDisintegration] = useState(0);

  const emotionProfile = getEmotionProfile(emotion);
  const stateProfile = getSphereStateProfile(sphereState);
  const isDisintegrated = disintegration > 0.5;

  const handleResetView = () => {
    setDisintegration(0);
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#050507]">
      {/* Full-bleed interactive 3D sphere stage so zoomed & disintegrated atoms flow freely */}
      <div className="absolute inset-0 z-0">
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
          mouseSensitivity={settings.mouseSensitivity}
          cursorFollow={settings.cursorFollowEnabled}
          audioLevel={audioLevel}
          disintegration={disintegration}
          interactive
          onDisintegrationChange={setDisintegration}
          onResetView={handleResetView}
          variant="hero"
        />
      </div>

      {/* Top quiet metadata bar — minimal, no emotion selector or dropdown */}
      <div className="pointer-events-none relative z-10 flex items-center justify-between px-6 pt-5 pb-2">
        <div className="flex items-center gap-2 text-[12px] tracking-[0.01em] text-[#8B8B96]">
          <span>{stateProfile.label}</span>
          <span aria-hidden="true" className="text-[#40404A]">
            ·
          </span>
          <span>{emotionProfile.label}</span>
          <span aria-hidden="true" className="text-[#40404A]">
            ·
          </span>
          <span className="text-[#5C5C66]">
            {isDisintegrated
              ? 'Disintegrated'
              : micActive
                ? 'Mic active'
                : isGenerating
                  ? 'Generating'
                  : 'OpenRouter chat'}
          </span>
        </div>
      </div>

      {/* Unobstructed central space letting pointer drags reach the 3D sphere */}
      <div className="pointer-events-none relative z-10 flex flex-1 flex-col items-center justify-end pb-4 min-h-0 px-4">
        <div className="text-center max-w-xl px-4">
          <h1
            className="text-[clamp(1.75rem,3vw,2.25rem)] font-medium tracking-[-0.02em] text-[#F2F2F5] leading-[1.15] drop-shadow-[0_2px_16px_rgba(5,5,7,0.85)]"
            style={{ textWrap: 'balance' }}
          >
            Good evening.
          </h1>
          <p className="mt-1.5 text-[14px] font-normal tracking-[0.01em] text-[#C4C4CE] drop-shadow-[0_1px_12px_rgba(5,5,7,0.9)]">
            I&apos;m here. What shall we do?
          </p>

          {chatError ? (
            <p
              role="alert"
              className="pointer-events-auto mt-3 max-w-[54ch] mx-auto rounded-xl border border-red-500/30 bg-[#1A090B]/88 backdrop-blur-md px-4 py-2.5 text-[13px] leading-relaxed text-red-200 shadow-lg animate-fade-in"
            >
              {chatError}
            </p>
          ) : (
            lastAssistantReply && (
              <p className="pointer-events-auto mt-3 max-w-[54ch] mx-auto max-h-[140px] overflow-y-auto rounded-xl border border-white/[0.09] bg-[#050507]/82 backdrop-blur-md px-4 py-2.5 text-[13px] leading-relaxed text-[#F2F2F5] shadow-lg whitespace-pre-wrap animate-fade-in">
                {lastAssistantReply}
              </p>
            )
          )}
        </div>

        <p className="mt-4 text-[11px] tracking-[0.01em] text-[#8B8B96] drop-shadow-[0_1px_10px_rgba(5,5,7,0.95)]">
          Drag to orbit · Shift-drag to move · Scroll to disintegrate · Double-click to reset
        </p>
      </div>

      {/* Bottom Input Dock */}
      <div className="relative z-20 pb-5 pt-1">
        <VoiceInterface
          sphereState={sphereState}
          audioLevel={audioLevel}
          isGenerating={isGenerating}
          voiceActive={voiceActive}
          micActive={micActive}
          transportMode={transportMode}
          voiceCaption={chatError ? '' : voiceCaption}
          onSendMessage={onSendMessage}
          onToggleVoice={onToggleVoice}
          onInterruptSpeech={onInterruptSpeech}
          onEnterFloatingMode={onEnterFloatingMode}
        />
      </div>
    </div>
  );
};
