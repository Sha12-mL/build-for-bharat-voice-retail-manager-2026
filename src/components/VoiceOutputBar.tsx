import React from 'react';
import { SpeechSpeed, VoiceMatchStatus } from '../utils/speechEngine';

interface VoiceOutputBarProps {
  speakerEnabled: boolean;
  onToggleSpeaker: () => void;
  speechSpeed: SpeechSpeed;
  onChangeSpeechSpeed: (speed: SpeechSpeed) => void;
  isSpeaking?: boolean;
  voiceStatus: VoiceMatchStatus;
  speechError: string | null;
  onReplayLast?: () => void;
  compact?: boolean;
}

export const VoiceOutputBar: React.FC<VoiceOutputBarProps> = ({
  speakerEnabled,
  onToggleSpeaker,
  speechSpeed,
  onChangeSpeechSpeed,
  isSpeaking = false,
  voiceStatus,
  speechError,
  onReplayLast,
  compact = false,
}) => {
  const isFallback =
    voiceStatus.supported &&
    (voiceStatus.matchQuality === 'closest_fallback' ||
      voiceStatus.matchQuality === 'default_browser');

  return (
    <div className="w-full flex flex-col gap-1.5">
      <div
        className={`flex items-center justify-between gap-2 flex-wrap bg-[#f2f4f6] border border-[#e0e3e5] rounded-xl ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onToggleSpeaker}
            aria-pressed={speakerEnabled}
            aria-label={speakerEnabled ? 'Turn speaker off' : 'Turn speaker on'}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
              speakerEnabled
                ? 'bg-[#006b2f] text-white shadow-xs'
                : 'bg-[#e6e8ea] text-[#545f73]'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">
              {speakerEnabled ? (isSpeaking ? 'graphic_eq' : 'volume_up') : 'volume_off'}
            </span>
            <span>{speakerEnabled ? 'Speaker ON' : 'Speaker OFF'}</span>
          </button>

          {onReplayLast && speakerEnabled && (
            <button
              type="button"
              onClick={onReplayLast}
              title="Speak last response again"
              aria-label="Replay spoken response"
              className="w-7 h-7 rounded-lg bg-white border border-[#e0e3e5] hover:bg-[#ffdbcf]/60 text-[#a43700] flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">replay</span>
            </button>
          )}
        </div>

        {/* Slow / Normal Speech Speed Controls */}
        <div
          role="group"
          aria-label="Speech speed"
          className="inline-flex items-center bg-white rounded-lg p-0.5 border border-[#e0e3e5]"
        >
          <button
            type="button"
            onClick={() => onChangeSpeechSpeed('slow')}
            aria-pressed={speechSpeed === 'slow'}
            className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
              speechSpeed === 'slow'
                ? 'bg-[#a43700] text-white'
                : 'text-[#545f73] hover:text-[#191c1e]'
            }`}
          >
            Slow
          </button>
          <button
            type="button"
            onClick={() => onChangeSpeechSpeed('normal')}
            aria-pressed={speechSpeed === 'normal'}
            className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
              speechSpeed === 'normal'
                ? 'bg-[#2d3133] text-white'
                : 'text-[#545f73] hover:text-[#191c1e]'
            }`}
          >
            Normal
          </button>
        </div>
      </div>

      {/* Voice Availability / Fallback Limitation Notice or Error Banner */}
      {speechError ? (
        <div
          role="alert"
          className="px-2.5 py-1.5 rounded-lg bg-[#ffdad6] border border-[#ba1a1a]/30 text-[#93000a] text-[11px] font-semibold flex items-center gap-1.5"
        >
          <span className="material-symbols-outlined text-[15px] shrink-0">error</span>
          <span className="leading-snug">{speechError}</span>
        </div>
      ) : !voiceStatus.supported ? (
        <div
          role="status"
          className="px-2.5 py-1.5 rounded-lg bg-[#ffdad6] border border-[#ba1a1a]/30 text-[#93000a] text-[11px] font-semibold flex items-center gap-1.5"
        >
          <span className="material-symbols-outlined text-[15px] shrink-0">volume_off</span>
          <span className="leading-snug">
            {voiceStatus.limitationNotice ||
              'Speech output is unavailable in this browser — responses stay visible as text.'}
          </span>
        </div>
      ) : isFallback && voiceStatus.limitationNotice ? (
        <div
          role="status"
          className="px-2.5 py-1.5 rounded-lg bg-[#fff8e1] border border-[#e6a100]/40 text-[#5a3b00] text-[11px] font-medium flex items-center gap-1.5"
        >
          <span className="material-symbols-outlined text-[15px] text-[#b26b00] shrink-0">info</span>
          <span className="leading-snug">{voiceStatus.limitationNotice}</span>
        </div>
      ) : (
        <div className="px-2 py-0.5 flex items-center justify-between text-[10px] font-semibold text-[#545f73]">
          <span className="inline-flex items-center gap-1 truncate">
            <span className="material-symbols-outlined text-[13px] text-[#006b2f]">
              record_voice_over
            </span>
            <span className="truncate">
              Voice: {voiceStatus.voiceName} ({voiceStatus.voiceLang || voiceStatus.targetLang})
            </span>
          </span>
          {isSpeaking && <span className="text-[#006b2f] font-extrabold">Speaking...</span>}
        </div>
      )}
    </div>
  );
};
