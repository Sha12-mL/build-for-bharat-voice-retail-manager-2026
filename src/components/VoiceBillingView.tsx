import React, { useState } from 'react';
import { AppLanguage, CartItem, InventoryItem, PaymentMode, VoiceLangCode } from '../types';
import { getItemDisplayName, getUI, LANGUAGE_OPTIONS, voiceCodeToAppLang } from '../utils/i18n';
import { getListTriggerConfig } from '../utils/listTriggers';
import { SpeechSpeed, VoiceMatchStatus } from '../utils/speechEngine';
import { useVoiceRecorder, VoiceCaptureOutput } from '../utils/useVoiceRecorder';
import { VoiceOutputBar } from './VoiceOutputBar';

interface VoiceBillingViewProps {
  inventory: InventoryItem[];
  cart: CartItem[];
  recentlyAddedMap: Record<string, number>;
  listJustUpdated: boolean;
  editingBillId: string | null;
  language: AppLanguage;
  voiceLang: VoiceLangCode;
  onChangeVoiceLang: (lang: VoiceLangCode) => void;
  lastTranscript: string;
  lastReply: string;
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
  onProcessVoiceText: (text: string) => Promise<boolean | void>;
  onProcessVoiceCapture: (capture: VoiceCaptureOutput) => Promise<boolean | void>;
  onUpdateCartQty: (itemId: string, delta: number) => void;
  onRemoveCartItem: (itemId: string) => void;
  onAddCartItem: (itemId: string, qty: number) => void;
  onClearCart: () => void;
  onCancelEditBill: () => void;
  onConfirmBill: (paymentMode: PaymentMode, customerName?: string) => void;
  onShowToast: (msg: string, variant?: 'default' | 'error' | 'success') => void;
}

