import React, { useState } from 'react';
import { AppLanguage, InventoryItem, ItemCategory, VoiceLangCode } from '../types';
import { getItemDisplayName, getUI } from '../utils/i18n';
import { SpeechSpeed, VoiceMatchStatus } from '../utils/speechEngine';
import { useVoiceRecorder, VoiceCaptureOutput } from '../utils/useVoiceRecorder';
import { ProductImage } from './ProductImage';
import { VoiceOutputBar } from './VoiceOutputBar';

interface StockUpdateSummary {
  timestamp: string;
  items: {
    name: string;
    added: number;
    unit: string;
    prevStock: number;
    newBalance: number;
  }[];
}

interface StockManagementViewProps {
  inventory: InventoryItem[];
  language: AppLanguage;
  voiceLang: VoiceLangCode;
  lastTranscript: string;
  lastReply: string;
  lastStockUpdate?: StockUpdateSummary | null;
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
  onRestockItem: (itemId: string, amount: number) => void;
  onAdjustStock: (itemId: string, delta: number) => void;
  onUpdatePrice: (
    itemId: string,
    sellingPrice: number,
    costPrice: number | null,
    source?: 'Voice Update' | 'Manual Edit' | 'Weekly Market'
  ) => void;
  onUpdateReorderAt: (itemId: string, reorderAt: number) => void;
  onAddNewItem: (item: Omit<InventoryItem, 'id' | 'history' | 'aliases'>) => void;
  onNavigateVoice: () => void;
  onShowToast: (msg: string, variant?: 'default' | 'error' | 'success') => void;
}

type StockFilter = 'all' | 'out' | 'low' | ItemCategory;

