import React, { useState } from 'react';
import { AppLanguage, CartItem, InventoryItem, VoiceConversationItem } from '../types';
import { getLanguageOption, getUI, LANGUAGE_OPTIONS } from '../utils/i18n';
import { getListTriggerConfig } from '../utils/listTriggers';
import { SpeechSpeed, VoiceMatchStatus } from '../utils/speechEngine';
import { useVoiceRecorder, VoiceCaptureOutput } from '../utils/useVoiceRecorder';
import { VoiceContextMode } from '../utils/voiceParser';
import { VoiceOutputBar } from './VoiceOutputBar';

interface VoiceAssistantViewProps {
  language: AppLanguage;
  onSelectLanguage: (lang: AppLanguage) => void;
  conversation: VoiceConversationItem[];
  cart: CartItem[];
  inventory: InventoryItem[];
  recentlyAddedMap: Record<string, number>;
  cartTotal: number;
  cartItemCount: number;
  lastListedAt: string;
  lastListedDate: string;
  speakerEnabled: boolean;
  onToggleSpeaker: () => void;
  speechSpeed: SpeechSpeed;
  onChangeSpeechSpeed: (speed: SpeechSpeed) => void;
  isSpeaking: boolean;
  voiceStatus: VoiceMatchStatus;
  speechError: string | null;
  onReplayLast: () => void;
  hasPendingConfirmation: boolean;
  autoListenKey: number;
  cancelMicKey: number;
  onSendVoiceCommand: (text: string, mode?: VoiceContextMode) => Promise<boolean | void>;
  onProcessVoiceCapture: (capture: VoiceCaptureOutput, mode?: VoiceContextMode) => Promise<boolean | void>;
  onDoneSpeaking: () => void;
  onStartFreshBill: () => void;
  onOpenStock?: () => void;
  onShowToast: (msg: string, variant?: 'default' | 'error' | 'success') => void;
}

