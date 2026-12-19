import React from 'react';
import { Camera, CameraOff, ShieldCheck } from 'lucide-react';
import type { JarvisSettings } from '../types/jarvis';

interface CameraPreviewProps {
  settings: JarvisSettings;
  onUpdate: (patch: Partial<JarvisSettings>) => void;
}

export const CameraPreview: React.FC<CameraPreviewProps> = ({ settings, onUpdate }) => {
  const active = settings.cameraPermissionGranted && settings.cameraPreviewSimulated;

  const handleDisableImmediately = () => {
    onUpdate({
      cameraPermissionGranted: false,
      cameraPreviewSimulated: false,
      handTrackingEnabled: false,
    });
  };

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B0F] p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-[14px] font-medium text-[#F2F2F5]">
            Camera preview (simulated placeholder)
          </h3>
          <p className="mt-1 text-[12px] text-[#8B8B96]">
            No webcam stream is accessed in this build. This panel models the future opt-in local MediaPipe consent flow.
          </p>
        </div>

        {active && (
          <button
            type="button"
            onClick={handleDisableImmediately}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-[12px] font-medium text-red-200 transition-colors hover:bg-red-500/20 whitespace-nowrap shrink-0"
          >
            <CameraOff className="h-3.5 w-3.5" />
            Disable camera
          </button>
        )}
      </div>

      {/* Explicit simulated viewport */}
      <div className="mt-4 relative flex aspect-[16/7] w-full items-center justify-center overflow-hidden rounded-xl border border-white/[0.06] bg-[#050507]">
        {active ? (
          <div className="flex flex-col items-center gap-2 text-center px-6">
            {/* Subtle schematic hand landmark placeholder SVG */}
            <svg
              viewBox="0 0 120 72"
              className="h-16 w-28 text-[#A78BFA]/70"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
              aria-hidden="true"
            >
              <circle cx="60" cy="54" r="2.2" fill="currentColor" />
              <circle cx="44" cy="40" r="2" fill="currentColor" />
              <circle cx="54" cy="24" r="2" fill="currentColor" />
              <circle cx="64" cy="20" r="2" fill="currentColor" />
              <circle cx="74" cy="24" r="2" fill="currentColor" />
              <circle cx="82" cy="34" r="2" fill="currentColor" />
              <path d="M60 54 L44 40 M60 54 L54 24 M60 54 L64 20 M60 54 L74 24 M60 54 L82 34" strokeOpacity="0.45" />
              <path d="M44 40 L54 24 L64 20 L74 24 L82 34" strokeOpacity="0.3" strokeDasharray="2 2" />
            </svg>
            <div className="text-[12px] font-medium text-[#EDE9FE]">
              Simulated camera indicator active
            </div>
            <p className="max-w-sm text-[11px] text-[#8B8B96]">
              Placeholder schematic only — real webcam capture and MediaPipe hand landmark tracking are not enabled yet.
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 text-center px-6">
            <Camera className="h-5 w-5 text-[#5C5C66]" />
            <div className="text-[12px] text-[#8B8B96]">
              Camera inactive · No video captured
            </div>
          </div>
        )}
      </div>

      {/* Consent controls */}
      <div className="mt-4 flex flex-col gap-3 border-t border-white/[0.06] pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 text-[12px] text-[#8B8B96]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#A78BFA]" />
          <span>
            Future processing will run locally on-device with no continuous video uploads.
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!settings.cameraPermissionGranted ? (
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  cameraPermissionGranted: true,
                  cameraPreviewSimulated: true,
                })
              }
              className="rounded-lg bg-[#F2F2F5] px-3.5 py-1.5 text-[12px] font-medium text-[#050507] transition-colors hover:bg-white whitespace-nowrap shrink-0"
            >
              Simulate consent
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                onUpdate({ cameraPreviewSimulated: !settings.cameraPreviewSimulated })
              }
              className="rounded-lg border border-white/[0.1] bg-[#14141B] px-3.5 py-1.5 text-[12px] font-medium text-[#F2F2F5] transition-colors hover:border-white/[0.2] whitespace-nowrap shrink-0"
            >
              {settings.cameraPreviewSimulated ? 'Pause preview' : 'Show preview'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
