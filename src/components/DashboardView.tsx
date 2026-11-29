import React, { useState } from 'react';
import {
  AppLanguage,
  DailySalesPoint,
  InventoryItem,
  StoreProfile,
  ViewRoute,
  VoiceLangCode,
} from '../types';
import {
  getDayLabel,
  getFullDayLabel,
  getItemDisplayName,
  getLocalizedQuickRestockPhrase,
  getUI,
} from '../utils/i18n';
import { SpeechSpeed, VoiceMatchStatus } from '../utils/speechEngine';
import { useVoiceRecorder, VoiceCaptureOutput } from '../utils/useVoiceRecorder';
import { resolveProfileAvatar } from '../utils/profileStorage';
import { ProductImage } from './ProductImage';
import { VoiceOutputBar } from './VoiceOutputBar';

interface DashboardViewProps {
  inventory: InventoryItem[];
  weeklySales: DailySalesPoint[];
  todaySales: number;
  todayBills: number;
  todayProfit: number;
  yesterdaySales?: number;
  storeOpen: boolean;
  language: AppLanguage;
  voiceLang: VoiceLangCode;
  profile: StoreProfile;
  speakerEnabled: boolean;
  onToggleSpeaker: () => void;
  speechSpeed: SpeechSpeed;
  onChangeSpeechSpeed: (speed: SpeechSpeed) => void;
  isSpeaking: boolean;
  voiceStatus: VoiceMatchStatus;
  speechError: string | null;
  hasPendingConfirmation: boolean;
  autoListenKey: number;
  cancelMicKey: number;
  onToggleStoreOpen: () => void;
  onNavigate: (view: ViewRoute) => void;
  onRestockItem: (itemId: string, amount: number) => void;
  onRunFastCommand: (command: string) => void;
  onProcessStockVoiceText: (text: string) => Promise<boolean | void>;
  onProcessStockVoiceCapture: (capture: VoiceCaptureOutput) => Promise<boolean | void>;
  onShowToast: (msg: string, variant?: 'default' | 'error' | 'success') => void;
}