const QUICK_SAMPLE_PHRASES = [
  '2 kg rice 1 pkt oil 500g sugar 1 pkt salt 1 kg toor dal 2 pkt milk 250g jeera 1 pkt ghee 2 kg atta 1 pkt tea',
  '2 kilo rice 1 packet oil 500 gram sugar',
  '1 kg toor dal 1 packet salt 1 packet milk',
  '500 gram jeera 1 packet ghee',
];

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const VoiceBillingView: React.FC<VoiceBillingViewProps> = ({
  inventory,
  cart,
  recentlyAddedMap,
  listJustUpdated,
  editingBillId,
  language,
  voiceLang,
  onChangeVoiceLang,
  lastTranscript,
  lastReply,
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
  onProcessVoiceText,
  onProcessVoiceCapture,
  onUpdateCartQty,
  onRemoveCartItem,
  onAddCartItem,
  onClearCart,
  onCancelEditBill,
  onConfirmBill,
  onShowToast,
}) => {
  const ui = getUI(language);
  const triggerCfg = getListTriggerConfig(voiceCodeToAppLang(voiceLang));
  const [isTextProcessing, setIsTextProcessing] = useState(false);
  const [manualVoiceInput, setManualVoiceInput] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [khataCustomer, setKhataCustomer] = useState('');
  const [showDrawer, setShowDrawer] = useState(false);
  const [showPicker, setShowPicker] = useState(false);

  const {
    isRecording,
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
    lang: voiceLang,
    onCaptureComplete: async (capture) => {
      await onProcessVoiceCapture(capture);
    },
    onError: (msg) => onShowToast(msg, 'error'),
    autoSubmitOnListPhrase: true,
    confirmMode: hasPendingConfirmation,
    autoListenKey,
    cancelKey: cancelMicKey,
  });

  const isProcessing = isTextProcessing || isAudioProcessing;

  const enrichedCart = cart
    .map((c) => {
      const product = inventory.find((i) => i.id === c.itemId);
      if (!product) return null;
      return {
        ...c,
        product,
        lineTotal: Math.round(product.sellingPrice * c.quantity * 100) / 100,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const subtotal =
    Math.round(enrichedCart.reduce((sum, entry) => sum + entry.lineTotal, 0) * 100) / 100;
  const computedDiscount = 0;
  const grandTotal = subtotal;

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualVoiceInput.trim() || isProcessing) return;
    const text = manualVoiceInput.trim();
    setManualVoiceInput('');
    setIsTextProcessing(true);
    await onProcessVoiceText(text);
    setIsTextProcessing(false);
  };

  const billPreviewNumber = editingBillId || '#MGS-2025-0842';
  const hasExistingList = enrichedCart.length > 0;

  return (
    <div className="flex flex-col gap-3.5 items-start">
      {/* Editing Confirmed Bill Banner */}
      {editingBillId && (
        <div className="w-full bg-[#ffdbcf]/70 border border-[#a43700]/30 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-[20px] text-[#a43700] shrink-0">
              edit_document
            </span>
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-extrabold text-[#380d00] truncate">
                Editing Bill {editingBillId}
              </span>
              <span className="text-[11px] text-[#802a00] truncate">
                ಹೆಚ್ಚುವರಿ ವಸ್ತು ಸೇರಿಸಿ — ಅದೇ ಬಿಲ್ ಅಪ್‌ಡೇಟ್ ಆಗುತ್ತದೆ
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelEditBill}
            className="px-2.5 py-1 rounded-lg bg-white text-[#ba1a1a] text-[11px] font-bold shrink-0 cursor-pointer border border-[#ffdad6]"
          >
            Cancel Edit
          </button>
        </div>
      )}

      {/* 1. Voice Language Selector */}
      <section className="flex flex-col gap-1.5 w-full">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[13px] font-semibold text-[#5a4138] flex items-center gap-1">
            <span className="material-symbols-outlined text-[17px] text-[#a43700]">translate</span>
            {ui.voiceLangHeader}
          </span>
          <span className="text-[11px] font-bold text-[#006b2f] uppercase tracking-wider">
            Continuous Mic
          </span>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {LANGUAGE_OPTIONS.map((lang) => {
            const active = voiceLang === lang.voiceCode;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => {
                  onChangeVoiceLang(lang.voiceCode);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full flex-shrink-0 transition-all active:scale-95 cursor-pointer ${
                  active
                    ? 'bg-[#2d3133] text-[#eff1f3] shadow-sm font-bold'
                    : 'bg-[#e6e8ea] text-[#545f73] hover:bg-[#d8dadc] font-semibold'
                }`}
              >
                {active && <span className="w-2 h-2 rounded-full bg-[#79db8d]" />}
                <span className="text-[12px]">{lang.labelWithEnglish}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Continuous Voice Dictation Console */}
      <section
        className={`w-full rounded-2xl shadow-sm p-3.5 flex flex-col gap-3 relative overflow-hidden transition-all ${
          isRecording
            ? 'bg-[#fffaf7] border-2 border-[#a43700] ring-4 ring-[#ffdbcf]/60'
            : 'bg-white border border-[#eceef0]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`p-1.5 rounded-lg ${
                isRecording ? 'bg-[#ba1a1a] text-white animate-pulse' : 'bg-[#ffdbcf] text-[#380d00]'
              }`}
            >
              <span className="material-symbols-outlined material-symbols-filled text-[19px]">
                {isRecording ? 'graphic_eq' : 'mic'}
              </span>
            </span>
            <div className="flex flex-col">
              <h2 className="text-[17px] font-bold text-[#191c1e] leading-tight">
                {hasExistingList ? ui.addExtraTitle : ui.voiceBillingTitle}
              </h2>
              <span className="text-[11px] text-[#5a4138]">
                {isRecording
                  ? ui.voiceBillingSub
                  : hasExistingList
                  ? ui.voiceExtraSub
                  : ui.voiceBillingSub}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {voiceInputStatus !== 'idle' && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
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
            {isRecording && (
              <span className="px-2.5 py-1 rounded-full bg-[#ffdad6] text-[#93000a] text-xs font-extrabold tabular-nums shrink-0">
                ● {formatTimer(elapsedSeconds)}
              </span>
            )}
          </div>
        </div>

        {voiceError && (
          <div
            role="status"
            className="rounded-xl bg-[#fff0ee] border border-[#ba1a1a]/30 px-3 py-2 text-[11px] font-semibold text-[#93000a] flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[16px] shrink-0">info</span>
            <span>{voiceError}</span>
          </div>
        )}

        <VoiceOutputBar
          speakerEnabled={speakerEnabled}
          onToggleSpeaker={onToggleSpeaker}
          speechSpeed={speechSpeed}
          onChangeSpeechSpeed={onChangeSpeechSpeed}
          isSpeaking={isSpeaking}
          voiceStatus={voiceStatus}
          speechError={speechError}
          onReplayLast={onReplayLast}
          compact
        />

        {/* Active Recording State vs Idle State */}
        {isRecording ? (
          <div className="flex flex-col gap-2.5 bg-[#f2f4f6] p-3 rounded-xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#ba1a1a]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#ba1a1a] animate-ping" />
                <span>
                  {hasExistingList
                    ? `Listening... speak extra items, then say ${triggerCfg.displayHint}`
                    : `Listening... speak items, then say ${triggerCfg.displayHint}`}
                </span>
              </div>
              <div className="flex items-end gap-1 h-5">
                {[0.5, 1.0, 0.7, 0.9, 0.6].map((mult, idx) => (
                  <span
                    key={idx}
                    className="w-1 bg-[#a43700] rounded-full transition-all duration-75"
                    style={{
                      height: `${Math.max(4, Math.round(20 * Math.min(1, audioLevel * mult + 0.25)))}px`,
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Live transcript preview while speaking */}
            <div className="bg-white rounded-xl p-3 border border-[#e3bfb2]/60 min-h-[56px] flex items-center">
              <p className="text-[14px] font-semibold text-[#191c1e] leading-snug">
                {interimText ? (
                  `“${interimText}”`
                ) : (
                  <span className="text-[#5a4138]/70 italic font-normal">
                    {hasExistingList
                      ? `Listening extra items... say ${triggerCfg.displayHint} when done`
                      : `Listening... speak 10+ items freely, then say ${triggerCfg.displayHint}`}
                  </span>
                )}
              </p>
            </div>

            {/* Explicit User-Controlled List Completion + Cancel Buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={stopRecording}
                className="flex-1 min-h-[54px] rounded-xl bg-[#006b2f] hover:bg-[#1e8642] text-white font-bold flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-all cursor-pointer px-3"
              >
                <span className="material-symbols-outlined text-[24px]">playlist_add_check</span>
                <div className="flex flex-col text-left">
                  <span className="text-[15px] leading-tight">
                    {hasExistingList ? ui.updateListBtn : ui.listMaduBtn}
                  </span>
                  <span className="text-[11px] font-normal text-white/90">
                    Say {triggerCfg.displayHint} or tap to finish
                  </span>
                </div>
              </button>
              <button
                type="button"
                onClick={cancelRecording}
                aria-label="Cancel voice recording"
                className="h-[54px] px-3.5 rounded-xl bg-white text-[#ba1a1a] font-bold text-xs border border-[#ffdad6] hover:bg-[#ffdad6]/40 cursor-pointer shrink-0"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 bg-[#f2f4f6] p-2.5 rounded-xl">
            <button
              type="button"
              onClick={startRecording}
              disabled={isProcessing}
              className="w-full min-h-[60px] rounded-xl bg-[#a43700] hover:bg-[#cd4700] disabled:opacity-60 text-white shadow-[0_4px_14px_rgba(164,55,0,0.28)] active:scale-[0.99] transition-all px-3.5 py-2.5 flex items-center gap-3 cursor-pointer"
            >
              <div className="w-11 h-11 rounded-full bg-[#cd4700] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[26px] text-white">
                  {isProcessing ? 'hourglass_top' : hasExistingList ? 'add_ic_call' : 'mic'}
                </span>
              </div>
              <div className="flex flex-col text-left min-w-0 flex-1">
                <span className="text-[15px] font-bold leading-tight truncate">
                  {isProcessing
                    ? 'Updating List...'
                    : hasExistingList
                    ? ui.addExtraBtn
                    : ui.startMic}
                </span>
                <span className="text-[12px] text-white/90 truncate">
                  {isProcessing
                    ? 'Merging new items & updating bill...'
                    : `Speak items, then say ${triggerCfg.displayHint}`}
                </span>
              </div>
              <span className="material-symbols-outlined text-[22px] text-white/90 shrink-0">
                record_voice_over
              </span>
            </button>

            {/* Quick Text Input */}
            <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={manualVoiceInput}
                onChange={(e) => setManualVoiceInput(e.target.value)}
                placeholder='Type items: "2kg rice 1 pkt oil 500g sugar"'
                className="flex-1 bg-white rounded-lg px-3 py-2 text-[13px] text-[#191c1e] placeholder:text-[#5a4138]/60 border border-[#e0e3e5] focus:outline-none focus:border-[#a43700]"
              />
              <button
                type="submit"
                disabled={isProcessing || !manualVoiceInput.trim()}
                className="px-3.5 py-2 rounded-lg bg-[#2d3133] hover:bg-[#191c1e] disabled:opacity-40 text-white text-[12px] font-bold cursor-pointer transition-colors shrink-0"
              >
                List Item
              </button>
            </form>

            {/* Quick Multi-Item Presets */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <span className="text-[11px] font-bold text-[#5a4138] shrink-0">Quick:</span>
              {QUICK_SAMPLE_PHRASES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  disabled={isProcessing}
                  onClick={async () => {
                    setIsTextProcessing(true);
                    await onProcessVoiceText(phrase);
                    setIsTextProcessing(false);
                  }}
                  className="px-2.5 py-1 rounded-full bg-white hover:bg-[#ffdbcf]/60 text-[11px] font-semibold text-[#191c1e] border border-[#e0e3e5] shrink-0 cursor-pointer transition-colors"
                >
                  + {phrase}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Compact Last Recognized & Assistant Reply Strip */}
        <div className="flex items-start gap-2.5 px-3 py-2.5 rounded-xl bg-[#95f8a7]/35 border border-[#006b2f]/15">
          <span className="material-symbols-outlined material-symbols-filled text-[20px] text-[#006b2f] shrink-0 mt-0.5">
            check_circle
          </span>
          <div className="flex flex-col min-w-0 flex-1">
            <span className="text-[11px] font-semibold text-[#5a4138] truncate">
              Heard: {lastTranscript}
            </span>
            <p className="text-[13px] font-bold text-[#00210a] leading-snug mt-0.5 whitespace-pre-line">
              {lastReply}
            </p>
          </div>
        </div>
      </section>

      {/* 3. Listed Items Section (Clean Scannable Ledger) */}
      <section className="flex flex-col gap-2.5 w-full">
        <div className="flex items-center justify-between px-0.5 gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <span className="material-symbols-outlined text-[20px] text-[#a43700] shrink-0">receipt_long</span>
            <h3 className="text-[16px] font-bold text-[#191c1e]">
              {ui.billListTitle}
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-[#e6e8ea] text-[11px] font-extrabold text-[#191c1e] tabular-nums">
              {enrichedCart.length}
            </span>
            {enrichedCart.length > 0 && (lastListedDate || lastListedAt) && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#eceef0] text-[#545f73] text-[10px] font-bold tabular-nums">
                <span className="material-symbols-outlined text-[12px] text-[#006b2f]">calendar_today</span>
                {lastListedDate} · {lastListedAt}
              </span>
            )}
            {listJustUpdated && enrichedCart.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#95f8a7] text-[#00210a] text-[10px] font-extrabold uppercase">
                Updated • Ready
              </span>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowPicker(true)}
              className="text-[#006b2f] text-[12px] font-bold flex items-center gap-1 hover:underline cursor-pointer"
            >
              <span className="material-symbols-outlined text-[17px]">add_circle</span>
              <span>Add</span>
            </button>
            {enrichedCart.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="text-[#ba1a1a] text-[12px] font-bold flex items-center gap-0.5 hover:underline cursor-pointer"
              >
                <span className="material-symbols-outlined text-[17px]">delete_sweep</span>
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {enrichedCart.length === 0 ? (
          <div className="bg-white rounded-2xl p-7 text-center shadow-sm border border-[#eceef0] flex flex-col items-center gap-2.5">
            <span className="material-symbols-outlined text-[38px] text-[#8f7066]">
              shopping_basket
            </span>
            <p className="text-[14px] font-semibold text-[#5a4138]">
              {ui.emptyCartMsg}
            </p>
            <button
              type="button"
              onClick={() => setShowPicker(true)}
              className="px-4 py-2 rounded-xl bg-[#a43700] text-white text-xs font-bold cursor-pointer"
            >
              {ui.addItemManual}
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-2xl shadow-sm border border-[#eceef0] divide-y divide-[#eceef0] overflow-hidden">
            {enrichedCart.map(({ product, quantity, lineTotal, listedAt, listedDate }, idx) => {
              const isLow = product.stock <= product.reorderAt;
              const addedDelta = recentlyAddedMap[product.id];
              const isJustAdded = typeof addedDelta === 'number' && addedDelta > 0;
              return (
                <div
                  key={product.id}
                  className={`p-3.5 flex flex-col gap-2.5 transition-colors ${
                    isJustAdded ? 'bg-[#95f8a7]/20' : 'bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <span
                        className={`w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5 tabular-nums ${
                          isJustAdded
                            ? 'bg-[#006b2f] text-white'
                            : 'bg-[#eceef0] text-[#5a4138]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[15px] font-bold text-[#191c1e] leading-snug">
                            {getItemDisplayName(
                              product.id,
                              product.kannadaName,
                              product.englishName,
                              language
                            )}
                          </span>
                          {isJustAdded && (
                            <span className="px-1.5 py-0.5 rounded bg-[#006b2f] text-white text-[10px] font-bold tabular-nums">
                              +{addedDelta} {product.unit} Added
                            </span>
                          )}
                        </div>
                        <span className="text-[12px] text-[#5a4138] truncate">
                          {product.englishName} · ₹{product.sellingPrice}/{product.unit}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[17px] font-extrabold text-[#191c1e] tabular-nums">
                        ₹{Number.isInteger(lineTotal) ? lineTotal : lineTotal.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${product.englishName}`}
                        onClick={() => onRemoveCartItem(product.id)}
                        className="text-[#545f73] hover:text-[#ba1a1a] p-1 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">delete</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pl-8">
                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                          isLow ? 'text-[#ba1a1a]' : 'text-[#006b2f]'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[14px]">
                          {isLow ? 'warning' : 'check_circle'}
                        </span>
                        <span className="tabular-nums">
                          Stock: {product.stock} {product.unit}
                        </span>
                      </span>
                      {(listedDate || lastListedDate || listedAt || lastListedAt) && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#545f73] tabular-nums">
                          <span className="material-symbols-outlined text-[12px]">schedule</span>
                          {listedDate || lastListedDate}, {listedAt || lastListedAt}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center bg-[#f2f4f6] rounded-xl p-0.5 border border-[#e0e3e5]">
                      <button
                        type="button"
                        aria-label={`Decrease ${product.englishName}`}
                        onClick={() =>
                          onUpdateCartQty(product.id, product.unit === 'kg' ? -0.5 : -1)
                        }
                        className="w-8 h-7 rounded-lg bg-white shadow-xs flex items-center justify-center font-bold text-[#191c1e] hover:bg-[#e6e8ea] active:scale-95 cursor-pointer"
                      >
                        -
                      </button>
                      <span className="text-[13px] px-2.5 text-[#191c1e] font-bold tabular-nums min-w-[54px] text-center">
                        {quantity} {product.unit}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase ${product.englishName}`}
                        onClick={() =>
                          onUpdateCartQty(product.id, product.unit === 'kg' ? 0.5 : 1)
                        }
                        className="w-8 h-7 rounded-lg bg-white shadow-xs flex items-center justify-center font-bold text-[#191c1e] hover:bg-[#e6e8ea] active:scale-95 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Calculation Summary + Payment Mode + Confirm Controls */}
      <div className="w-full flex flex-col gap-3">
        <section className="w-full bg-white rounded-2xl p-4 shadow-sm border border-[#eceef0] flex flex-col gap-2.5">
          <div className="flex items-center justify-between text-[#5a4138] text-[14px]">
            <span>{ui.subtotalLabel}</span>
            <span className="font-bold text-[#191c1e] tabular-nums">
              ₹{subtotal.toFixed(2)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[#006b2f] text-[14px]">
            <span className="flex items-center gap-1">
              <span className="material-symbols-outlined text-[16px]">local_offer</span>
              <span>{ui.roundOffLabel}</span>
            </span>
            <span className="font-bold tabular-nums">- ₹{computedDiscount.toFixed(2)}</span>
          </div>
          <div className="h-[1px] bg-[#eceef0] w-full my-0.5" />
          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-[18px] font-bold text-[#191c1e]">{ui.grandTotalLabel}</span>
              <span className="text-[11px] font-semibold text-[#5a4138]">GRAND TOTAL</span>
            </div>
            <div className="text-[28px] font-extrabold text-[#006b2f] tracking-tight tabular-nums">
              ₹{Number.isInteger(grandTotal) ? grandTotal : grandTotal.toFixed(2)}
            </div>
          </div>

          <div className="pt-2 border-t border-[#eceef0] flex flex-col gap-2">
            <span className="text-[11px] font-bold text-[#5a4138] uppercase tracking-wider">
              {ui.paymentModeLabel}
            </span>
            <div className="grid grid-cols-3 gap-1.5 bg-[#f2f4f6] p-1 rounded-xl">
              {(['UPI', 'Cash', 'Khata'] as PaymentMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPaymentMode(mode)}
                  className={`py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    paymentMode === mode
                      ? 'bg-white text-[#a43700] shadow-xs'
                      : 'text-[#545f73] hover:text-[#191c1e]'
                  }`}
                >
                  {mode === 'UPI' ? 'UPI / QR' : mode === 'Cash' ? ui.cashMode : ui.khataMode}
                </button>
              ))}
            </div>
            {paymentMode === 'Khata' && (
              <input
                type="text"
                value={khataCustomer}
                onChange={(e) => setKhataCustomer(e.target.value)}
                placeholder="Customer name (e.g. Manjunath)"
                className="w-full px-3 py-2 rounded-lg border border-[#e0e3e5] text-sm text-[#191c1e] focus:outline-none focus:border-[#a43700]"
              />
            )}
          </div>
        </section>

        <section className="flex flex-col gap-2.5 w-full">
          <button
            type="button"
            disabled={enrichedCart.length === 0}
            onClick={() => setShowDrawer(true)}
            className="w-full min-h-[54px] py-3 px-4 rounded-2xl bg-[#006b2f] hover:bg-[#1e8642] disabled:opacity-40 text-white font-bold flex items-center justify-between shadow-[0_4px_14px_rgba(0,107,47,0.3)] active:scale-[0.99] transition-all cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined material-symbols-filled text-[24px]">
                check_circle
              </span>
              <div className="flex flex-col text-left">
                <span className="text-[16px] leading-tight">
                  {editingBillId ? ui.updateBillBtn : ui.confirmBillBtn}
                </span>
                <span className="text-[11px] opacity-90 font-normal">
                  {editingBillId ? 'Update & Print Bill' : 'Confirm & Print Bill'}
                </span>
              </div>
            </div>
            <span className="bg-[#1e8642] text-[#f7fff3] px-3 py-1 rounded-lg text-base font-extrabold tabular-nums">
              ₹{Number.isInteger(grandTotal) ? grandTotal : grandTotal.toFixed(2)}
            </span>
          </button>
        </section>
      </div>

      {/* Bill Confirmation Drawer Modal */}
      {showDrawer && (
        <div className="fixed inset-0 z-50 bg-[#2d3133]/60 backdrop-blur-sm flex items-end justify-center p-0 sm:pb-6">
          <div className="bg-white w-full max-w-[430px] rounded-t-3xl sm:rounded-3xl p-5 flex flex-col gap-4 shadow-2xl">
            <div className="w-12 h-1.5 bg-[#e0e3e5] rounded-full mx-auto" />
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-[#95f8a7] flex items-center justify-center text-[#006b2f]">
                <span className="material-symbols-outlined text-[28px]">receipt_long</span>
              </div>
              <div>
                <h3 className="text-[20px] font-bold text-[#191c1e]">
                  {editingBillId ? 'ಬಿಲ್ ನವೀಕರಣ ಸಿದ್ಧ!' : 'ಬಿಲ್ ಸಿದ್ಧವಾಗಿದೆ!'}
                </h3>
                <p className="text-[14px] text-[#5a4138]">
                  Bill {billPreviewNumber} · {enrichedCart.length} ವಸ್ತುಗಳು ({paymentMode})
                </p>
              </div>
            </div>
            <div className="p-4 bg-[#eceef0] rounded-2xl flex flex-col gap-2">
              <div className="flex justify-between text-[16px] text-[#191c1e]">
                <span>ಒಟ್ಟು ಪಾವತಿ (Payable):</span>
                <span className="font-extrabold text-[#006b2f] text-xl tabular-nums">
                  ₹{grandTotal.toFixed(2)}
                </span>
              </div>
              <p className="text-xs text-[#5a4138] font-medium">
                ಖಚಿತಪಡಿಸಿದ ತಕ್ಷಣವೇ ದಾಸ್ತಾನು ಪರಿಮಾಣದಿಂದ ವಸ್ತುಗಳು ಕಡಿತವಾಗುತ್ತವೆ. (Automatic stock deduction will happen immediately upon confirmation).
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 mt-1">
              <button
                type="button"
                onClick={() => setShowDrawer(false)}
                className="min-h-[50px] rounded-xl bg-[#e6e8ea] hover:bg-[#d8dadc] text-[#191c1e] font-bold text-[14px] cursor-pointer"
              >
                {ui.reviewBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowDrawer(false);
                  onConfirmBill(paymentMode, khataCustomer.trim() || undefined);
                }}
                className="min-h-[50px] rounded-xl bg-[#a43700] hover:bg-[#cd4700] text-white font-bold text-[14px] flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">print</span>
                <span>{ui.printBillBtn}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Item Picker Modal */}
      {showPicker && (
        <div className="fixed inset-0 z-50 bg-[#2d3133]/60 backdrop-blur-sm flex items-end justify-center p-0 sm:pb-6">
          <div className="bg-white w-full max-w-[430px] rounded-t-3xl sm:rounded-3xl p-5 flex flex-col gap-3 max-h-[82vh] shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-[#eceef0]">
              <h3 className="text-lg font-bold text-[#191c1e]">
                {ui.addItemManual}
              </h3>
              <button
                type="button"
                onClick={() => setShowPicker(false)}
                className="w-9 h-9 rounded-full bg-[#f2f4f6] flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <div className="overflow-y-auto flex flex-col gap-2 pr-1">
              {inventory.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between p-3 rounded-xl bg-[#f7f9fb] border border-[#eceef0]"
                >
                  <div className="min-w-0 pr-2">
                    <div className="font-bold text-sm text-[#191c1e] truncate">
                      {getItemDisplayName(item.id, item.kannadaName, item.englishName, language)}
                    </div>
                    <div className="text-xs text-[#5a4138] truncate">
                      {item.englishName} · ₹{item.sellingPrice}/{item.unit} · Stock: {item.stock}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onAddCartItem(item.id, 1);
                      setShowPicker(false);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-[#a43700] text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    + 1 {item.unit}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