const RATE_VOICE_PRESETS = [
  'How much rice stock is available?',
  'How much rice sold today?',
  'Which items are out of stock?',
  '20 kg ragi stock',
];

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const StockManagementView: React.FC<StockManagementViewProps> = ({
  inventory,
  language,
  voiceLang,
  lastTranscript,
  lastReply,
  lastStockUpdate,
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
  onRestockItem,
  onAdjustStock,
  onUpdatePrice,
  onUpdateReorderAt,
  onAddNewItem,
  onNavigateVoice,
  onShowToast,
}) => {
  const ui = getUI(language);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<StockFilter>('all');
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [editSellPrice, setEditSellPrice] = useState('');
  const [editCostPrice, setEditCostPrice] = useState('');
  const [editReorderAt, setEditReorderAt] = useState('');
  const [inlineThresholdId, setInlineThresholdId] = useState<string | null>(null);
  const [inlineThresholdVal, setInlineThresholdVal] = useState('');
  const [historyItem, setHistoryItem] = useState<InventoryItem | null>(null);
  const [historyTab, setHistoryTab] = useState<'rate' | 'stock'>('rate');
  const [showAddModal, setShowAddModal] = useState(false);
  const [voiceRateText, setVoiceRateText] = useState('');
  const [isTextProcessing, setIsTextProcessing] = useState(false);
  const [newItemForm, setNewItemForm] = useState({
    kannadaName: '',
    englishName: '',
    shortKannadaTag: '',
    category: 'grains' as ItemCategory,
    unit: 'kg' as 'kg' | 'pkt' | 'ltr',
    sellingPrice: '',
    costPrice: '',
    stock: '',
    reorderAt: '10',
  });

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

  const isVoiceBusy = isTextProcessing || isAudioProcessing;

  const outOfStockCount = inventory.filter((i) => i.stock <= 0).length;
  const lowItemsCount = inventory.filter((i) => i.stock < i.reorderAt).length;

  const findDuplicateInInventory = (eng: string, kn: string): InventoryItem | null => {
    const cleanEng = eng.trim().toLowerCase();
    const cleanKn = kn.trim().toLowerCase();
    if (!cleanEng && !cleanKn) return null;
    for (const item of inventory) {
      const candidates = [
        item.englishName.toLowerCase(),
        item.kannadaName.toLowerCase(),
        item.shortKannadaTag.toLowerCase(),
        ...item.aliases.map((a) => a.toLowerCase()),
      ];
      if (
        (cleanEng.length >= 2 && candidates.some((c) => c === cleanEng || c.includes(cleanEng) || (c.length >= 3 && cleanEng.includes(c)))) ||
        (cleanKn.length >= 2 && candidates.some((c) => c === cleanKn || c.includes(cleanKn)))
      ) {
        return item;
      }
    }
    return null;
  };

  const duplicateMatch = findDuplicateInInventory(newItemForm.englishName, newItemForm.kannadaName);

  // Compute stock depletion insights (which items are running low / how much used in X days)
  const depletionItems = inventory
    .map((item) => {
      const days = item.trackingDays || 7;
      const sold = item.soldInPeriod ?? 0;
      const dailyAvg = days > 0 && sold > 0 ? sold / days : 0;
      const daysLeft = dailyAvg > 0 ? Math.max(0, Math.round(item.stock / dailyAvg)) : null;
      return { item, days, sold, dailyAvg, daysLeft };
    })
    .filter((entry) => entry.sold > 0 && (entry.daysLeft !== null ? entry.daysLeft <= 6 : entry.item.stock < entry.item.reorderAt))
    .sort((a, b) => (a.daysLeft ?? 99) - (b.daysLeft ?? 99))
    .slice(0, 3);

  const filteredItems = inventory.filter((item) => {
    const matchesSearch =
      !search.trim() ||
      item.kannadaName.toLowerCase().includes(search.toLowerCase()) ||
      item.englishName.toLowerCase().includes(search.toLowerCase()) ||
      item.aliases.some((a) => a.toLowerCase().includes(search.toLowerCase()));

    if (!matchesSearch) return false;
    if (activeFilter === 'all') return true;
    if (activeFilter === 'out') return item.stock <= 0;
    if (activeFilter === 'low') return item.stock < item.reorderAt;
    return item.category === activeFilter;
  });

  const openPriceEditor = (item: InventoryItem) => {
    setEditingItem(item);
    setEditSellPrice(String(item.sellingPrice));
    setEditCostPrice(item.costPrice !== null ? String(item.costPrice) : '');
    setEditReorderAt(String(item.reorderAt));
  };

  const openInlineThresholdEditor = (item: InventoryItem) => {
    setInlineThresholdId(item.id);
    setInlineThresholdVal(String(item.reorderAt));
  };

  const handleSaveInlineThreshold = (itemId: string) => {
    const parsed = parseFloat(inlineThresholdVal);
    if (Number.isNaN(parsed) || parsed < 0) {
      onShowToast('ಸರಿಯಾದ ಮರು-ಆರ್ಡರ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ (Enter valid threshold ≥ 0)', 'error');
      return;
    }
    onUpdateReorderAt(itemId, parsed);
    setInlineThresholdId(null);
  };

  const openHistory = (item: InventoryItem, tab: 'rate' | 'stock') => {
    setHistoryItem(item);
    setHistoryTab(tab);
  };

  const handleSavePrice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    const sp = parseFloat(editSellPrice);
    const cp = editCostPrice.trim() ? parseFloat(editCostPrice) : null;
    const ra = parseFloat(editReorderAt);
    if (Number.isNaN(sp) || sp <= 0) {
      onShowToast('ಸರಿಯಾದ ಮಾರಾಟ ಬೆಲೆ ನಮೂದಿಸಿ (Enter valid price)', 'error');
      return;
    }
    if (Number.isNaN(ra) || ra < 0) {
      onShowToast('ಸರಿಯಾದ ಮರು-ಆರ್ಡರ್ ಮಿತಿ ನಮೂದಿಸಿ (Enter valid reorder threshold)', 'error');
      return;
    }
    onUpdatePrice(
      editingItem.id,
      sp,
      cp !== null && !Number.isNaN(cp) ? cp : null,
      'Manual Edit'
    );
    if (ra !== editingItem.reorderAt) {
      onUpdateReorderAt(editingItem.id, ra);
    }
    setEditingItem(null);
  };

  const resetNewItemModal = () => {
    setShowAddModal(false);
    setNewItemForm({
      kannadaName: '',
      englishName: '',
      shortKannadaTag: '',
      category: 'grains',
      unit: 'kg',
      sellingPrice: '',
      costPrice: '',
      stock: '',
      reorderAt: '10',
    });
  };

  const handleCreateItem = (e: React.FormEvent) => {
    e.preventDefault();
    const sp = parseFloat(newItemForm.sellingPrice);
    const cp = newItemForm.costPrice.trim() ? parseFloat(newItemForm.costPrice) : null;
    const st = parseFloat(newItemForm.stock);
    const ra = parseFloat(newItemForm.reorderAt) || 10;

    if (duplicateMatch) {
      const addQty = !Number.isNaN(st) && st > 0 ? st : 0;
      if (addQty > 0) {
        onRestockItem(duplicateMatch.id, addQty);
        resetNewItemModal();
      } else {
        onShowToast(
          `${duplicateMatch.englishName} already exists in stock (${duplicateMatch.stock} ${duplicateMatch.unit}). Enter quantity to add instead.`,
          'error'
        );
      }
      return;
    }

    if (!newItemForm.englishName.trim() || Number.isNaN(sp) || sp <= 0 || Number.isNaN(st) || st < 0) {
      onShowToast('ದಯವಿಟ್ಟು ಹೆಸರು, ಬೆಲೆ ಮತ್ತು ದಾಸ್ತಾನು ನಮೂದಿಸಿ', 'error');
      return;
    }

    onAddNewItem({
      kannadaName: newItemForm.kannadaName.trim() || newItemForm.englishName.trim(),
      englishName: newItemForm.englishName.trim(),
      shortKannadaTag: newItemForm.shortKannadaTag.trim() || newItemForm.englishName.split(' ')[0],
      category: newItemForm.category,
      unit: newItemForm.unit,
      sellingPrice: sp,
      costPrice: cp !== null && !Number.isNaN(cp) ? cp : null,
      stock: Math.max(0, st),
      openingStock: Math.max(0, st),
      receivedToday: 0,
      soldToday: 0,
      maxCapacity: Math.max(50, st * 2),
      reorderAt: Math.max(0, ra),
      quickRestockAmount: 10,
      quickRestockLabel: `+ 10 ${newItemForm.unit} ಸೇರಿಸಿ`,
      image: '',
    });
    resetNewItemModal();
  };

  const handleVoiceRateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voiceRateText.trim() || isVoiceBusy) return;
    const cmd = voiceRateText.trim();
    setVoiceRateText('');
    setIsTextProcessing(true);
    await onProcessVoiceText(cmd);
    setIsTextProcessing(false);
  };

  const filters: { id: StockFilter; label: string; isLow?: boolean }[] = [
    { id: 'all', label: `${ui.allFilter} (${inventory.length})` },
    { id: 'out', label: `Out of Stock (${outOfStockCount})`, isLow: true },
    { id: 'low', label: `${ui.lowFilter} (${lowItemsCount})`, isLow: true },
    { id: 'grains', label: ui.grainsFilter },
    { id: 'oils', label: ui.oilsFilter },
    { id: 'spices', label: ui.spicesFilter },
    { id: 'daily', label: ui.dailyFilter },
  ];

  // Keep modal item synced with live inventory updates
  const liveHistoryItem = historyItem
    ? inventory.find((i) => i.id === historyItem.id) ?? historyItem
    : null;

  return (
    <div className="flex flex-col gap-3.5">
      {/* 1. Status & Quick Summary Banner */}
      <section className="bg-white rounded-2xl p-4 shadow-sm border border-[#eceef0] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-full bg-[#ffdbcf] flex items-center justify-center text-[#a43700] flex-shrink-0">
            <span className="material-symbols-outlined text-[26px]">inventory</span>
          </div>
          <div className="flex flex-col min-w-0">
            <h1 className="text-[19px] font-bold text-[#191c1e] truncate">
              {ui.stockTitle}
            </h1>
            <span className="text-[12px] font-semibold text-[#5a4138] truncate">
              Daily Rates (per kg/pkt) &amp; Stock Usage
            </span>
          </div>
        </div>
        <div className="flex flex-col items-end flex-shrink-0 bg-[#ffdad6]/70 px-3 py-1.5 rounded-xl">
          <span className="text-[13px] text-[#ba1a1a] font-bold tabular-nums">
            {outOfStockCount > 0 ? `${outOfStockCount} Out · ` : ''}
            {lowItemsCount} Low
          </span>
          <span className="text-[11px] text-[#5a4138] font-medium tabular-nums">
            {inventory.length} Items
          </span>
        </div>
      </section>

      {/* 2. Stock Depletion & Replenishment Insight Card ("ಇಷ್ಟು ದಿನದಲ್ಲಿ ಇಷ್ಟು ಖಾಲಿ ಆಗಿದೆ") */}
      {depletionItems.length > 0 && (
        <section className="bg-[#fff8f5] rounded-2xl p-3.5 shadow-xs border border-[#ffdbcf] flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="material-symbols-outlined text-[20px] text-[#a43700] shrink-0">
                trending_down
              </span>
              <div className="flex flex-col min-w-0">
                <h2 className="text-[14px] font-extrabold text-[#380d00] truncate">
                  ಇಷ್ಟು ದಿನದಲ್ಲಿ ಖಾಲಿಯಾದ ಸ್ಟಾಕ್ · Restock Now
                </h2>
                <span className="text-[11px] text-[#802a00]">
                  Based on recent consumption per day
                </span>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-[#ffdad6] text-[#93000a] text-[10px] font-extrabold shrink-0">
              {depletionItems.length} Urgent
            </span>
          </div>

          <div className="flex flex-col gap-2">
            {depletionItems.map(({ item, days, sold, daysLeft }) => (
              <div
                key={item.id}
                className="bg-white rounded-xl p-2.5 border border-[#eceef0] flex items-center justify-between gap-2"
              >
                <div className="flex flex-col min-w-0">
                  <span className="text-[13px] font-bold text-[#191c1e] truncate">
                    {getItemDisplayName(item.id, item.kannadaName, item.englishName, language)}
                  </span>
                  <span className="text-[11px] text-[#5a4138] tabular-nums">
                    {days} ದಿನದಲ್ಲಿ <strong>{sold} {item.unit}</strong> ಖಾಲಿ · ಬಾಕಿ:{' '}
                    <strong>{item.stock} {item.unit}</strong>
                    {daysLeft !== null && (
                      <span className="text-[#ba1a1a] font-bold"> (~{daysLeft}d left)</span>
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onRestockItem(item.id, item.quickRestockAmount)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#a43700] hover:bg-[#cd4700] text-white text-[11px] font-bold shrink-0 cursor-pointer active:scale-95"
                >
                  + {item.quickRestockAmount} {item.unit}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. Voice Straight-to-Stock & Daily Rate Updater Console */}
      <section
        className={`w-full rounded-2xl shadow-sm p-3.5 flex flex-col gap-2.5 transition-all ${
          isRecording
            ? 'bg-[#fffaf7] border-2 border-[#a43700] ring-4 ring-[#ffdbcf]/60'
            : 'bg-white border border-[#eceef0]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`p-1.5 rounded-lg shrink-0 ${
                isRecording ? 'bg-[#ba1a1a] text-white animate-pulse' : 'bg-[#95f8a7]/70 text-[#005323]'
              }`}
            >
              <span className="material-symbols-outlined text-[19px]">
                {isRecording ? 'graphic_eq' : 'inventory_2'}
              </span>
            </span>
            <div className="flex flex-col min-w-0">
              <h2 className="text-[15px] font-bold text-[#191c1e] truncate">
                ಧ್ವನಿ ಮೂಲಕ ಸ್ಟಾಕ್ &amp; ದರ ಸೇರಿಸಿ · Voice Stock
              </h2>
              <span className="text-[11px] text-[#5a4138] truncate">
                Say &quot;25 kg rice&quot;, &quot;12 pkt oil&quot; or &quot;Rice rate 58&quot; — adds straight to stock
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
              <span className="px-2 py-0.5 rounded-full bg-[#ffdad6] text-[#93000a] text-[11px] font-extrabold tabular-nums shrink-0">
                ● {formatTimer(elapsedSeconds)}
              </span>
            )}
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
          onReplayLast={onReplayLast}
          compact
        />

        {voiceError && (
          <div
            role="alert"
            className="bg-[#ffdad6]/70 border border-[#ba1a1a]/30 rounded-xl px-3 py-2 flex items-center gap-2 text-[11px] font-semibold text-[#93000a]"
          >
            <span className="material-symbols-outlined text-[16px] shrink-0">mic_off</span>
            <span>{voiceError}</span>
          </div>
        )}

        {isRecording ? (
          <div className="flex flex-col gap-2 bg-[#f2f4f6] p-2.5 rounded-xl">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#ba1a1a]">
                ಕೇಳಿಸುತ್ತಿದೆ... ಎಷ್ಟು kg/pkt ಸ್ಟಾಕ್ ಸೇರಿಸಬೇಕು ಹೇಳಿ
              </span>
              <div className="flex items-end gap-1 h-4">
                {[0.5, 1.0, 0.7, 0.9].map((mult, idx) => (
                  <span
                    key={idx}
                    className="w-1 bg-[#a43700] rounded-full transition-all duration-75"
                    style={{
                      height: `${Math.max(4, Math.round(16 * Math.min(1, audioLevel * mult + 0.25)))}px`,
                    }}
                  />
                ))}
              </div>
            </div>
            <div className="bg-white rounded-lg p-2.5 border border-[#e3bfb2]/60 text-[13px] font-semibold text-[#191c1e] min-h-[42px]">
              {interimText ? (
                `“${interimText}”`
              ) : (
                <span className="text-[#5a4138]/70 italic font-normal">
                  e.g. &quot;25 kg akki, 10 pkt oil&quot; or &quot;30 kg ragi rate 48&quot;
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={stopRecording}
                className="flex-1 h-11 rounded-xl bg-[#006b2f] hover:bg-[#1e8642] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">check_circle</span>
                <span>Add to Stock / Update Rate</span>
              </button>
              <button
                type="button"
                onClick={cancelRecording}
                className="h-11 px-3 rounded-xl bg-white text-[#ba1a1a] font-bold text-xs border border-[#ffdad6] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 bg-[#f2f4f6] p-2.5 rounded-xl">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={startRecording}
                disabled={isVoiceBusy}
                className="flex-1 h-12 rounded-xl bg-[#006b2f] hover:bg-[#1e8642] disabled:opacity-60 text-white font-bold text-[13px] flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] cursor-pointer px-3"
              >
                <span className="material-symbols-outlined text-[20px]">
                  {isVoiceBusy ? 'hourglass_top' : 'mic'}
                </span>
                <span className="truncate">
                  {isVoiceBusy ? 'Updating Stock...' : 'Speak Stock (kg/pkt) or Daily Rates'}
                </span>
              </button>
              <button
                type="button"
                onClick={onNavigateVoice}
                title="Open Full Voice Assistant"
                className="h-12 px-3 rounded-xl bg-white text-[#a43700] border border-[#e0e3e5] font-bold text-xs flex items-center gap-1 cursor-pointer shrink-0"
              >
                <span className="material-symbols-outlined text-[18px]">open_in_new</span>
              </button>
            </div>

            <form onSubmit={handleVoiceRateSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={voiceRateText}
                onChange={(e) => setVoiceRateText(e.target.value)}
                placeholder='Type stock or rate: "25 kg rice, 10 kg sugar"'
                className="flex-1 bg-white rounded-lg px-3 py-2 text-[12px] text-[#191c1e] placeholder:text-[#5a4138]/60 border border-[#e0e3e5] focus:outline-none focus:border-[#006b2f]"
              />
              <button
                type="submit"
                disabled={isVoiceBusy || !voiceRateText.trim()}
                className="px-3 py-2 rounded-lg bg-[#2d3133] disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer shrink-0"
              >
                Add / Update
              </button>
            </form>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {RATE_VOICE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={isVoiceBusy}
                  onClick={async () => {
                    setIsTextProcessing(true);
                    await onProcessVoiceText(preset);
                    setIsTextProcessing(false);
                  }}
                  className="px-2.5 py-1 rounded-full bg-white hover:bg-[#95f8a7]/40 text-[11px] font-semibold text-[#191c1e] border border-[#e0e3e5] shrink-0 cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Live Stock Added & Total Balance Confirmation Card */}
        {lastStockUpdate && lastStockUpdate.items.length > 0 && (
          <div className="bg-[#effbf2] border border-[#95f8a7] rounded-xl p-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-[#005323] flex items-center gap-1">
                <span className="material-symbols-outlined text-[15px]">verified</span>
                <span>ಸ್ಟಾಕ್ ಸೇರಿಸಲಾಗಿದೆ · Stock &amp; Balance Updated</span>
              </span>
              <span className="text-[10px] font-semibold text-[#006b2f] tabular-nums">
                {lastStockUpdate.timestamp}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              {lastStockUpdate.items.map((entry, idx) => (
                <div
                  key={`${entry.name}-${idx}`}
                  className="flex items-center justify-between gap-2 bg-white/90 rounded-lg px-2.5 py-1.5 border border-[#95f8a7]/60 text-[11px] tabular-nums"
                >
                  <span className="font-bold text-[#191c1e] truncate">{entry.name}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-1.5 py-0.5 rounded bg-[#95f8a7]/60 text-[#005323] font-extrabold">
                      +{entry.added} {entry.unit}
                    </span>
                    <span className="text-[#5a4138] font-medium">
                      ({entry.prevStock} → <strong className="text-[#006b2f]">ಒಟ್ಟು ಬಾಕಿ: {entry.newBalance} {entry.unit}</strong>)
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {lastReply && (
          <div className="text-[11px] text-[#005323] bg-[#95f8a7]/30 px-2.5 py-1.5 rounded-lg flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[15px] shrink-0">record_voice_over</span>
            <span className="font-semibold leading-snug">
              {lastTranscript ? `${lastTranscript} → ` : ''}
              {lastReply}
            </span>
          </div>
        )}
      </section>

      {/* 4. Search + Primary Actions Row */}
      <div className="flex flex-col gap-3">
        <div className="flex-1 bg-white rounded-2xl p-2 shadow-sm border border-[#eceef0] flex items-center gap-1.5">
          <div className="flex items-center pl-2.5 pr-1 text-[#5a4138] flex-shrink-0">
            <span className="material-symbols-outlined text-[24px]">search</span>
          </div>
          <input
            aria-label="Search or speak item name"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={ui.searchPlaceholder}
            className="w-full bg-transparent py-2.5 text-[#191c1e] placeholder:text-[#5a4138]/65 text-[15px] outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="w-9 h-9 rounded-lg text-[#5a4138] hover:bg-[#eceef0] flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 w-full">
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="h-12 bg-[#006b2f] hover:bg-[#1e8642] text-white rounded-2xl font-bold text-[13px] flex items-center justify-center gap-1.5 shadow-sm active:translate-y-0.5 transition-all px-3 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">add_circle</span>
            <span className="truncate">{ui.addStockBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (filteredItems[0]) openPriceEditor(filteredItems[0]);
            }}
            className="h-12 bg-white hover:bg-[#f2f4f6] text-[#191c1e] rounded-2xl font-bold text-[13px] border border-[#eceef0] flex items-center justify-center gap-1.5 shadow-sm active:translate-y-0.5 transition-all px-3 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px] text-[#a43700]">edit_note</span>
            <span className="truncate">{ui.editPriceBtn}</span>
          </button>
        </div>
      </div>

      {/* 5. Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {filters.map((f) => {
          const active = activeFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setActiveFilter(f.id)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-bold flex-shrink-0 transition-all cursor-pointer ${
                active
                  ? f.isLow
                    ? 'bg-[#ba1a1a] text-white shadow-sm'
                    : 'bg-[#545f73] text-white shadow-sm'
                  : f.isLow
                  ? 'bg-[#ffdad6] text-[#93000a]'
                  : 'bg-[#e6e8ea] text-[#191c1e] hover:bg-[#d8dadc]'
              }`}
            >
              <span>{f.label}</span>
            </button>
          );
        })}
      </div>

      {/* 6. Inventory Product Cards List */}
      {filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 text-center shadow-sm border border-[#eceef0]">
          <p className="text-[16px] font-bold text-[#191c1e]">
            ಯಾವುದೇ ವಸ್ತುಗಳು ಕಂಡುಬಂದಿಲ್ಲ (No matching items)
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          {filteredItems.map((item) => {
            const isOutOfStock = item.stock <= 0;
            const isLow = item.stock < item.reorderAt;
            const isModerate = !isLow && item.stock <= item.reorderAt * 2;
            const isEditingThreshold = inlineThresholdId === item.id;
            const profitPerUnit =
              item.costPrice !== null ? item.sellingPrice - item.costPrice : null;

            const days = item.trackingDays || 7;
            const sold = item.soldInPeriod ?? 0;
            const dailyAvg = days > 0 && sold > 0 ? sold / days : 0;
            const daysLeft = dailyAvg > 0 ? Math.max(0, Math.round(item.stock / dailyAvg)) : null;
            const latestRateChange = item.rateHistory?.[0];
            const rateDelta = latestRateChange?.delta ?? 0;

            return (
              <div
                key={item.id}
                className={`rounded-2xl p-4 shadow-sm flex flex-col justify-between gap-3 transition-colors ${
                  isOutOfStock
                    ? 'bg-[#fff5f5] border-2 border-[#93000a]/70'
                    : isLow
                    ? 'bg-[#fff8f7] border-2 border-[#ba1a1a]/50'
                    : 'bg-white border border-[#eceef0]'
                }`}
              >
                {/* Highlighted Out-of-Stock or Low Stock Warning Label on the Item Row */}
                {isOutOfStock ? (
                  <div
                    role="status"
                    className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#93000a] text-white text-[11px] font-extrabold shadow-xs"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="material-symbols-outlined text-[16px] shrink-0">
                        error
                      </span>
                      <span className="truncate">
                        OUT OF STOCK · 0 {item.unit} available (Restock immediately)
                      </span>
                    </div>
                    <span className="px-1.5 py-0.5 rounded bg-white/20 text-white text-[10px] tabular-nums shrink-0">
                      0 / {item.reorderAt} {item.unit}
                    </span>
                  </div>
                ) : isLow ? (
                  <div
                    role="status"
                    className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#ba1a1a] text-white text-[11px] font-extrabold shadow-xs"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="material-symbols-outlined text-[16px] shrink-0">
                        warning
                      </span>
                      <span className="truncate">
                        LOW STOCK WARNING · Below {item.reorderAt} {item.unit} threshold
                      </span>
                    </div>
                    <span className="px-1.5 py-0.5 rounded bg-white/20 text-white text-[10px] tabular-nums shrink-0">
                      {item.stock} / {item.reorderAt} {item.unit}
                    </span>
                  </div>
                ) : null}

                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <ProductImage
                      src={item.image}
                      alt={item.englishName}
                      fallbackIcon="grocery"
                      className="w-13 h-13 rounded-xl"
                    />
                    <div className="flex flex-col min-w-0">
                      <span className="text-[17px] font-bold text-[#191c1e] truncate">
                        {getItemDisplayName(item.id, item.kannadaName, item.englishName, language)}
                      </span>
                      <span className="text-[12px] text-[#5a4138] truncate">
                        {item.englishName}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-bold flex-shrink-0 tabular-nums ${
                      isOutOfStock
                        ? 'bg-[#93000a] text-white'
                        : isLow
                        ? 'bg-[#ffdad6] text-[#93000a] ring-1 ring-[#ba1a1a]/40'
                        : isModerate
                        ? 'bg-[#d8e3fb] text-[#111c2d]'
                        : 'bg-[#95f8a7] text-[#00210a]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      {isOutOfStock ? 'error' : isLow ? 'warning' : isModerate ? 'info' : 'check_circle'}
                    </span>
                    <span>
                      {isOutOfStock
                        ? `Out of Stock (0 ${item.unit})`
                        : isLow
                        ? `Low (${item.stock} ${item.unit})`
                        : `In Stock (${item.stock} ${item.unit})`}
                    </span>
                  </span>
                </div>

                {/* Opening, Received, Sold Today & Available Stock Balance Strip */}
                <div className="grid grid-cols-4 gap-1.5 bg-[#f7f9fb] p-2 rounded-xl border border-[#eceef0] text-center tabular-nums">
                  <div className="flex flex-col items-center bg-white rounded-lg py-1.5 px-1 border border-[#eceef0]/80">
                    <span className="text-[10px] font-semibold text-[#5a4138]">Opening</span>
                    <span className="text-[13px] font-extrabold text-[#191c1e]">
                      {item.openingStock ?? item.stock} {item.unit}
                    </span>
                  </div>
                  <div className="flex flex-col items-center bg-white rounded-lg py-1.5 px-1 border border-[#eceef0]/80">
                    <span className="text-[10px] font-semibold text-[#006b2f]">Received</span>
                    <span className="text-[13px] font-extrabold text-[#006b2f]">
                      +{item.receivedToday ?? 0} {item.unit}
                    </span>
                  </div>
                  <div className="flex flex-col items-center bg-white rounded-lg py-1.5 px-1 border border-[#eceef0]/80">
                    <span className="text-[10px] font-semibold text-[#a43700]">Sold Today</span>
                    <span className="text-[13px] font-extrabold text-[#a43700]">
                      -{item.soldToday ?? 0} {item.unit}
                    </span>
                  </div>
                  <div className="flex flex-col items-center bg-white rounded-lg py-1.5 px-1 border border-[#eceef0]/80">
                    <span className="text-[10px] font-semibold text-[#545f73]">Available</span>
                    <span
                      className={`text-[13px] font-extrabold ${
                        isOutOfStock
                          ? 'text-[#93000a]'
                          : isLow
                          ? 'text-[#ba1a1a]'
                          : 'text-[#006b2f]'
                      }`}
                    >
                      {item.stock} {item.unit}
                    </span>
                  </div>
                </div>

                {/* Custom Reorder Threshold (reorderAt) Setting Row */}
                <div className="flex items-center justify-between gap-2 bg-[#f7f9fb] px-3 py-2 rounded-xl border border-[#eceef0]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="material-symbols-outlined text-[16px] text-[#a43700] shrink-0">
                      notifications_active
                    </span>
                    <span className="text-[11px] font-bold text-[#5a4138] truncate">
                      Reorder Alert At:
                    </span>
                  </div>

                  {isEditingThreshold ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        aria-label={`Custom reorderAt threshold for ${item.englishName}`}
                        value={inlineThresholdVal}
                        onChange={(e) => setInlineThresholdVal(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveInlineThreshold(item.id);
                          } else if (e.key === 'Escape') {
                            setInlineThresholdId(null);
                          }
                        }}
                        className="w-16 px-2 py-1 rounded-lg border border-[#a43700] bg-white text-xs font-extrabold text-[#191c1e] text-center tabular-nums focus:outline-none"
                        autoFocus
                      />
                      <span className="text-[11px] font-semibold text-[#5a4138]">{item.unit}</span>
                      <button
                        type="button"
                        onClick={() => handleSaveInlineThreshold(item.id)}
                        className="px-2.5 py-1 rounded-lg bg-[#006b2f] text-white text-[11px] font-bold cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setInlineThresholdId(null)}
                        className="px-2 py-1 rounded-lg bg-[#e6e8ea] text-[#5a4138] text-[11px] font-bold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Decrease reorder threshold for ${item.englishName}`}
                        onClick={() => onUpdateReorderAt(item.id, Math.max(0, item.reorderAt - 1))}
                        className="w-6 h-6 rounded-md bg-white border border-[#e0e3e5] text-[#191c1e] text-xs font-bold hover:bg-[#e6e8ea] cursor-pointer"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => openInlineThresholdEditor(item)}
                        title="Click to enter custom reorderAt threshold"
                        className="px-2.5 py-1 rounded-lg bg-white border border-[#e0e3e5] hover:border-[#a43700] text-[11px] font-extrabold text-[#191c1e] tabular-nums flex items-center gap-1 cursor-pointer"
                      >
                        <span>
                          {item.reorderAt} {item.unit}
                        </span>
                        <span className="material-symbols-outlined text-[13px] text-[#a43700]">
                          edit
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Increase reorder threshold for ${item.englishName}`}
                        onClick={() => onUpdateReorderAt(item.id, item.reorderAt + 1)}
                        className="w-6 h-6 rounded-md bg-white border border-[#e0e3e5] text-[#a43700] text-xs font-bold hover:bg-[#ffdbcf]/50 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  )}
                </div>

                {/* Stock Depletion & Consumption Strip */}
                <div className="flex items-center justify-between gap-2 bg-[#f7f9fb] px-3 py-2 rounded-xl border border-[#eceef0]">
                  <span className="text-[11px] font-semibold text-[#5a4138] tabular-nums">
                    {sold > 0 ? (
                      <>
                        ಕಳೆದ {days} ದಿನದಲ್ಲಿ <strong className="text-[#191c1e]">{sold} {item.unit}</strong> ಖಾಲಿ (~{dailyAvg.toFixed(1)}/{item.unit === 'pkt' ? 'day' : `${item.unit}/d`})
                      </>
                    ) : (
                      `Max capacity: ${item.maxCapacity} ${item.unit}`
                    )}
                  </span>
                  {daysLeft !== null && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums shrink-0 ${
                        daysLeft <= 3
                          ? 'bg-[#ffdad6] text-[#93000a]'
                          : daysLeft <= 7
                          ? 'bg-[#ffdbcf] text-[#802a00]'
                          : 'bg-[#95f8a7]/60 text-[#00210a]'
                      }`}
                    >
                      ~{daysLeft} ದಿನ ಬಾಕಿ
                    </span>
                  )}
                </div>

                {/* Daily / Weekly Rate & Margin Breakdown */}
                <div className="grid grid-cols-2 gap-2 bg-[#f2f4f6] p-3 rounded-xl">
                  <div className="flex flex-col">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] text-[#5a4138] font-semibold">
                        {ui.sellingPriceLabel}
                      </span>
                      {rateDelta !== 0 && (
                        <button
                          type="button"
                          onClick={() => openHistory(item, 'rate')}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold tabular-nums cursor-pointer ${
                            rateDelta > 0
                              ? 'bg-[#ffdbcf] text-[#a43700]'
                              : 'bg-[#95f8a7] text-[#005323]'
                          }`}
                        >
                          {rateDelta > 0 ? `▲ +₹${rateDelta}` : `▼ -₹${Math.abs(rateDelta)}`}
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-[22px] font-extrabold text-[#191c1e] tabular-nums">
                        ₹{item.sellingPrice}
                        <span className="text-[12px] text-[#5a4138] font-normal"> / {item.unit}</span>
                      </span>
                      <div className="flex items-center gap-0.5 ml-1">
                        <button
                          type="button"
                          aria-label={`Decrease ${item.englishName} rate by ₹1`}
                          onClick={() =>
                            onUpdatePrice(
                              item.id,
                              Math.max(1, item.sellingPrice - 1),
                              item.costPrice,
                              'Manual Edit'
                            )
                          }
                          className="w-6 h-6 rounded bg-white text-[#191c1e] text-xs font-bold border border-[#e0e3e5] hover:bg-[#e6e8ea] cursor-pointer"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          aria-label={`Increase ${item.englishName} rate by ₹1`}
                          onClick={() =>
                            onUpdatePrice(
                              item.id,
                              item.sellingPrice + 1,
                              item.costPrice,
                              'Manual Edit'
                            )
                          }
                          className="w-6 h-6 rounded bg-white text-[#a43700] text-xs font-bold border border-[#e0e3e5] hover:bg-[#ffdbcf]/60 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    {item.rateUpdatedAt && (
                      <span className="text-[10px] text-[#545f73] mt-0.5 truncate tabular-nums">
                        Rate: {item.rateUpdatedAt}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col items-end justify-between">
                    <div className="flex flex-col items-end">
                      <span className="text-[11px] text-[#5a4138] font-semibold">
                        {ui.costPriceLabel}
                      </span>
                      {item.costPrice !== null ? (
                        <>
                          <span className="text-[18px] font-bold text-[#545f73] tabular-nums">
                            ₹{item.costPrice}
                            <span className="text-[12px] text-[#5a4138] font-normal">
                              /{item.unit}
                            </span>
                          </span>
                          <span className="text-[11px] text-[#006b2f] font-bold tabular-nums">
                            {ui.profitShort} +₹{profitPerUnit?.toFixed(2)}/{item.unit}
                          </span>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openPriceEditor(item)}
                          className="mt-1 text-xs font-bold text-[#a43700] underline cursor-pointer"
                        >
                          {ui.costPendingBtn}
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => openHistory(item, 'rate')}
                      className="text-[11px] font-bold text-[#a43700] hover:underline flex items-center gap-0.5 cursor-pointer mt-1"
                    >
                      <span className="material-symbols-outlined text-[13px]">show_chart</span>
                      <span>Rate History</span>
                    </button>
                  </div>
                </div>

                {/* Actions */}
                {isLow ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onRestockItem(item.id, item.quickRestockAmount)}
                      className={`flex-1 h-12 rounded-xl font-bold text-[13px] flex items-center justify-center gap-2 shadow-sm active:translate-y-0.5 transition-all cursor-pointer ${
                        item.id === 'oil-sunpure'
                          ? 'bg-[#ba1a1a] hover:bg-[#93000a] text-white'
                          : 'bg-[#a43700] hover:bg-[#cd4700] text-white'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[20px]">
                        {item.id === 'oil-sunpure' ? 'local_shipping' : 'add_shopping_cart'}
                      </span>
                      <span>
                        + {item.quickRestockAmount} {item.unit} {ui.addReorder}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openPriceEditor(item)}
                      className="h-12 px-3 bg-[#e6e8ea] hover:bg-[#d8dadc] text-[#191c1e] rounded-xl font-bold text-xs flex items-center justify-center cursor-pointer"
                      title="Edit Per-Unit Rate"
                    >
                      <span className="material-symbols-outlined text-[18px]">tune</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1">
                      <button
                        type="button"
                        onClick={() => openPriceEditor(item)}
                        className="flex-1 h-11 bg-[#e6e8ea] hover:bg-[#d8dadc] text-[#191c1e] rounded-xl font-bold text-[12px] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[17px]">tune</span>
                        <span>{ui.editPriceShort}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openHistory(item, 'stock')}
                        className="h-11 px-3 bg-[#e6e8ea] hover:bg-[#d8dadc] text-[#191c1e] rounded-xl font-bold text-[12px] flex items-center justify-center gap-1 cursor-pointer"
                        title="Stock & Rate History"
                      >
                        <span className="material-symbols-outlined text-[17px]">history</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-1 bg-[#e6e8ea] rounded-xl p-1">
                      <button
                        type="button"
                        aria-label={`Decrease ${item.englishName} stock`}
                        onClick={() => onAdjustStock(item.id, -1)}
                        className="w-9 h-9 flex items-center justify-center rounded-lg bg-white text-[#191c1e] active:scale-95 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">remove</span>
                      </button>
                      <span className="w-9 text-center text-[14px] font-bold text-[#191c1e] tabular-nums">
                        {item.stock}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase ${item.englishName} stock`}
                        onClick={() => onAdjustStock(item.id, 1)}
                        className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#a43700] text-white active:scale-95 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">add</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Price Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-[#2d3133]/60 backdrop-blur-sm flex items-end justify-center p-0 sm:pb-6">
          <form
            onSubmit={handleSavePrice}
            className="bg-white w-full max-w-[430px] rounded-t-3xl sm:rounded-3xl p-5 flex flex-col gap-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#191c1e]">{editingItem.kannadaName}</h3>
                <p className="text-xs text-[#5a4138]">
                  {editingItem.englishName} · Per {editingItem.unit} Rate
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="w-9 h-9 rounded-full bg-[#f2f4f6] flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#5a4138]">
                  ಮಾರಾಟ ಬೆಲೆ / Daily Selling Rate (₹ per {editingItem.unit})
                </span>
                <input
                  type="number"
                  step="0.5"
                  value={editSellPrice}
                  onChange={(e) => setEditSellPrice(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl border border-[#e0e3e5] text-lg font-bold text-[#191c1e] focus:outline-none focus:border-[#a43700]"
                  required
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#5a4138]">
                  ಖರೀದಿ ಬೆಲೆ / Purchase Cost Price (₹ per {editingItem.unit}, optional)
                </span>
                <input
                  type="number"
                  step="0.5"
                  value={editCostPrice}
                  onChange={(e) => setEditCostPrice(e.target.value)}
                  placeholder="Leave blank if pending"
                  className="px-3.5 py-2.5 rounded-xl border border-[#e0e3e5] text-lg font-bold text-[#191c1e] focus:outline-none focus:border-[#a43700]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#5a4138]">
                  ಮರು-ಆರ್ಡರ್ ಎಚ್ಚರಿಕೆ ಮಿತಿ / Reorder At Threshold ({editingItem.unit})
                </span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={editReorderAt}
                  onChange={(e) => setEditReorderAt(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl border border-[#e0e3e5] text-lg font-bold text-[#191c1e] focus:outline-none focus:border-[#a43700]"
                  required
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="h-12 rounded-xl bg-[#e6e8ea] text-[#191c1e] font-bold text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-12 rounded-xl bg-[#a43700] text-white font-bold text-sm cursor-pointer"
              >
                Save Rate &amp; Threshold
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add New Item Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-[#2d3133]/60 backdrop-blur-sm flex items-end justify-center p-0 sm:pb-6">
          <form
            onSubmit={handleCreateItem}
            className="bg-white w-full max-w-[430px] rounded-t-3xl sm:rounded-3xl p-5 flex flex-col gap-3 shadow-2xl max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#191c1e]">
                ಹೊಸ ಸರಕು ಸೇರಿಸಿ / Add New Stock
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="w-9 h-9 rounded-full bg-[#f2f4f6] flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowAddModal(false);
                startRecording();
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-[#effbf2] hover:bg-[#95f8a7]/50 border border-[#95f8a7] text-[#005323] flex items-center justify-between gap-2 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-[20px] text-[#006b2f] shrink-0">
                  mic
                </span>
                <div className="flex flex-col items-start min-w-0">
                  <span className="text-xs font-extrabold truncate">
                    ಧ್ವನಿಯಲ್ಲಿ ಹೊಸ ಸ್ಟಾಕ್ ಹೇಳಿ · Speak New Stock
                  </span>
                  <span className="text-[10px] text-[#006b2f]/80 truncate">
                    e.g. &quot;25 kg ragi rate 48&quot; or &quot;15 kg sugar&quot;
                  </span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-lg bg-[#006b2f] text-white text-[10px] font-bold shrink-0">
                Voice
              </span>
            </button>

            <input
              type="text"
              placeholder="English Name (e.g. Foxtail Millet)"
              value={newItemForm.englishName}
              onChange={(e) => setNewItemForm({ ...newItemForm, englishName: e.target.value })}
              className="px-3.5 py-2.5 rounded-xl border border-[#e0e3e5] text-sm"
              required
            />
            <input
              type="text"
              placeholder="Kannada Name (e.g. ನವಣೆ)"
              value={newItemForm.kannadaName}
              onChange={(e) => setNewItemForm({ ...newItemForm, kannadaName: e.target.value })}
              className="px-3.5 py-2.5 rounded-xl border border-[#e0e3e5] text-sm"
            />

            {duplicateMatch && (
              <div
                role="alert"
                className="bg-[#fff8f5] border-2 border-[#a43700] rounded-xl p-3 flex flex-col gap-2"
              >
                <div className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-[18px] text-[#a43700] shrink-0">
                    inventory_2
                  </span>
                  <div className="flex flex-col text-xs">
                    <span className="font-extrabold text-[#380d00]">
                      Duplicate Prevented · &quot;{duplicateMatch.englishName}&quot; already exists
                    </span>
                    <span className="text-[#5a4138]">
                      Current balance: <strong>{duplicateMatch.stock} {duplicateMatch.unit}</strong>. Update its quantity instead of creating a duplicate.
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const addQty = parseFloat(newItemForm.stock);
                    const qtyToAdd = !Number.isNaN(addQty) && addQty > 0 ? addQty : duplicateMatch.quickRestockAmount;
                    onRestockItem(duplicateMatch.id, qtyToAdd);
                    resetNewItemModal();
                  }}
                  className="h-10 rounded-lg bg-[#a43700] hover:bg-[#cd4700] text-white text-xs font-bold cursor-pointer"
                >
                  Add +{!Number.isNaN(parseFloat(newItemForm.stock)) && parseFloat(newItemForm.stock) > 0 ? parseFloat(newItemForm.stock) : duplicateMatch.quickRestockAmount} {duplicateMatch.unit} to Existing {duplicateMatch.englishName}
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={newItemForm.category}
                onChange={(e) =>
                  setNewItemForm({ ...newItemForm, category: e.target.value as ItemCategory })
                }
                className="px-3 py-2.5 rounded-xl border border-[#e0e3e5] text-sm bg-white"
              >
                <option value="grains">Grains (ಧಾನ್ಯಗಳು)</option>
                <option value="oils">Oils &amp; Ghee (ಎಣ್ಣೆ)</option>
                <option value="spices">Spices (ಮಸಾಲೆ)</option>
                <option value="daily">Dairy &amp; Daily</option>
              </select>
              <select
                value={newItemForm.unit}
                onChange={(e) =>
                  setNewItemForm({
                    ...newItemForm,
                    unit: e.target.value as 'kg' | 'pkt' | 'ltr',
                  })
                }
                className="px-3 py-2.5 rounded-xl border border-[#e0e3e5] text-sm bg-white"
              >
                <option value="kg">kg</option>
                <option value="pkt">pkt</option>
                <option value="ltr">ltr</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                min="0"
                step="0.5"
                placeholder="Selling Rate ₹ per unit"
                value={newItemForm.sellingPrice}
                onChange={(e) => setNewItemForm({ ...newItemForm, sellingPrice: e.target.value })}
                className="px-3.5 py-2.5 rounded-xl border border-[#e0e3e5] text-sm"
                required={!duplicateMatch}
              />
              <input
                type="number"
                min="0"
                step="0.5"
                placeholder="Cost ₹ (optional)"
                value={newItemForm.costPrice}
                onChange={(e) => setNewItemForm({ ...newItemForm, costPrice: e.target.value })}
                className="px-3.5 py-2.5 rounded-xl border border-[#e0e3e5] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                min="0"
                step="0.5"
                placeholder={duplicateMatch ? 'Quantity to Add' : 'Opening Stock'}
                value={newItemForm.stock}
                onChange={(e) => setNewItemForm({ ...newItemForm, stock: e.target.value })}
                className="px-3.5 py-2.5 rounded-xl border border-[#e0e3e5] text-sm"
                required
              />
              <input
                type="number"
                min="0"
                step="1"
                placeholder="Low-Stock Limit (Reorder At)"
                value={newItemForm.reorderAt}
                onChange={(e) => setNewItemForm({ ...newItemForm, reorderAt: e.target.value })}
                className="px-3.5 py-2.5 rounded-xl border border-[#e0e3e5] text-sm"
              />
            </div>

            <button
              type="submit"
              className={`h-12 rounded-xl text-white font-bold text-sm mt-1 cursor-pointer ${
                duplicateMatch ? 'bg-[#a43700]' : 'bg-[#006b2f]'
              }`}
            >
              {duplicateMatch
                ? `Update Existing ${duplicateMatch.englishName} Stock`
                : 'Add to Inventory'}
            </button>
          </form>
        </div>
      )}

      {/* Combined Weekly Rate History & Stock Audit Log Modal */}
      {liveHistoryItem && (
        <div className="fixed inset-0 z-50 bg-[#2d3133]/60 backdrop-blur-sm flex items-end justify-center p-0 sm:pb-6">
          <div className="bg-white w-full max-w-[430px] rounded-t-3xl sm:rounded-3xl p-5 flex flex-col gap-3 shadow-2xl max-h-[82vh]">
            <div className="flex items-center justify-between border-b border-[#eceef0] pb-2">
              <div>
                <h3 className="text-lg font-bold text-[#191c1e]">{liveHistoryItem.kannadaName}</h3>
                <p className="text-xs text-[#5a4138]">
                  Current Rate: ₹{liveHistoryItem.sellingPrice}/{liveHistoryItem.unit} · Stock:{' '}
                  {liveHistoryItem.stock} {liveHistoryItem.unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryItem(null)}
                className="w-9 h-9 rounded-full bg-[#f2f4f6] flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {/* Modal Tabs */}
            <div className="grid grid-cols-2 gap-1.5 bg-[#f2f4f6] p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setHistoryTab('rate')}
                className={`py-2 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                  historyTab === 'rate' ? 'bg-white text-[#a43700] shadow-xs' : 'text-[#545f73]'
                }`}
              >
                Weekly Rate History ({liveHistoryItem.rateHistory?.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('stock')}
                className={`py-2 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                  historyTab === 'stock' ? 'bg-white text-[#006b2f] shadow-xs' : 'text-[#545f73]'
                }`}
              >
                Stock Usage Log ({liveHistoryItem.history.length})
              </button>
            </div>

            {historyTab === 'rate' ? (
              <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                {(liveHistoryItem.rateHistory ?? []).length === 0 ? (
                  <p className="text-xs text-[#5a4138] text-center py-6">
                    No rate changes recorded yet. Use Voice or Edit Price to update daily rates.
                  </p>
                ) : (
                  (liveHistoryItem.rateHistory ?? []).map((rh) => (
                    <div
                      key={rh.id}
                      className="flex items-center justify-between p-3 rounded-xl bg-[#f7f9fb] border border-[#eceef0]"
                    >
                      <div className="flex flex-col">
                        <div className="text-sm font-bold text-[#191c1e] tabular-nums">
                          ₹{rh.previousPrice} → ₹{rh.newPrice}/{liveHistoryItem.unit}
                        </div>
                        <div className="text-[11px] text-[#5a4138]">
                          {rh.date} · {rh.source}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-1 rounded-lg text-xs font-extrabold tabular-nums ${
                          rh.delta > 0
                            ? 'bg-[#ffdbcf] text-[#a43700]'
                            : rh.delta < 0
                            ? 'bg-[#95f8a7] text-[#005323]'
                            : 'bg-[#e6e8ea] text-[#545f73]'
                        }`}
                      >
                        {rh.delta > 0
                          ? `▲ +₹${rh.delta}`
                          : rh.delta < 0
                          ? `▼ -₹${Math.abs(rh.delta)}`
                          : 'Set'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                {liveHistoryItem.history.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-[#f7f9fb] border border-[#eceef0]"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#191c1e]">{h.note}</div>
                      <div className="text-xs text-[#5a4138]">{h.date}</div>
                    </div>
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        h.change.startsWith('+') ? 'text-[#006b2f]' : 'text-[#a43700]'
                      }`}
                    >
                      {h.change}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