const QUICK_PROMPTS: { icon: string; text: string; mode?: VoiceContextMode }[] = [
  { icon: 'record_voice_over', text: '2 kilo rice 1 packet oil 500g sugar list', mode: 'billing' },
  { icon: 'inventory', text: '25 kg rice, 10 kg sugar stock', mode: 'stock' },
  { icon: 'currency_rupee', text: 'Rice rate 56, sugar rate 50', mode: 'stock' },
  { icon: 'query_stats', text: "Show today's sales", mode: 'billing' },
  { icon: 'inventory_2', text: 'Rice balance eshtide?', mode: 'stock' },
];

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const VoiceAssistantView: React.FC<VoiceAssistantViewProps> = ({
  language,
  onSelectLanguage,
  conversation,
  cart,
  inventory,
  recentlyAddedMap,
  cartTotal,
  cartItemCount,
  lastListedAt,
  lastListedDate,
  speakerEnabled,
  onToggleSpeaker,
  speechSpeed,
  onChangeSpeechSpeed,
  isSpeaking,
  voiceStatus,
  speechError,
  onReplayLast,
  hasPendingConfirmation,
  autoListenKey,
  cancelMicKey,
  onSendVoiceCommand,
  onProcessVoiceCapture,
  onDoneSpeaking,
  onStartFreshBill,
  onOpenStock,
  onShowToast,
}) => {
  const [voiceMode, setVoiceMode] = useState<VoiceContextMode>('billing');
  const [isTextProcessing, setIsTextProcessing] = useState(false);
  const [inputText, setInputText] = useState('');
  const activeLangOpt = getLanguageOption(language);
  const ui = getUI(language);
  const triggerCfg = getListTriggerConfig(language);

  const {
    isRecording: isListening,
    isProcessing: isAudioProcessing,
    voiceInputStatus,
    voiceError,
    interimText,
    audioLevel,
    elapsedSeconds,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useVoiceRecorder({
    lang: activeLangOpt.voiceCode,
    onCaptureComplete: async (capture) => {
      await onProcessVoiceCapture(capture, voiceMode === 'stock' ? 'stock' : 'assistant');
    },
    onError: (msg) => onShowToast(msg, 'error'),
    autoSubmitOnListPhrase: true,
    confirmMode: hasPendingConfirmation,
    autoListenKey,
    cancelKey: cancelMicKey,
  });

  const isProcessing = isTextProcessing || isAudioProcessing;

  const triggerCommand = async (cmd: string, overrideMode?: VoiceContextMode) => {
    if (!cmd.trim() || isProcessing) return;
    setIsTextProcessing(true);
    await onSendVoiceCommand(
      cmd.trim(),
      overrideMode ?? (voiceMode === 'stock' ? 'stock' : 'assistant')
    );
    setIsTextProcessing(false);
  };

  return (
    <div className="flex flex-col w-full pb-4 gap-4">
      {/* Connection & Session Status Strip */}
      <div className="flex flex-col gap-2 bg-[#eceef0] px-3.5 py-2.5 rounded-2xl shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative flex items-center justify-center w-3 h-3 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#006b2f] opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#006b2f]" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-[13px] font-bold text-[#191c1e] truncate">
                AI Voice Connected • {activeLangOpt.labelWithEnglish}
              </span>
              <span className="text-[11px] text-[#545f73] truncate">
                Continuous Multi-Item Voice Engine
              </span>
            </div>
          </div>
        </div>

        {/* Scrollable Multi-Language + English Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {LANGUAGE_OPTIONS.map((opt) => {
            const active = opt.code === language;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => onSelectLanguage(opt.code)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex-shrink-0 transition-all cursor-pointer ${
                  active
                    ? 'bg-[#2d3133] text-[#eff1f3] shadow-xs'
                    : 'bg-white text-[#545f73] hover:bg-[#d8dadc]'
                }`}
              >
                {opt.labelWithEnglish}
              </button>
            );
          })}
        </div>

        <VoiceOutputBar
          speakerEnabled={speakerEnabled}
          onToggleSpeaker={onToggleSpeaker}
          speechSpeed={speechSpeed}
          onChangeSpeechSpeed={onChangeSpeechSpeed}
          isSpeaking={isSpeaking}
          voiceStatus={voiceStatus}
          speechError={speechError}
          onReplayLast={onReplayLast}
        />
      </div>

      {/* Hero Voice Mic & Dynamic Visualizer Section */}
      <div
        className={`relative overflow-hidden rounded-2xl p-5 shadow-sm flex flex-col items-center text-center transition-all ${
          isListening
            ? 'bg-[#fffaf7] border-2 border-[#a43700] ring-4 ring-[#ffdbcf]/60'
            : 'bg-white border border-[#eceef0]'
        }`}
      >
        <div className="absolute -top-16 -left-16 w-44 h-44 rounded-full bg-[#ffdbcf] opacity-40 blur-2xl pointer-events-none" />
        <div className="absolute -bottom-16 -right-16 w-44 h-44 rounded-full bg-[#95f8a7] opacity-30 blur-2xl pointer-events-none" />

        {/* Voice Mode Selector: Customer Bill vs Add Stock */}
        <div className="w-full grid grid-cols-2 gap-1.5 bg-[#f2f4f6] p-1 rounded-xl mb-3 relative z-10">
          <button
            type="button"
            onClick={() => setVoiceMode('billing')}
            className={`py-2 px-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              voiceMode === 'billing'
                ? 'bg-[#cd4700] text-white shadow-xs'
                : 'text-[#545f73] hover:text-[#191c1e]'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">receipt_long</span>
            <span>Customer Bill (ಬಿಲ್)</span>
          </button>
          <button
            type="button"
            onClick={() => setVoiceMode('stock')}
            className={`py-2 px-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              voiceMode === 'stock'
                ? 'bg-[#006b2f] text-white shadow-xs'
                : 'text-[#545f73] hover:text-[#191c1e]'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">inventory</span>
            <span>Add Stock (ಸ್ಟಾಕ್ ಸೇರಿಸಿ)</span>
          </button>
        </div>

        <div className="flex items-center justify-center flex-wrap gap-2 mb-3">
          <div className="inline-flex items-center gap-1.5 bg-[#ffdbcf] px-3 py-1 rounded-full text-[#380d00]">
            <span className="material-symbols-outlined text-[16px]">translate</span>
            <span className="text-xs font-bold">{activeLangOpt.labelWithEnglish} Active</span>
          </div>
          {voiceInputStatus !== 'idle' && (
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                voiceInputStatus === 'error'
                  ? 'bg-[#ffdad6] text-[#93000a]'
                  : voiceInputStatus === 'listening'
                  ? 'bg-[#95f8a7] text-[#00210a]'
                  : 'bg-[#e6e8ea] text-[#545f73]'
              }`}
            >
              {voiceInputStatus === 'listening'
                ? ui.voiceStatusListening
                : voiceInputStatus === 'processing'
                ? ui.voiceStatusProcessing
                : voiceInputStatus === 'error'
                ? ui.voiceStatusError
                : ui.voiceStatusStopped}
            </span>
          )}
          {isListening && (
            <span className="px-2.5 py-1 rounded-full bg-[#ffdad6] text-[#93000a] text-xs font-extrabold tabular-nums">
              ● {formatTimer(elapsedSeconds)}
            </span>
          )}
        </div>

        {voiceError && (
          <div
            role="status"
            className="w-full max-w-lg mb-2 rounded-xl bg-[#fff0ee] border border-[#ba1a1a]/30 px-3 py-2 text-xs font-semibold text-[#93000a] text-left flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[16px] shrink-0">info</span>
            <span>{voiceError}</span>
          </div>
        )}

        <div className="relative my-2 flex items-center justify-center">
          {isListening && (
            <>
              <div
                className="absolute w-36 h-36 rounded-full bg-[#cd4700]/25 transition-transform duration-75"
                style={{ transform: `scale(${1 + audioLevel * 0.35})` }}
              />
              <div className="absolute w-32 h-32 rounded-full bg-[#1e8642]/15 animate-pulse" />
            </>
          )}
          <button
            type="button"
            onClick={isListening ? stopRecording : startRecording}
            disabled={isProcessing}
            aria-label={isListening ? 'Submit voice items' : 'Start voice listening'}
            className={`relative z-10 w-[100px] h-[100px] rounded-full text-white flex flex-col items-center justify-center shadow-xl active:scale-95 transition-all cursor-pointer disabled:opacity-60 ${
              isListening
                ? 'bg-[#006b2f] hover:bg-[#1e8642]'
                : voiceMode === 'stock'
                ? 'bg-[#006b2f] hover:bg-[#1e8642]'
                : 'bg-[#cd4700] hover:bg-[#a43700]'
            }`}
          >
            <span className="material-symbols-outlined material-symbols-filled text-[44px]">
              {isListening ? 'playlist_add_check' : isProcessing ? 'hourglass_top' : 'mic'}
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wide mt-0.5">
              {isListening
                ? voiceMode === 'stock'
                  ? 'Add Stock'
                  : 'Create List'
                : isProcessing
                ? 'Wait...'
                : voiceMode === 'stock'
                ? 'Stock Mic'
                : 'Start'}
            </span>
          </button>
        </div>

        {/* Live Audio-Level Waveform Indicator */}
        <div
          className={`flex items-center justify-center gap-1.5 h-7 my-1.5 transition-opacity ${
            isListening || isProcessing ? 'opacity-100' : 'opacity-40'
          }`}
        >
          {[0.5, 0.85, 1.0, 0.7, 0.9].map((mult, idx) => (
            <span
              key={idx}
              className={`w-1.5 rounded-full transition-all duration-75 ${
                idx % 2 === 0 ? 'bg-[#a43700]' : 'bg-[#006b2f]'
              }`}
              style={{
                height: isListening
                  ? `${Math.max(8, Math.round(28 * Math.min(1, audioLevel * mult + 0.25)))}px`
                  : `${12 + idx * 3}px`,
              }}
            />
          ))}
        </div>

        <div className="flex flex-col items-center w-full">
          <span
            className={`text-[18px] font-bold ${
              isListening ? 'text-[#006b2f]' : 'text-[#191c1e]'
            }`}
          >
            {isProcessing
              ? voiceMode === 'stock'
                ? 'Adding to Stock...'
                : 'Listing Items...'
              : isListening
              ? voiceMode === 'stock'
                ? 'Listening... Speak stock items (e.g. "25 kg rice")'
                : `Listening... Speak items, then say ${triggerCfg.displayHint}`
              : voiceMode === 'stock'
              ? 'Speak Stock to Add (ಸ್ಟಾಕ್ ಸೇರಿಸಲು ಮಾತನಾಡಿ)'
              : ui.startMic}
          </span>

          {isListening ? (
            <div className="w-full mt-2.5 flex flex-col gap-2.5">
              <div className="w-full bg-white rounded-xl p-3 border border-[#e3bfb2]/70 text-left min-h-[52px]">
                <p className="text-[13px] font-semibold text-[#191c1e]">
                  {interimText ? (
                    `“${interimText}”`
                  ) : (
                    <span className="text-[#545f73] italic font-normal">
                      {voiceMode === 'stock'
                        ? 'e.g. "25 kg rice, 12 pkt oil" or "30 kg ragi rate 48"'
                        : `Speak 10+ items freely, then say ${triggerCfg.displayHint} or tap below...`}
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={stopRecording}
                  className="flex-1 h-12 rounded-xl bg-[#006b2f] hover:bg-[#1e8642] text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">playlist_add_check</span>
                  <span>{voiceMode === 'stock' ? 'Add Straight to Stock' : ui.listMaduBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={cancelRecording}
                  className="h-12 px-4 rounded-xl bg-[#ffdad6] text-[#93000a] text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <p className="text-[12px] text-[#545f73] mt-1 max-w-md">
              {voiceMode === 'stock'
                ? 'ಹೇಳಿದ ವಸ್ತು ಮತ್ತು kg/pkt ನೇರವಾಗಿ ಸ್ಟೋರ್ ಸ್ಟಾಕ್‌ಗೆ ಸೇರುತ್ತದೆ & ಒಟ್ಟು ಬಾಕಿ ತೋರಿಸುತ್ತದೆ'
                : ui.voiceBillingSub}
            </p>
          )}
        </div>

        {/* Text Command Fallback Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const txt = inputText;
            setInputText('');
            triggerCommand(txt);
          }}
          className="w-full max-w-lg mt-4 flex items-center gap-2 relative z-10"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              voiceMode === 'stock'
                ? 'Type stock command (e.g. "25 kg rice, 10 kg ragi")'
                : 'Type Kannada or English command (e.g. "2 kg toor dal")'
            }
            className="flex-1 bg-[#f7f9fb] border border-[#e0e3e5] rounded-xl px-3.5 py-2.5 text-sm text-[#191c1e] focus:outline-none focus:border-[#a43700]"
          />
          <button
            type="submit"
            disabled={!inputText.trim() || isProcessing}
            className="px-4 py-2.5 rounded-xl bg-[#a43700] hover:bg-[#cd4700] disabled:opacity-40 text-white text-sm font-bold cursor-pointer"
          >
            Send
          </button>
        </form>
      </div>

      {/* Quick Voice Shortcut Prompts */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-[13px] text-[#191c1e] font-bold">
            ತ್ವರಿತ ಸಲಹೆಗಳು · Quick Prompts
          </span>
          <span className="text-[12px] text-[#a43700] font-semibold">ಟ್ಯಾಪ್ ಮಾಡಿ ಮಾತನಾಡಿ</span>
        </div>
        <div className="flex overflow-x-auto gap-2 pb-1 no-scrollbar">
          {QUICK_PROMPTS.map((p) => (
            <button
              key={p.text}
              type="button"
              onClick={() => triggerCommand(p.text, p.mode)}
              className="flex-shrink-0 flex items-center gap-1.5 bg-white hover:bg-[#eceef0] px-3.5 py-2.5 rounded-full shadow-xs border border-[#eceef0] active:scale-95 transition-all cursor-pointer"
            >
              <span className="material-symbols-outlined text-[#a43700] text-[18px]">
                {p.icon}
              </span>
              <span className="text-[13px] font-semibold text-[#191c1e]">&quot;{p.text}&quot;</span>
            </button>
          ))}
        </div>
      </div>

      {/* Live Conversation & Recognized Voice Commands Stream */}
      <div className="flex flex-col gap-3 pt-1">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold text-[#545f73] uppercase tracking-wider">
            ಧ್ವನಿ ಸಂಭಾಷಣೆ · Live Conversation Stream
          </span>
          <span className="text-xs font-semibold text-[#006b2f]">Auto-Sync</span>
        </div>

        <div className="flex flex-col gap-3">
          {conversation.map((entry) => (
            <div
              key={entry.id}
              className="flex flex-col gap-2.5 bg-white p-4 rounded-2xl shadow-sm border border-[#eceef0]"
            >
              {/* User speech transcript */}
              <div className="flex items-start justify-end gap-2">
                <div className="bg-[#ffdbcf] text-[#380d00] px-3.5 py-2 rounded-2xl rounded-tr-none max-w-[85%] shadow-xs">
                  <p className="text-[15px] font-semibold">{entry.userText}</p>
                  <span className="text-[11px] text-[#802a00] opacity-85 block text-right mt-0.5">
                    {entry.timestamp}
                  </span>
                </div>
                <div className="w-8 h-8 rounded-full bg-[#e0e3e5] flex items-center justify-center flex-shrink-0">
                  <span className="material-symbols-outlined text-[18px] text-[#5a4138]">
                    person
                  </span>
                </div>
              </div>

              {/* Assistant response */}
              <div className="flex items-start gap-2 pt-0.5">
                <div className="w-8 h-8 rounded-full bg-[#1e8642] text-[#f7fff3] flex items-center justify-center flex-shrink-0 shadow-xs">
                  <span className="material-symbols-outlined text-[18px]">
                    {entry.type === 'stock_check'
                      ? 'inventory_2'
                      : entry.type === 'sales_summary'
                      ? 'point_of_sale'
                      : 'storefront'}
                  </span>
                </div>
                <div className="bg-[#f2f4f6] text-[#191c1e] p-3.5 rounded-2xl rounded-tl-none w-full">
                  <div className="flex items-center gap-1.5 text-[#006b2f] text-xs font-bold mb-1">
                    <span className="material-symbols-outlined text-[16px]">check_circle</span>
                    <span>{entry.assistantTitle}</span>
                  </div>
                  <p className="text-[15px] text-[#191c1e] leading-relaxed whitespace-pre-line">{entry.assistantBody}</p>

                  {entry.miniTag && (
                    <div className="mt-2.5 flex items-center justify-between bg-[#eceef0] px-3 py-2 rounded-xl">
                      <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-[#545f73] text-[20px]">
                          shopping_bag
                        </span>
                        <span className="text-[13px] font-semibold text-[#191c1e]">
                          {entry.miniTag.label}
                        </span>
                      </div>
                      <span className="text-[16px] text-[#a43700] font-bold tabular-nums">
                        {entry.miniTag.amount}
                      </span>
                    </div>
                  )}

                  {entry.stockMeter && (
                    <div className="mt-2.5 flex flex-col gap-1">
                      <div className="flex justify-between text-xs text-[#545f73]">
                        <span>{entry.stockMeter.capacityLabel}</span>
                        <span className="font-bold text-[#191c1e] tabular-nums">
                          {entry.stockMeter.remainingLabel}
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[#e0e3e5] overflow-hidden">
                        <div
                          className="h-full bg-[#006b2f] rounded-full"
                          style={{ width: `${entry.stockMeter.percent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {entry.salesSnapshot && (
                    <div className="grid grid-cols-2 gap-2 mt-2.5 bg-white p-2.5 rounded-xl">
                      <div className="flex flex-col">
                        <span className="text-xs text-[#545f73]">ನಗದು (Cash)</span>
                        <span className="text-[17px] font-bold text-[#191c1e] tabular-nums">
                          ₹{entry.salesSnapshot.cash.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-xs text-[#545f73]">UPI / ಆನ್‌ಲೈನ್</span>
                        <span className="text-[17px] font-bold text-[#006b2f] tabular-nums">
                          ₹{entry.salesSnapshot.upi.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Counter Summary & Live Listed Items Card */}
      <div className="bg-white p-4 rounded-2xl shadow-sm border border-[#eceef0] flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[#ffdbcf] flex items-center justify-center text-[#cd4700]">
              <span className="material-symbols-outlined text-[26px]">receipt_long</span>
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-[#545f73]">
                ಚಾಲ್ತಿ ಬಿಲ್ ಮೊತ್ತ (Updated Bill)
              </span>
              <span className="text-[26px] font-extrabold text-[#a43700] leading-tight tabular-nums">
                ₹ {cartTotal.toFixed(2)}
              </span>
            </div>
          </div>
          <div className="flex flex-col items-end gap-0.5">
            <span className="text-[14px] text-[#191c1e] font-bold tabular-nums">
              {cartItemCount} ವಸ್ತು (Items)
            </span>
            <span className="text-xs text-[#006b2f] font-semibold">ಪಟ್ಟಿ ಸಿದ್ಧವಾಗಿದೆ • Ready</span>
            {(lastListedDate || lastListedAt) && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#545f73] tabular-nums">
                <span className="material-symbols-outlined text-[13px] text-[#006b2f]">calendar_today</span>
                {lastListedDate} · {lastListedAt}
              </span>
            )}
          </div>
        </div>

        {cart.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#eceef0]">
            {cart.map((c) => {
              const item = inventory.find((i) => i.id === c.itemId);
              if (!item) return null;
              const added = recentlyAddedMap[item.id];
              return (
                <span
                  key={item.id}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                    added
                      ? 'bg-[#95f8a7] text-[#00210a] ring-1 ring-[#006b2f]/40'
                      : 'bg-[#f2f4f6] text-[#191c1e]'
                  }`}
                >
                  <span>
                    {item.shortKannadaTag} ({c.quantity} {item.unit})
                  </span>
                  {added && <span className="text-[10px] font-extrabold text-[#006b2f]">+{added}</span>}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Primary Bottom Action Controls */}
      <div className="grid grid-cols-1 gap-2.5">
        {voiceMode === 'stock' && onOpenStock ? (
          <button
            type="button"
            onClick={onOpenStock}
            className="w-full h-14 bg-[#006b2f] hover:bg-[#1e8642] text-white rounded-2xl font-bold text-[15px] flex items-center justify-center gap-2 shadow-md active:translate-y-0.5 transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-[22px]">inventory</span>
            <span>ಸ್ಟಾಕ್ ಪಟ್ಟಿ ನೋಡಿ / View Updated Stock</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onDoneSpeaking}
            className="w-full h-14 bg-[#cd4700] hover:bg-[#a43700] text-white rounded-2xl font-bold text-[15px] flex items-center justify-center gap-2 shadow-md active:translate-y-0.5 transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-[22px]">done_all</span>
            <span>ನವೀಕರಿಸಿದ ಪಟ್ಟಿ ನೋಡಿ / View Updated Bill</span>
          </button>
        )}

        <button
          type="button"
          onClick={onStartFreshBill}
          className="w-full h-14 bg-white hover:bg-[#eceef0] text-[#545f73] rounded-2xl font-bold text-[15px] border border-[#eceef0] flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-[22px]">note_add</span>
          <span>ಹೊಸ ಬಿಲ್ ಆರಂಭಿಸಿ / Start Fresh Bill</span>
        </button>
      </div>
    </div>
  );
};