function formatCompactRupee(amount: number): string {
  if (amount <= 0) return '₹0';
  if (amount < 1000) return `₹${Math.round(amount)}`;
  const kVal = amount / 1000;
  return `₹${kVal >= 10 ? kVal.toFixed(0) : kVal.toFixed(1)}k`;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  inventory,
  weeklySales,
  todaySales,
  todayBills,
  todayProfit,
  yesterdaySales = 0,
  storeOpen,
  language,
  voiceLang,
  profile,
  speakerEnabled,
  onToggleSpeaker,
  speechSpeed,
  onChangeSpeechSpeed,
  isSpeaking,
  voiceStatus,
  speechError,
  hasPendingConfirmation,
  autoListenKey,
  cancelMicKey,
  onToggleStoreOpen,
  onNavigate,
  onRestockItem,
  onRunFastCommand,
  onProcessStockVoiceText,
  onProcessStockVoiceCapture,
  onShowToast,
}) => {
  const [hoveredDay, setHoveredDay] = useState<DailySalesPoint | null>(null);
  const [isListeningInline, setIsListeningInline] = useState(false);
  const [restockPromptTarget, setRestockPromptTarget] = useState<InventoryItem | 'all' | null>(null);
  const [restockPromptText, setRestockPromptText] = useState('');
  const [isRestockPromptBusy, setIsRestockPromptBusy] = useState(false);
  const [restockNeedsClarification, setRestockNeedsClarification] = useState(false);
  const ui = getUI(language);

  const avgTicket = todayBills > 0 ? todaySales / todayBills : 0;
  const profitMarginPct = todaySales > 0 ? ((todayProfit / todaySales) * 100).toFixed(1) : '0.0';
  const weeklyTotal = Math.round(weeklySales.reduce((acc, d) => acc + d.sales, 0) * 100) / 100;
  const maxWeeklySale = Math.max(...weeklySales.map((d) => d.sales), 0);
  const peakDay =
    weeklySales.length > 0
      ? weeklySales.reduce((best, d) => (d.sales > best.sales ? d : best), weeklySales[0])
      : null;

  const hasYesterdayBaseline = yesterdaySales > 0;
  const yesterdayPctDiff = hasYesterdayBaseline
    ? Math.round(((todaySales - yesterdaySales) / yesterdaySales) * 100)
    : 0;

  const lowStockItems = inventory
    .filter((item) => item.stock < item.reorderAt)
    .sort((a, b) => a.stock / Math.max(1, a.reorderAt) - b.stock / Math.max(1, b.reorderAt));

  const {
    isRecording: isRestockMicActive,
    isProcessing: isRestockAudioBusy,
    voiceInputStatus,
    voiceError: restockVoiceError,
    interimText: restockInterimText,
    audioLevel: restockAudioLevel,
    startRecording: startRestockMic,
    stopRecording: stopRestockMic,
    cancelRecording: cancelRestockMic,
  } = useVoiceRecorder({
    lang: voiceLang,
    onCaptureComplete: async (capture) => {
      const handled = await onProcessStockVoiceCapture(capture);
      if (handled === false) {
        setRestockNeedsClarification(true);
        if (capture.browserTranscript) {
          setRestockPromptText(capture.browserTranscript);
        }
        return;
      }
      setRestockNeedsClarification(false);
      setRestockPromptTarget(null);
    },
    onError: (msg) => onShowToast(msg, 'error'),
    autoSubmitOnListPhrase: true,
    confirmMode: hasPendingConfirmation,
    autoListenKey,
    cancelKey: cancelMicKey,
  });

  const buildQuickRestockPrompt = (item: InventoryItem) => {
    return getLocalizedQuickRestockPhrase(item, language);
  };

  const openQuickRestockVoicePrompt = (target: InventoryItem | 'all') => {
    setRestockNeedsClarification(false);
    setRestockPromptTarget(target);
    if (target === 'all') {
      const sampleItem = lowStockItems[0];
      setRestockPromptText(
        sampleItem
          ? getLocalizedQuickRestockPhrase(sampleItem, language)
          : inventory[0]
          ? getLocalizedQuickRestockPhrase(inventory[0], language)
          : '25 kg'
      );
    } else {
      setRestockPromptText(buildQuickRestockPrompt(target));
    }
  };

  const handleRunRestockPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockPromptText.trim() || isRestockPromptBusy || isRestockAudioBusy) return;
    setIsRestockPromptBusy(true);
    const handled = await onProcessStockVoiceText(restockPromptText.trim());
    setIsRestockPromptBusy(false);
    if (handled === false) {
      setRestockNeedsClarification(true);
      return;
    }
    setRestockNeedsClarification(false);
    setRestockPromptTarget(null);
  };

  const handleVoiceHeroTap = () => {
    setIsListeningInline(true);
    setTimeout(() => {
      setIsListeningInline(false);
      onNavigate('voice');
    }, 350);
  };

  const voiceStatusLabel =
    voiceInputStatus === 'listening'
      ? ui.voiceStatusListening
      : voiceInputStatus === 'processing'
      ? ui.voiceStatusProcessing
      : voiceInputStatus === 'error'
      ? ui.voiceStatusError
      : voiceInputStatus === 'stopped'
      ? ui.voiceStatusStopped
      : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Welcome + Low Stock Alert + Voice Hero + Ledger Metrics + Weekly Chart */}
      <div className="w-full flex flex-col gap-4">
        {/* Merchant Welcome Greeting & Status */}
        <section className="animate-fade-in-up flex flex-col gap-2 bg-white p-4 rounded-2xl shadow-sm border border-[#eceef0]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-full overflow-hidden flex-shrink-0 bg-[#ffdbcf] shadow-sm ring-2 ring-[#a43700]/20">
                <ProductImage
                  src={resolveProfileAvatar(profile.avatar)}
                  alt={profile.ownerName}
                  fallbackIcon="person"
                  className="w-full h-full rounded-full"
                  iconSize="text-[24px]"
                />
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[14px] text-[#5a4138] font-medium truncate">
                    {ui.greeting}
                  </span>
                  <span className="text-sm" aria-hidden="true">
                    🙏
                  </span>
                </div>
                <h1 className="text-[20px] font-bold text-[#191c1e] truncate">
                  {profile.ownerName}
                </h1>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleStoreOpen}
              className="flex flex-col items-end gap-1 flex-shrink-0 cursor-pointer group"
            >
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full shadow-xs transition-transform group-active:scale-95 ${
                  storeOpen
                    ? 'bg-[#95f8a7] text-[#00210a]'
                    : 'bg-[#ffdad6] text-[#93000a]'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    storeOpen ? 'bg-[#006b2f] animate-pulse' : 'bg-[#ba1a1a]'
                  }`}
                />
                <span className="text-[12px] font-bold whitespace-nowrap">
                  {storeOpen ? ui.storeOpen : ui.storeClosed}
                </span>
              </div>
              <span className="text-[11px] text-[#5a4138] font-medium whitespace-nowrap">
                {storeOpen ? ui.storeLiveNote : ui.storeClosedNote}
              </span>
            </button>
          </div>
        </section>

        {/* Prominent Top Low Stock Warning Banner (triggers whenever any item's stock < reorderAt) */}
        {lowStockItems.length > 0 && (
          <section
            role="alert"
            aria-label={ui.lowStockBadge}
            className="animate-fade-in-up rounded-2xl bg-[#fff0ee] border-2 border-[#ba1a1a] p-3.5 shadow-md flex flex-col gap-2.5"
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="relative w-10 h-10 rounded-full bg-[#ba1a1a] text-white flex items-center justify-center shrink-0 shadow-xs">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#ba1a1a] opacity-35" />
                  <span className="material-symbols-outlined text-[22px] relative z-10">
                    warning
                  </span>
                </div>
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#ba1a1a] text-white">
                      {ui.lowStockBadge}
                    </span>
                    <span className="text-[12px] font-extrabold text-[#93000a] tabular-nums">
                      {lowStockItems.length}{' '}
                      {lowStockItems.length === 1
                        ? ui.itemBelowReorderSingle
                        : ui.itemsBelowReorderPlural}
                    </span>
                  </div>
                  <p className="text-[12px] font-semibold text-[#5a1a1a] mt-1 leading-snug">
                    {ui.lowStockUrgentHint}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('stock')}
                className="text-[11px] font-bold text-[#93000a] underline shrink-0 cursor-pointer pt-0.5 whitespace-nowrap"
              >
                {ui.viewAll}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {lowStockItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openQuickRestockVoicePrompt(item)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#ba1a1a]/30 text-[11px] font-bold text-[#191c1e] hover:bg-[#ffdad6]/40 cursor-pointer tabular-nums max-w-full"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#ba1a1a] shrink-0" />
                  <span className="truncate max-w-[140px]">
                    {getItemDisplayName(item.id, item.kannadaName, item.englishName, language)}
                  </span>
                  <span className="text-[#ba1a1a] font-extrabold shrink-0">
                    {item.stock}/{item.reorderAt} {item.unit}
                  </span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => openQuickRestockVoicePrompt('all')}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#ba1a1a] hover:bg-[#93000a] text-white font-bold text-[13px] flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all cursor-pointer text-center"
            >
              <span className="material-symbols-outlined text-[20px] shrink-0">mic</span>
              <span>{ui.quickRestockTriggerBtn}</span>
            </button>
          </section>
        )}

        {/* Big Interactive Voice Assistant Hero Touch Bar */}
        <section
          className="animate-fade-in-up relative overflow-hidden rounded-2xl bg-[#a43700] text-white p-4 shadow-lg flex flex-col gap-3.5"
          style={{ animationDelay: '50ms' }}
        >
          <div className="absolute -right-8 -top-8 w-36 h-36 rounded-full bg-[#cd4700]/40 pointer-events-none blur-2xl" />
          <div className="absolute -left-6 -bottom-6 w-28 h-28 rounded-full bg-[#1e8642]/30 pointer-events-none blur-xl" />

          <div className="relative z-10 flex items-start justify-between gap-2">
            <div className="flex flex-col gap-0.5 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[#ffdbcf]">
                <span className="material-symbols-outlined text-[18px]">graphic_eq</span>
                <span className="text-[11px] font-bold uppercase tracking-wider">
                  {ui.voiceConsoleTag}
                </span>
              </div>
              <h2 className="text-[20px] font-bold text-white leading-tight">
                {ui.voiceHeroTitle}
              </h2>
              <p className="text-[13px] text-white/90 mt-0.5 leading-snug">
                {ui.voiceHeroDesc}
              </p>
            </div>
          </div>

          <div className="relative z-10 flex flex-col gap-2 bg-white/10 rounded-xl p-2 backdrop-blur-md border border-white/10">
            <button
              type="button"
              onClick={handleVoiceHeroTap}
              className={`group w-full min-h-[60px] flex items-center justify-between px-3.5 py-2 rounded-xl text-[#191c1e] shadow-md active:scale-[0.98] transition-all cursor-pointer ${
                isListeningInline ? 'bg-[#ffdbcf] ring-4 ring-white/40' : 'bg-white hover:bg-[#f7f9fb]'
              }`}
            >
              <div className="flex items-center gap-3 text-left min-w-0">
                <div className="relative flex items-center justify-center w-11 h-11 rounded-full bg-[#a43700] text-white flex-shrink-0 shadow-sm group-hover:scale-105 transition-transform">
                  <span className="mic-pulse-ring absolute inset-0 rounded-full bg-[#a43700] pointer-events-none" />
                  <span className="material-symbols-outlined text-[24px] relative z-10">mic</span>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[15px] font-bold text-[#a43700] truncate leading-snug">
                    {isListeningInline ? ui.openingVoice : ui.voiceHeroTap}
                  </span>
                  <span className="text-[11px] text-[#5a4138] truncate">
                    {ui.voiceExample}
                  </span>
                </div>
              </div>
              <span className="material-symbols-outlined text-[#a43700] text-[22px] flex-shrink-0 ml-1">
                sound_detection_loud_sound
              </span>
            </button>

            <button
              type="button"
              onClick={() => onRunFastCommand(ui.fastCommandText)}
              className="w-full flex items-center justify-center flex-wrap gap-1.5 py-1.5 px-2 rounded-lg hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
            >
              <span className="text-[11px] text-[#ffdbcf] uppercase font-bold tracking-wider">
                {ui.fastCommandLabel}
              </span>
              <span className="text-[13px] font-bold text-white">&quot;{ui.fastCommandText}&quot;</span>
            </button>
          </div>
        </section>

        {/* Today's Financial Pulse Metrics */}
        <section className="animate-fade-in-up flex flex-col gap-2.5" style={{ animationDelay: '100ms' }}>
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="material-symbols-outlined text-[#a43700] text-[20px]">payments</span>
              <h2 className="text-[17px] font-bold text-[#191c1e] truncate">
                {ui.todaysLedger}
              </h2>
            </div>
            <span className="text-[11px] text-[#5a4138] font-semibold shrink-0">
              {ui.realtimeBadge}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {/* Metric 1: Total Sales */}
            <button
              type="button"
              onClick={() =>
                onShowToast(
                  `${ui.salesLabel}: ₹${todaySales.toLocaleString('en-IN')} (${
                    hasYesterdayBaseline
                      ? `${yesterdayPctDiff >= 0 ? '+' : ''}${yesterdayPctDiff}% ${ui.vsYesterday}`
                      : ui.noYesterdayBaseline
                  })`
                )
              }
              className="text-left flex flex-col justify-between p-4 rounded-2xl bg-white shadow-sm border border-[#eceef0] gap-1.5 hover:-translate-y-0.5 hover:shadow-md transition-all cursor-pointer min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-[#5a4138] font-semibold truncate">
                  {ui.salesLabel}
                </span>
                <div className="w-9 h-9 rounded-full bg-[#ffdbcf] flex items-center justify-center text-[#a43700] shrink-0">
                  <span className="material-symbols-outlined text-[20px]">point_of_sale</span>
                </div>
              </div>
              <div className="my-1">
                <div className="text-[26px] font-extrabold text-[#191c1e] tracking-tight leading-none tabular-nums">
                  ₹ {todaySales.toLocaleString('en-IN')}
                </div>
                <span className="text-[12px] text-[#5a4138] font-medium mt-1 block tabular-nums">
                  ₹{todaySales.toLocaleString('en-IN')}.00 · {ui.grossLabel}
                </span>
              </div>
              <div
                className={`inline-flex items-center gap-1 pt-0.5 min-w-0 ${
                  hasYesterdayBaseline && yesterdayPctDiff < 0
                    ? 'text-[#ba1a1a]'
                    : hasYesterdayBaseline
                    ? 'text-[#006b2f]'
                    : 'text-[#5a4138]'
                }`}
              >
                <span className="material-symbols-outlined text-[17px] shrink-0">
                  {hasYesterdayBaseline
                    ? yesterdayPctDiff >= 0
                      ? 'trending_up'
                      : 'trending_down'
                    : 'schedule'}
                </span>
                {hasYesterdayBaseline ? (
                  <>
                    <span className="text-[13px] font-bold tabular-nums">
                      {yesterdayPctDiff >= 0 ? `+${yesterdayPctDiff}%` : `${yesterdayPctDiff}%`}
                    </span>
                    <span className="text-[12px] text-[#5a4138] truncate">{ui.vsYesterday}</span>
                  </>
                ) : (
                  <span className="text-[12px] font-medium truncate">{ui.noYesterdayBaseline}</span>
                )}
              </div>
            </button>

            {/* Metric 2: Today's Bills */}
            <button
              type="button"
              onClick={() =>
                onShowToast(
                  `${ui.billsLabel}: ${todayBills} ${ui.completedSlips} (₹${avgTicket.toFixed(0)} ${ui.avgTicketLabel})`
                )
              }
              className="text-left flex flex-col justify-between p-4 rounded-2xl bg-white shadow-sm border border-[#eceef0] gap-1.5 hover:-translate-y-0.5 hover:shadow-md transition-all cursor-pointer min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-[#5a4138] font-semibold truncate">
                  {ui.billsLabel}
                </span>
                <div className="w-9 h-9 rounded-full bg-[#d5e0f8] flex items-center justify-center text-[#545f73] shrink-0">
                  <span className="material-symbols-outlined text-[20px]">receipt_long</span>
                </div>
              </div>
              <div className="my-1">
                <div className="text-[26px] font-extrabold text-[#191c1e] tracking-tight leading-none tabular-nums">
                  {todayBills}
                </div>
                <span className="text-[12px] text-[#5a4138] font-medium mt-1 block truncate">
                  {ui.completedSlips}
                </span>
              </div>
              <div className="inline-flex items-center gap-1 text-[#5a4138] pt-0.5 tabular-nums min-w-0">
                <span className="material-symbols-outlined text-[17px] shrink-0">avg_pace</span>
                <span className="text-[13px] font-bold shrink-0">₹ {avgTicket.toFixed(0)}</span>
                <span className="text-[12px] truncate">{ui.avgTicketLabel}</span>
              </div>
            </button>

            {/* Metric 3: Profit Margin */}
            <button
              type="button"
              onClick={() =>
                onShowToast(
                  `${ui.profitLabel}: ₹${todayProfit.toLocaleString('en-IN')} (${profitMarginPct}% ${ui.marginSuffix})`
                )
              }
              className="text-left flex flex-col justify-between p-4 rounded-2xl bg-white shadow-sm border border-[#eceef0] gap-1.5 hover:-translate-y-0.5 hover:shadow-md transition-all cursor-pointer min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-[#5a4138] font-semibold truncate">
                  {ui.profitLabel}
                </span>
                <div className="w-9 h-9 rounded-full bg-[#95f8a7] flex items-center justify-center text-[#006b2f] shrink-0">
                  <span className="material-symbols-outlined text-[20px]">price_check</span>
                </div>
              </div>
              <div className="my-1">
                <div className="text-[26px] font-extrabold text-[#006b2f] tracking-tight leading-none tabular-nums">
                  ₹ {todayProfit.toLocaleString('en-IN')}
                </div>
                <span className="text-[12px] text-[#5a4138] font-medium mt-1 block tabular-nums truncate">
                  {ui.estimatedMarginPrefix} {profitMarginPct}% {ui.marginSuffix}
                </span>
              </div>
              <div className="inline-flex items-center gap-1 text-[#006b2f] pt-0.5 min-w-0">
                <span className="material-symbols-outlined text-[17px] shrink-0">verified</span>
                <span className="text-[13px] font-semibold truncate">{ui.cashVerified}</span>
              </div>
            </button>
          </div>
        </section>

        {/* Weekly Revenue & Sales Trajectory Chart (Mon - Sun) */}
        <section
          className="animate-fade-in-up flex flex-col gap-3 bg-white p-4 rounded-2xl shadow-sm border border-[#eceef0]"
          style={{ animationDelay: '150ms' }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col min-w-0">
              <h2 className="text-[17px] font-bold text-[#191c1e] truncate">
                {ui.weeklySales}
              </h2>
              <span className="text-[12px] text-[#5a4138] leading-snug">
                {hoveredDay
                  ? `${getFullDayLabel(hoveredDay.dayKey, language)}${
                      hoveredDay.shortDateLabel ? ` (${hoveredDay.shortDateLabel})` : ''
                    } — ₹${hoveredDay.sales.toLocaleString('en-IN')}`
                  : ui.past7DaysMonSun}
              </span>
            </div>
            <div className="text-right shrink-0">
              <span className="text-[20px] font-extrabold text-[#a43700] tabular-nums">
                ₹{weeklyTotal.toLocaleString('en-IN')}
              </span>
              <span className="block text-[11px] text-[#006b2f] font-bold">
                {peakDay && maxWeeklySale > 0
                  ? `${ui.dayPeakBadge} ${getDayLabel(peakDay.dayKey, language, false)} (₹${peakDay.sales.toLocaleString('en-IN')})`
                  : ui.noSalesRecorded}
              </span>
            </div>
          </div>

          <div className="w-full pt-3 relative">
            <div className="grid grid-cols-7 items-end gap-1 sm:gap-2 h-40">
              {weeklySales.map((day, idx) => {
                const heightPct =
                  day.sales <= 0 || maxWeeklySale <= 0
                    ? 4
                    : Math.max(10, Math.round((day.sales / maxWeeklySale) * 100));
                const isToday = Boolean(day.isToday);
                const isPeak = maxWeeklySale > 0 && day.sales === maxWeeklySale;
                const dayNameLabel = getDayLabel(day.dayKey, language, isToday);
                return (
                  <button
                    key={day.dateKey || day.dayKey}
                    type="button"
                    onMouseEnter={() => setHoveredDay(day)}
                    onMouseLeave={() => setHoveredDay(null)}
                    onClick={() => {
                      setHoveredDay(day);
                      onShowToast(
                        `${getFullDayLabel(day.dayKey, language)}${
                          day.shortDateLabel ? ` (${day.shortDateLabel})` : ''
                        }: ₹${day.sales.toLocaleString('en-IN')}`
                      );
                    }}
                    className="flex flex-col items-center gap-1 h-full justify-end cursor-pointer group min-w-0"
                  >
                    <span
                      className={`text-[10px] font-bold tabular-nums transition-colors whitespace-nowrap ${
                        day.sales <= 0
                          ? 'text-[#5a4138]/55'
                          : isToday || isPeak
                          ? 'text-[#a43700]'
                          : 'text-[#5a4138] group-hover:text-[#a43700]'
                      }`}
                    >
                      {formatCompactRupee(day.sales)}
                    </span>
                    <div
                      className={`bar-anim w-full max-w-[30px] rounded-t-lg transition-all ${
                        day.sales <= 0
                          ? 'bg-[#eceef0]'
                          : isToday
                          ? 'bg-[#a43700] shadow-md ring-2 ring-[#a43700]/25'
                          : isPeak
                          ? 'bg-[#ffb59a] group-hover:bg-[#a43700]'
                          : 'bg-[#d8e3fb] group-hover:bg-[#ffb59a]'
                      }`}
                      style={{ height: `${heightPct}%`, animationDelay: `${idx * 55}ms` }}
                    />
                    <span
                      className={`text-[11px] leading-tight transition-colors truncate max-w-full ${
                        isToday
                          ? 'text-[#a43700] font-extrabold'
                          : isPeak
                          ? 'text-[#191c1e] font-bold'
                          : 'text-[#191c1e] font-semibold group-hover:text-[#a43700]'
                      }`}
                    >
                      {dayNameLabel}
                    </span>
                    {day.shortDateLabel && (
                      <span className="text-[9px] leading-none text-[#545f73] tabular-nums whitespace-nowrap">
                        {day.shortDateLabel}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Urgent Low Stock + Quick Shop Actions */}
      <div className="w-full flex flex-col gap-4">
        {/* Urgent Inventory Low Stock Alert Card */}
        <section
          className="animate-fade-in-up flex flex-col gap-3 bg-white p-4 rounded-2xl shadow-sm border border-[#eceef0]"
          style={{ animationDelay: '200ms' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#ffdad6] text-[#ba1a1a] flex items-center justify-center flex-shrink-0">
                <span className="material-symbols-outlined text-[22px]">warning</span>
              </div>
              <div className="flex flex-col min-w-0">
                <h2 className="text-[18px] font-bold text-[#191c1e] truncate">
                  {ui.lowStockTitle}
                </h2>
                <span className="text-[12px] text-[#ba1a1a] font-bold">
                  {lowStockItems.length}{' '}
                  {lowStockItems.length === 1
                    ? ui.itemNeedUrgentSingle
                    : ui.itemsNeedUrgentPlural}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="px-3 py-1.5 bg-[#e6e8ea] hover:bg-[#d8dadc] rounded-lg text-[12px] font-bold text-[#5a4138] hover:text-[#191c1e] active:scale-95 transition-all cursor-pointer shrink-0"
            >
              {ui.viewAll}
            </button>
          </div>

          {lowStockItems.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#95f8a7]/30 text-[#005323] text-sm font-semibold flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px]">check_circle</span>
              <span>{ui.allStockHealthy}</span>
            </div>
          ) : (
            <div className="flex flex-col gap-3 mt-1 max-h-[480px] overflow-y-auto pr-0.5">
              {lowStockItems.map((item, idx) => {
                const days = item.trackingDays || 7;
                const sold = item.soldInPeriod ?? 0;
                const dailyAvg = days > 0 && sold > 0 ? sold / days : 0;
                const daysLeft =
                  dailyAvg > 0 ? Math.max(0, Math.round(item.stock / dailyAvg)) : null;
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 p-3.5 rounded-xl bg-[#ffdad6]/25 border border-[#ba1a1a]/15"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ProductImage
                        src={item.image}
                        alt={item.englishName}
                        fallbackIcon="inventory_2"
                        className="w-14 h-14 rounded-lg shadow-xs shrink-0"
                      />
                      <div className="flex flex-col min-w-0 flex-1">
                        <h3 className="text-[16px] font-bold text-[#191c1e] truncate">
                          {getItemDisplayName(item.id, item.kannadaName, item.englishName, language)}
                        </h3>
                        <span className="text-[12px] text-[#5a4138] truncate">
                          {item.englishName}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-[#ba1a1a] text-white font-bold tabular-nums">
                            {ui.remainingLabel} {item.stock} {item.unit}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-white text-[#93000a] border border-[#ba1a1a]/25 font-bold tabular-nums">
                            {ui.reorderLimitShort}: {item.reorderAt} {item.unit}
                          </span>
                          {sold > 0 && (
                            <span className="text-[11px] font-semibold text-[#802a00] tabular-nums">
                              {ui.usedLabel} {sold} {item.unit} / {days}d
                              {daysLeft !== null ? ` · ~${daysLeft}${ui.daysLeftShort}` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openQuickRestockVoicePrompt(item)}
                        className={`flex-1 min-h-[44px] px-3 py-2 rounded-xl font-bold text-[13px] flex items-center justify-center gap-1.5 shadow-xs active:scale-[0.98] transition-all cursor-pointer ${
                          idx === 0
                            ? 'bg-[#ba1a1a] hover:bg-[#93000a] text-white'
                            : 'bg-[#a43700] hover:bg-[#cd4700] text-white'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[18px] shrink-0">mic</span>
                        <span className="truncate">{ui.voiceRestockBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRestockItem(item.id, item.quickRestockAmount)}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#e6e8ea] hover:bg-[#d8dadc] text-[#191c1e] font-bold text-[13px] flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer shrink-0 tabular-nums"
                      >
                        <span className="material-symbols-outlined text-[18px]">
                          add_shopping_cart
                        </span>
                        <span>
                          +{item.quickRestockAmount} {item.unit}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Big Touch Targets & Quick Store Actions */}
        <section className="animate-fade-in-up flex flex-col gap-3" style={{ animationDelay: '250ms' }}>
          <h2 className="text-[18px] font-bold text-[#191c1e] px-1">
            {ui.quickActions}
          </h2>
          <div className="grid grid-cols-1 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="group min-h-[58px] w-full p-4 rounded-2xl bg-[#a43700] hover:bg-[#cd4700] text-white flex items-center justify-between shadow-md active:scale-[0.98] transition-all text-left cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[#cd4700] flex items-center justify-center flex-shrink-0 text-white">
                  <span className="material-symbols-outlined text-[22px]">
                    shopping_cart_checkout
                  </span>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[16px] font-bold leading-tight truncate">
                    {ui.newVoiceBill}
                  </span>
                  <span className="text-[12px] text-white/90 truncate font-medium">
                    {ui.actionNewBillSub}
                  </span>
                </div>
              </div>
              <span className="material-symbols-outlined text-[22px] group-hover:translate-x-1 transition-transform shrink-0">
                arrow_forward
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="group min-h-[58px] w-full p-4 rounded-2xl bg-white hover:bg-[#f2f4f6] text-[#191c1e] flex items-center justify-between shadow-sm border border-[#eceef0] active:scale-[0.98] transition-all text-left cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[#d5e0f8] flex items-center justify-center flex-shrink-0 text-[#545f73]">
                  <span className="material-symbols-outlined text-[22px]">inventory_2</span>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[16px] font-bold leading-tight truncate">
                    {ui.checkStock}
                  </span>
                  <span className="text-[12px] text-[#5a4138] truncate">
                    {ui.actionCheckStockSub}
                  </span>
                </div>
              </div>
              <span className="material-symbols-outlined text-[22px] text-[#5a4138] group-hover:translate-x-1 group-hover:text-[#a43700] transition-all shrink-0">
                arrow_forward
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="group min-h-[58px] w-full p-4 rounded-2xl bg-white hover:bg-[#f2f4f6] text-[#191c1e] flex items-center justify-between shadow-sm border border-[#eceef0] active:scale-[0.98] transition-all text-left cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[#95f8a7] flex items-center justify-center flex-shrink-0 text-[#006b2f]">
                  <span className="material-symbols-outlined text-[22px]">menu_book</span>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[16px] font-bold leading-tight truncate">
                    {ui.viewReports}
                  </span>
                  <span className="text-[12px] text-[#5a4138] truncate">
                    {ui.actionViewReportsSub}
                  </span>
                </div>
              </div>
              <span className="material-symbols-outlined text-[22px] text-[#5a4138] group-hover:translate-x-1 group-hover:text-[#a43700] transition-all shrink-0">
                arrow_forward
              </span>
            </button>
          </div>
        </section>
      </div>

      {/* Quick Restock Voice Prompt Bottom Sheet */}
      {restockPromptTarget && (
        <div className="fixed inset-0 z-50 bg-[#2d3133]/65 backdrop-blur-sm flex items-end justify-center p-0 sm:pb-6">
          <div className="bg-white w-full max-w-[460px] rounded-t-3xl sm:rounded-3xl p-5 flex flex-col gap-3.5 shadow-2xl border-t-4 border-[#ba1a1a]">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[#ffdad6] text-[#ba1a1a] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[22px]">
                    {isRestockMicActive ? 'graphic_eq' : 'mic'}
                  </span>
                </div>
                <div className="flex flex-col min-w-0">
                  <h3 className="text-[16px] font-extrabold text-[#191c1e] truncate">
                    {ui.quickRestockTitle}
                  </h3>
                  <span className="text-[11px] font-semibold text-[#ba1a1a] truncate tabular-nums">
                    {restockPromptTarget === 'all'
                      ? `${lowStockItems.length} ${ui.quickRestockLowReady}`
                      : `${getItemDisplayName(
                          restockPromptTarget.id,
                          restockPromptTarget.kannadaName,
                          restockPromptTarget.englishName,
                          language
                        )} · ${restockPromptTarget.stock}/${restockPromptTarget.reorderAt} ${
                          restockPromptTarget.unit
                        } ${ui.leftShort}`}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {voiceStatusLabel && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      voiceInputStatus === 'error'
                        ? 'bg-[#ffdad6] text-[#93000a]'
                        : voiceInputStatus === 'listening'
                        ? 'bg-[#95f8a7] text-[#00210a]'
                        : 'bg-[#e6e8ea] text-[#545f73]'
                    }`}
                  >
                    {voiceStatusLabel}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    cancelRestockMic();
                    setRestockNeedsClarification(false);
                    setRestockPromptTarget(null);
                  }}
                  aria-label={ui.closeLabel}
                  className="w-9 h-9 rounded-full bg-[#f2f4f6] flex items-center justify-center cursor-pointer shrink-0"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>
            </div>

            <VoiceOutputBar
              speakerEnabled={speakerEnabled}
              onToggleSpeaker={onToggleSpeaker}
              speechSpeed={speechSpeed}
              onChangeSpeechSpeed={onChangeSpeechSpeed}
              isSpeaking={isSpeaking}
              voiceStatus={voiceStatus}
              speechError={speechError}
              compact
            />

            {(restockNeedsClarification || restockVoiceError) && (
              <div
                role="status"
                className="rounded-xl bg-[#fff0ee] border border-[#ba1a1a]/40 px-3 py-2 text-[12px] font-semibold text-[#93000a] flex items-start gap-2"
              >
                <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5">info</span>
                <span>{restockVoiceError || ui.quickRestockMissingHint}</span>
              </div>
            )}

            {isRestockMicActive ? (
              <div className="bg-[#fffaf7] border-2 border-[#ba1a1a] rounded-2xl p-3.5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#ba1a1a]">
                    {ui.listeningSpeakRestock}
                  </span>
                  <div className="flex items-end gap-1 h-4 shrink-0">
                    {[0.5, 1.0, 0.7, 0.9].map((mult, idx) => (
                      <span
                        key={idx}
                        className="w-1 bg-[#ba1a1a] rounded-full transition-all duration-75"
                        style={{
                          height: `${Math.max(
                            4,
                            Math.round(16 * Math.min(1, restockAudioLevel * mult + 0.25))
                          )}px`,
                        }}
                      />
                    ))}
                  </div>
                </div>
                <div className="bg-white rounded-xl p-2.5 border border-[#e3bfb2] text-sm font-semibold text-[#191c1e] min-h-[44px]">
                  {restockInterimText ? (
                    `“${restockInterimText}”`
                  ) : (
                    <span className="text-[#5a4138]/70 italic font-normal">
                      {ui.quickRestockExamplePrefix} &quot;{restockPromptText}&quot;
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={stopRestockMic}
                    className="flex-1 h-11 rounded-xl bg-[#006b2f] hover:bg-[#1e8642] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">check_circle</span>
                    <span>{ui.addStraightToStock}</span>
                  </button>
                  <button
                    type="button"
                    onClick={cancelRestockMic}
                    className="h-11 px-3 rounded-xl bg-white text-[#ba1a1a] font-bold text-xs border border-[#ffdad6] cursor-pointer"
                  >
                    {ui.cancelBtn}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setRestockNeedsClarification(false);
                    startRestockMic();
                  }}
                  disabled={isRestockPromptBusy || isRestockAudioBusy}
                  className="w-full h-12 rounded-2xl bg-[#ba1a1a] hover:bg-[#93000a] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer active:scale-[0.98]"
                >
                  <span className="material-symbols-outlined text-[22px]">mic</span>
                  <span>
                    {isRestockAudioBusy ? ui.addingStockWait : ui.tapMicToSpeakRestock}
                  </span>
                </button>

                <form onSubmit={handleRunRestockPrompt} className="flex flex-col gap-2">
                  <label className="text-[11px] font-bold text-[#5a4138]">
                    {ui.suggestedPromptLabel}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={restockPromptText}
                      onChange={(e) => {
                        setRestockNeedsClarification(false);
                        setRestockPromptText(e.target.value);
                      }}
                      className="flex-1 bg-[#f7f9fb] border border-[#e0e3e5] rounded-xl px-3 py-2.5 text-sm font-semibold text-[#191c1e] focus:outline-none focus:border-[#006b2f] min-w-0"
                    />
                    <button
                      type="submit"
                      disabled={
                        !restockPromptText.trim() || isRestockPromptBusy || isRestockAudioBusy
                      }
                      className="h-10 px-4 rounded-xl bg-[#006b2f] hover:bg-[#1e8642] disabled:opacity-40 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      {isRestockPromptBusy ? ui.addingStockWait : ui.runPromptBtn}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#5a4138] font-medium">
                    {ui.quickRestockConfirmNotice}
                  </p>
                </form>

                {lowStockItems.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                    {lowStockItems.map((item) => {
                      const chipPrompt = buildQuickRestockPrompt(item);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setRestockNeedsClarification(false);
                            setRestockPromptText(chipPrompt);
                          }}
                          className="px-2.5 py-1 rounded-full bg-[#f2f4f6] hover:bg-[#ffdad6]/60 text-[11px] font-semibold text-[#191c1e] border border-[#e0e3e5] shrink-0 cursor-pointer"
                        >
                          {chipPrompt}
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
