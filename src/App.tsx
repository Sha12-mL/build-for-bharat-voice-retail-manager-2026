import { useEffect, useMemo, useRef, useState } from 'react';
import {
  INITIAL_CART,
  INITIAL_INVENTORY,
  INITIAL_PROFILE,
  INITIAL_VOICE_CONVERSATION,
} from './data/initialData';
import {
  AppLanguage,
  BillLineItem,
  BillRecord,
  CartItem,
  InventoryItem,
  PaymentMode,
  StoreProfile,
  ToastMessage,
  ViewRoute,
  VoiceConversationItem,
  VoiceLangCode,
} from './types';
import {
  computeTodaySummaryFromBills,
  computeWeeklySalesFromBills,
  getInitialWeekBills,
  getLocalDayKey,
  getYesterdaySalesFromBills,
  parseBillLocalDateKey,
  toLocalDateKey,
} from './utils/salesAnalytics';
import {
  isNoisyOrUnclearTranscript,
  ParsedVoiceResult,
  parseVoiceAudioWithAI,
  parseVoiceCommandLocally,
  parseVoiceCommandWithAI,
  VoiceContextMode,
} from './utils/voiceParser';
import { getItemDisplayName, getLanguageOption, getUI, voiceCodeToAppLang } from './utils/i18n';
import {
  getSpeechSynthesisSupported,
  selectBestVoice,
  SpeechSpeed,
  speakVoiceResponse,
  stopSpeaking,
  subscribeVoicesChanged,
  VoiceMatchStatus,
} from './utils/speechEngine';
import {
  buildBillConfirmedSpeech,
  buildBillDeclinedSpeech,
  buildCancellationSpeech,
  buildConfirmationQuestion,
  buildConfirmedResultSpeech,
  buildLanguageSwitchedSpeech,
  buildListActivationSpeech,
  buildNewItemWizardPrompt,
  buildPleaseSayYesNoSpeech,
  buildSalesSummarySpeech,
  buildSoldTodaySpeech,
  buildStockAlertListSpeech,
  buildStockClarificationSpeech,
  buildStockInquirySpeech,
  formatUnitWord,
  parseYesNoUtterance,
} from './utils/voiceResponses';
import { VoiceCaptureOutput } from './utils/useVoiceRecorder';
import { TopBar } from './components/TopBar';
import { BottomNav } from './components/BottomNav';
import { DashboardView } from './components/DashboardView';
import { VoiceBillingView } from './components/VoiceBillingView';
import { StockManagementView } from './components/StockManagementView';
import { AccountsReportsView } from './components/AccountsReportsView';
import { BillReceiptView } from './components/BillReceiptView';
import { VoiceAssistantView } from './components/VoiceAssistantView';
import {
  PendingListItem,
  PendingVoiceConfirmationView,
  VoiceConfirmationBanner,
} from './components/VoiceConfirmationBanner';
import {
  APP_STORAGE_KEY,
  clearProfileStorage,
  loadLatestProfile,
  persistFullAppState,
  saveProfileToStorage,
} from './utils/profileStorage';
import { VoiceTestRunner } from './components/VoiceTestRunner';

const STORAGE_KEY = APP_STORAGE_KEY;

function formatExactTime(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatShortDate(): string {
  return new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTimeStamp(): string {
  return `${formatShortDate()}, ${formatExactTime()}`;
}

interface PersistedState {
  inventory: InventoryItem[];
  cart: CartItem[];
  bills: BillRecord[];
  storeOpen: boolean;
  profile?: StoreProfile;
  language?: AppLanguage;
  voiceLang?: VoiceLangCode;
  speakerEnabled?: boolean;
  speechSpeed?: SpeechSpeed;
  lastListedAt?: string;
  lastListedDate?: string;
}

interface PendingVoiceConfirmation extends PendingVoiceConfirmationView {
  parsedResult: ParsedVoiceResult;
  mode: VoiceContextMode;
  summaryRoman: string;
}

interface PendingNewItemDraft {
  id: string;
  step: 'name' | 'qty' | 'cost' | 'selling' | 'reorder';
  rawText: string;
  name?: string;
  quantity?: number;
  unit: 'kg' | 'pkt' | 'ltr';
  costPrice?: number;
  sellingPrice?: number;
  reorderAt?: number;
  promptNative: string;
  promptRoman: string;
}

function findMatchingInventoryItem(
  inventory: InventoryItem[],
  queryNameOrId: string
): InventoryItem | undefined {
  const q = queryNameOrId.trim().toLowerCase();
  if (!q) return undefined;
  const cleanedQ = q.replace(/^custom-/, '').replace(/[-_]+/g, ' ').trim();
  return inventory.find((item) => {
    if (item.id.toLowerCase() === q) return true;
    const eng = item.englishName.split('(')[0].trim().toLowerCase();
    const kn = item.kannadaName.toLowerCase();
    if (eng === cleanedQ || kn === cleanedQ) return true;
    return item.aliases.some((alias) => {
      const a = alias.trim().toLowerCase();
      return a === cleanedQ || (a.length >= 3 && (cleanedQ.includes(a) || a.includes(cleanedQ)));
    });
  });
}

function hydrateInventoryItem(
  item: InventoryItem,
  soldFromTodayBills: Record<string, number>
): InventoryItem {
  const def = INITIAL_INVENTORY.find((d) => d.id === item.id);
  const safeStock = Math.max(0, item.stock);
  const soldToday = item.soldToday ?? soldFromTodayBills[item.id] ?? def?.soldToday ?? 0;
  const receivedToday = item.receivedToday ?? def?.receivedToday ?? 0;
  const openingStock =
    item.openingStock ?? Math.max(0, Math.round((safeStock + soldToday - receivedToday) * 100) / 100);
  return {
    ...item,
    stock: safeStock,
    openingStock,
    receivedToday,
    soldToday,
    soldInPeriod: item.soldInPeriod ?? def?.soldInPeriod ?? 0,
    trackingDays: item.trackingDays ?? def?.trackingDays ?? 7,
    rateUpdatedAt: item.rateUpdatedAt ?? def?.rateUpdatedAt,
    rateHistory: item.rateHistory ?? def?.rateHistory ?? [],
  };
}

function loadInitialState(): PersistedState {
  const defaultWeekBills = getInitialWeekBills();
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedState;
        if (Array.isArray(parsed.inventory) && Array.isArray(parsed.bills)) {
          const existingIds = new Set(parsed.inventory.map((i) => i.id));
          const missingDefaults = INITIAL_INVENTORY.filter((def) => !existingIds.has(def.id));
          const isLegacy2025SeedOnly =
            parsed.bills.length > 0 &&
            parsed.bills.every(
              (b) =>
                !b.dateIso &&
                (b.id === '#MGS-2025-0840' || b.id === '#MGS-2025-0841') &&
                /15\s+Jun\s+2025/i.test(b.createdAt || '')
            );
          const hydratedBills = isLegacy2025SeedOnly
            ? defaultWeekBills
            : parsed.bills.map((b) => ({
                ...b,
                status: b.status ?? ('completed' as const),
                dateIso: b.dateIso ?? parseBillLocalDateKey(b) ?? undefined,
              }));

          const todayKey = toLocalDateKey(new Date());
          const soldFromTodayBills: Record<string, number> = {};
          for (const b of hydratedBills) {
            if (b.status === 'cancelled' || b.status === 'deleted') continue;
            if (parseBillLocalDateKey(b) === todayKey) {
              for (const li of b.items) {
                soldFromTodayBills[li.itemId] =
                  Math.round(((soldFromTodayBills[li.itemId] ?? 0) + li.quantity) * 100) / 100;
              }
            }
          }
          return {
            ...parsed,
            bills: hydratedBills,
            inventory: [
              ...parsed.inventory.map((it) => hydrateInventoryItem(it, soldFromTodayBills)),
              ...missingDefaults,
            ],
            profile: loadLatestProfile(window.localStorage, INITIAL_PROFILE, parsed.profile),
            language: parsed.language ?? 'kn',
            voiceLang: parsed.voiceLang ?? 'kn-IN',
            speakerEnabled: parsed.speakerEnabled ?? true,
            speechSpeed: parsed.speechSpeed ?? 'normal',
            lastListedAt: parsed.lastListedAt ?? parsed.cart?.[0]?.listedAt ?? '10:42:15 AM',
            lastListedDate: parsed.lastListedDate ?? parsed.cart?.[0]?.listedDate ?? formatShortDate(),
          };
        }
      }
    } catch {
      // Ignore corrupted main localStorage, preserve any dedicated profile below
    }
  }
  const storage = typeof window !== 'undefined' ? window.localStorage : null;
  return {
    inventory: INITIAL_INVENTORY,
    cart: INITIAL_CART,
    bills: defaultWeekBills,
    storeOpen: true,
    profile: loadLatestProfile(storage, INITIAL_PROFILE),
    language: 'kn',
    voiceLang: 'kn-IN',
    speakerEnabled: true,
    speechSpeed: 'normal',
    lastListedAt: '10:42:15 AM',
    lastListedDate: formatShortDate(),
  };
}

export default function App() {
  const initial = useMemo(() => loadInitialState(), []);
  const mainRef = useRef<HTMLElement>(null);

  const [currentView, setCurrentView] = useState<ViewRoute>('dashboard');
  const [prevView, setPrevView] = useState<ViewRoute>('dashboard');
  const [language, setLanguage] = useState<AppLanguage>(initial.language ?? 'kn');
  const [voiceLang, setVoiceLang] = useState<VoiceLangCode>(initial.voiceLang ?? 'kn-IN');
  const [profile, setProfile] = useState<StoreProfile>(initial.profile ?? INITIAL_PROFILE);

  const [inventory, setInventory] = useState<InventoryItem[]>(initial.inventory);
  const [cart, setCart] = useState<CartItem[]>(initial.cart);
  const [bills, setBills] = useState<BillRecord[]>(initial.bills);
  const [storeOpen, setStoreOpen] = useState<boolean>(initial.storeOpen);

  const weeklySales = useMemo(() => computeWeeklySalesFromBills(bills), [bills]);
  const todaySummary = useMemo(() => computeTodaySummaryFromBills(bills), [bills]);
  const yesterdaySales = useMemo(() => getYesterdaySalesFromBills(bills), [bills]);
  const { todaySales, todayBills, todayProfit, upiTotal, cashTotal, khataTotal } = todaySummary;

  const [activeReceipt, setActiveReceipt] = useState<BillRecord>(
    initial.bills[0] || getInitialWeekBills()[0]
  );
  const [receiptWasUpdated, setReceiptWasUpdated] = useState(false);
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [conversation, setConversation] =
    useState<VoiceConversationItem[]>(INITIAL_VOICE_CONVERSATION);
  const [lastTranscript, setLastTranscript] = useState(
    '“2 kilo rice, 1 packet oil, mathu 500 gram sugar add maadu”'
  );
  const [lastReply, setLastReply] = useState(
    'ಅಕ್ಕಿ 2kg (₹104), ಎಣ್ಣೆ 1 ಪ್ಯಾಕೆಟ್ (₹131), ಸಕ್ಕರೆ 500g (₹24) ಬಿಲ್‌ಗೆ ಸೇರಿಸಲಾಗಿದೆ.'
  );
  const [recentlyAddedMap, setRecentlyAddedMap] = useState<Record<string, number>>({});
  const [listJustUpdated, setListJustUpdated] = useState(false);
  const [lastListedAt, setLastListedAt] = useState<string>(
    initial.lastListedAt ?? initial.cart[0]?.listedAt ?? '10:42:15 AM'
  );
  const [lastListedDate, setLastListedDate] = useState<string>(
    initial.lastListedDate ?? initial.cart[0]?.listedDate ?? formatShortDate()
  );
  const [lastStockUpdate, setLastStockUpdate] = useState<{
    timestamp: string;
    items: {
      name: string;
      added: number;
      unit: string;
      prevStock: number;
      newBalance: number;
    }[];
  } | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [speakerEnabled, setSpeakerEnabled] = useState<boolean>(initial.speakerEnabled ?? true);
  const [speechSpeed, setSpeechSpeed] = useState<SpeechSpeed>(initial.speechSpeed ?? 'normal');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<VoiceMatchStatus>(() =>
    selectBestVoice(initial.voiceLang ?? 'kn-IN')
  );
  const [speechError, setSpeechError] = useState<string | null>(() =>
    getSpeechSynthesisSupported()
      ? null
      : 'Speech synthesis is unavailable in this browser — responses stay visible as text.'
  );
  const [pendingVoiceConfirmation, setPendingVoiceConfirmation] =
    useState<PendingVoiceConfirmation | null>(null);
  const [pendingNewItemDraft, setPendingNewItemDraft] =
    useState<PendingNewItemDraft | null>(null);
  const [newItemReplyInput, setNewItemReplyInput] = useState('');
  const [autoListenKey, setAutoListenKey] = useState(0);
  const [cancelMicKey, setCancelMicKey] = useState(0);

  const isTestMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('test') === '1';

  const speakerEnabledRef = useRef(speakerEnabled);
  speakerEnabledRef.current = speakerEnabled;
  const speechSpeedRef = useRef(speechSpeed);
  speechSpeedRef.current = speechSpeed;
  const voiceLangRef = useRef(voiceLang);
  voiceLangRef.current = voiceLang;
  const languageRef = useRef(language);
  languageRef.current = language;
  const pendingConfirmRef = useRef<PendingVoiceConfirmation | null>(pendingVoiceConfirmation);
  pendingConfirmRef.current = pendingVoiceConfirmation;
  const pendingNewItemRef = useRef<PendingNewItemDraft | null>(pendingNewItemDraft);
  pendingNewItemRef.current = pendingNewItemDraft;
  const confirmTimeoutRef = useRef<number | null>(null);
  const handledConfirmIdsRef = useRef<Set<string>>(new Set());
  const voiceCaptureInFlightRef = useRef(false);
  const lastVoiceCaptureSigRef = useRef<{ sig: string; at: number } | null>(null);
  const lastSpokenRef = useRef<{ native: string; roman: string }>({
    native: lastReply,
    roman: lastReply,
  });

  useEffect(() => {
    setVoiceStatus(selectBestVoice(voiceLang));
  }, [voiceLang]);

  useEffect(() => {
    return subscribeVoicesChanged(() => {
      setVoiceStatus(selectBestVoice(voiceLangRef.current));
    });
  }, []);

  useEffect(() => {
    return () => {
      if (confirmTimeoutRef.current !== null) {
        window.clearTimeout(confirmTimeoutRef.current);
      }
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    const payload: PersistedState = {
      inventory,
      cart,
      bills,
      storeOpen,
      profile,
      language,
      voiceLang,
      speakerEnabled,
      speechSpeed,
      lastListedAt,
      lastListedDate,
    };
    persistFullAppState(
      typeof window !== 'undefined' ? window.localStorage : null,
      payload
    );
  }, [
    inventory,
    cart,
    bills,
    storeOpen,
    profile,
    language,
    voiceLang,
    speakerEnabled,
    speechSpeed,
    lastListedAt,
    lastListedDate,
  ]);

  const showToast = (text: string, variant: 'default' | 'error' | 'success' = 'default') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, text, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  };

  const speakMessage = (
    nativeText: string,
    romanText: string,
    options?: {
      overrideLang?: VoiceLangCode;
      dedupeKey?: string;
      onEnd?: () => void;
    }
  ) => {
    lastSpokenRef.current = { native: nativeText, roman: romanText };
    const targetLang = options?.overrideLang ?? voiceLangRef.current;
    const status = speakVoiceResponse({
      text: nativeText,
      fallbackSpeechText: romanText,
      lang: targetLang,
      speed: speechSpeedRef.current,
      enabled: speakerEnabledRef.current,
      dedupeKey: options?.dedupeKey,
      onStart: () => {
        setSpeechError(null);
        setIsSpeaking(true);
      },
      onEnd: () => {
        setIsSpeaking(false);
        options?.onEnd?.();
      },
      onError: (errMsg) => {
        setIsSpeaking(false);
        setSpeechError(errMsg);
        showToast(errMsg, 'error');
      },
      onStatusChange: (nextStatus) => {
        setVoiceStatus(nextStatus);
      },
    });
    setVoiceStatus(status);
    if (!status.supported && speakerEnabledRef.current) {
      setSpeechError(
        status.limitationNotice ||
          'Speech output is unavailable in this browser — responses remain visible as text.'
      );
    }
  };

  const handleReplayLast = () => {
    const { native, roman } = lastSpokenRef.current;
    if (!native.trim()) return;
    speakMessage(native, roman, { dedupeKey: `replay-${Date.now()}` });
  };

  const handleToggleSpeaker = () => {
    const next = !speakerEnabled;
    speakerEnabledRef.current = next;
    setSpeakerEnabled(next);
    if (!next) {
      stopSpeaking();
      setIsSpeaking(false);
      showToast('Speaker OFF — text responses active');
    } else {
      const msg = buildLanguageSwitchedSpeech(languageRef.current);
      speakMessage(msg.nativeText, msg.romanText, { dedupeKey: `speaker-on-${Date.now()}` });
      showToast('Speaker ON', 'success');
    }
  };

  const handleChangeSpeechSpeed = (nextSpeed: SpeechSpeed) => {
    speechSpeedRef.current = nextSpeed;
    setSpeechSpeed(nextSpeed);
    showToast(nextSpeed === 'slow' ? 'Speech speed: Slow' : 'Speech speed: Normal');
  };

  const navigateTo = (view: ViewRoute) => {
    if (view !== currentView) {
      if (currentView !== 'receipt' && currentView !== 'voice') {
        setPrevView(currentView);
      }
      setCurrentView(view);
      mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleBack = () => {
    setCurrentView(prevView || 'dashboard');
    mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectLanguage = (nextLang: AppLanguage) => {
    setLanguage(nextLang);
    languageRef.current = nextLang;
    const opt = getLanguageOption(nextLang);
    setVoiceLang(opt.voiceCode);
    voiceLangRef.current = opt.voiceCode;
    setVoiceStatus(selectBestVoice(opt.voiceCode));
    const msg = buildLanguageSwitchedSpeech(nextLang);
    speakMessage(msg.nativeText, msg.romanText, {
      overrideLang: opt.voiceCode,
      dedupeKey: `lang-${nextLang}-${Date.now()}`,
    });
    showToast(getUI(nextLang).langSwitchedToast, 'success');
  };

  const handleChangeVoiceLang = (code: VoiceLangCode) => {
    setVoiceLang(code);
    voiceLangRef.current = code;
    const nextLang = voiceCodeToAppLang(code);
    setLanguage(nextLang);
    languageRef.current = nextLang;
    setVoiceStatus(selectBestVoice(code));
    const msg = buildLanguageSwitchedSpeech(nextLang);
    speakMessage(msg.nativeText, msg.romanText, {
      overrideLang: code,
      dedupeKey: `vlang-${code}-${Date.now()}`,
    });
    showToast(getUI(nextLang).langSwitchedToast, 'success');
  };

  const handleUpdateProfile = (nextProfile: StoreProfile) => {
    const payload: PersistedState = {
      inventory,
      cart,
      bills,
      storeOpen,
      profile: nextProfile,
      language,
      voiceLang,
      speakerEnabled,
      speechSpeed,
      lastListedAt,
      lastListedDate,
    };
    const saveResult = saveProfileToStorage(
      typeof window !== 'undefined' ? window.localStorage : null,
      nextProfile,
      payload
    );
    setProfile(saveResult.profile);
    if (!saveResult.profileSaved && !saveResult.appStateSaved) {
      showToast(
        saveResult.error || 'Could not persist profile photo to browser storage.',
        'error'
      );
      return;
    }
    showToast(
      `Profile updated: ${saveResult.profile.ownerName} (${saveResult.profile.storeNameEnglish})`,
      'success'
    );
  };

  const markItemsRecentlyAdded = (entries: { itemId: string; quantity: number }[]) => {
    setRecentlyAddedMap((prev) => {
      const next = { ...prev };
      for (const e of entries) {
        next[e.itemId] = Math.round(((next[e.itemId] || 0) + e.quantity) * 100) / 100;
      }
      return next;
    });
    setListJustUpdated(true);
    const ids = entries.map((e) => e.itemId);
    window.setTimeout(() => {
      setRecentlyAddedMap((curr) => {
        const next = { ...curr };
        for (const id of ids) delete next[id];
        return next;
      });
    }, 5500);
    window.setTimeout(() => {
      setListJustUpdated(false);
    }, 5500);
  };

  const addCartItem = (itemId: string, qty: number) => {
    const exactTime = formatExactTime();
    const shortDate = formatShortDate();
    setLastListedAt(exactTime);
    setLastListedDate(shortDate);
    setCart((prev) => {
      const existing = prev.find((c) => c.itemId === itemId);
      if (existing) {
        return prev.map((c) =>
          c.itemId === itemId
            ? {
                ...c,
                quantity: Math.round((c.quantity + qty) * 100) / 100,
                listedAt: exactTime,
                listedDate: shortDate,
              }
            : c
        );
      }
      return [...prev, { itemId, quantity: qty, listedAt: exactTime, listedDate: shortDate }];
    });
    markItemsRecentlyAdded([{ itemId, quantity: qty }]);
    const item = inventory.find((i) => i.id === itemId);
    if (item) {
      showToast(
        `ಪಟ್ಟಿಗೆ ಸೇರಿಸಲಾಗಿದೆ (${shortDate}, ${exactTime}): ${item.kannadaName} (+${qty} ${item.unit})`,
        'success'
      );
    }
  };

  const updateCartQty = (itemId: string, delta: number) => {
    const exactTime = formatExactTime();
    const shortDate = formatShortDate();
    setLastListedAt(exactTime);
    setLastListedDate(shortDate);
    setCart((prev) =>
      prev
        .map((c) =>
          c.itemId === itemId
            ? {
                ...c,
                quantity: Math.round((c.quantity + delta) * 100) / 100,
                listedAt: exactTime,
                listedDate: shortDate,
              }
            : c
        )
        .filter((c) => c.quantity > 0)
    );
    setListJustUpdated(true);
  };

  const removeCartItem = (itemId: string) => {
    setCart((prev) => prev.filter((c) => c.itemId !== itemId));
    setListJustUpdated(true);
    showToast('ವಸ್ತುವನ್ನು ತೆಗೆದುಹಾಕಲಾಗಿದೆ (Item removed)');
  };

  const clearCart = () => {
    setCart([]);
    setRecentlyAddedMap({});
    setListJustUpdated(false);
    setEditingBillId(null);
    showToast('ಖರೀದಿ ಪಟ್ಟಿ ತೆರವುಗೊಳಿಸಲಾಗಿದೆ (Cart cleared)');
  };

  const startEditBill = (bill: BillRecord) => {
    setEditingBillId(bill.id);
    setCart(bill.items.map((li) => ({ itemId: li.itemId, quantity: li.quantity })));
    setRecentlyAddedMap({});
    setListJustUpdated(false);
    setPrevView('receipt');
    setCurrentView('billing');
    mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    showToast(`ಬಿಲ್ ${bill.id} ತೆರೆಯಲಾಗಿದೆ — ಹೆಚ್ಚುವರಿ ವಸ್ತು ಸೇರಿಸಿ`, 'success');
  };

  const cancelEditBill = () => {
    setEditingBillId(null);
    setCart([]);
    setRecentlyAddedMap({});
    setListJustUpdated(false);
    showToast('ಬಿಲ್ ಸಂಪಾದನೆ ರದ್ದಾಗಿದೆ (Edit cancelled)');
  };

  const restockItem = (itemId: string, amount: number) => {
    const safeAdd = Math.max(0, Math.round(amount * 100) / 100);
    if (safeAdd <= 0) return;
    const stamp = formatDateTimeStamp();
    const target = inventory.find((i) => i.id === itemId);
    const prevStock = target?.stock ?? 0;
    const newBalance = Math.round((prevStock + safeAdd) * 100) / 100;

    setInventory((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const nextStock = Math.round((item.stock + safeAdd) * 100) / 100;
        const nextReceived = Math.round(((item.receivedToday ?? 0) + safeAdd) * 100) / 100;
        return {
          ...item,
          stock: nextStock,
          receivedToday: nextReceived,
          history: [
            {
              id: `h-${Date.now()}-${item.id}`,
              date: stamp,
              change: `+${safeAdd} ${item.unit}`,
              note: `Stock Received (Balance: ${nextStock} ${item.unit})`,
            },
            ...item.history,
          ],
        };
      })
    );
    if (target) {
      setLastStockUpdate({
        timestamp: stamp,
        items: [
          {
            name: target.kannadaName,
            added: safeAdd,
            unit: target.unit,
            prevStock,
            newBalance,
          },
        ],
      });
      const msg = `${target.kannadaName} +${safeAdd} ${target.unit} ಸೇರಿಸಲಾಗಿದೆ · ಈಗ ಒಟ್ಟು ಬಾಕಿ: ${newBalance} ${target.unit}`;
      showToast(msg, 'success');
    }
  };

  const adjustStock = (itemId: string, delta: number) => {
    setInventory((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const next = Math.max(0, Math.round((item.stock + delta) * 100) / 100);
        const appliedDelta = Math.round((next - item.stock) * 100) / 100;
        if (appliedDelta === 0) return item;
        return {
          ...item,
          stock: next,
          ...(appliedDelta > 0
            ? {
                receivedToday: Math.round(((item.receivedToday ?? 0) + appliedDelta) * 100) / 100,
              }
            : {
                openingStock: Math.max(
                  0,
                  Math.round(((item.openingStock ?? item.stock) + appliedDelta) * 100) / 100
                ),
              }),
        };
      })
    );
  };

  const updateItemPrice = (
    itemId: string,
    sellingPrice: number,
    costPrice: number | null,
    source: 'Voice Update' | 'Manual Edit' | 'Weekly Market' = 'Manual Edit'
  ) => {
    const stamp = formatDateTimeStamp();
    setInventory((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const previousPrice = item.sellingPrice;
        const delta = Math.round((sellingPrice - previousPrice) * 100) / 100;
        const newRateEntry = {
          id: `rh-${Date.now()}-${item.id}`,
          date: stamp,
          previousPrice,
          newPrice: sellingPrice,
          delta,
          source,
        };
        return {
          ...item,
          sellingPrice,
          costPrice,
          rateUpdatedAt: stamp,
          rateHistory: [newRateEntry, ...(item.rateHistory ?? [])].slice(0, 15),
        };
      })
    );
    const item = inventory.find((i) => i.id === itemId);
    if (item) {
      const diff = Math.round((sellingPrice - item.sellingPrice) * 100) / 100;
      const arrow = diff > 0 ? `▲ +₹${diff}` : diff < 0 ? `▼ -₹${Math.abs(diff)}` : 'Updated';
      showToast(
        `${item.shortKannadaTag} ದರ: ₹${sellingPrice}/${item.unit} (${arrow})`,
        'success'
      );
    } else {
      showToast(`ಬೆಲೆ ನವೀಕರಿಸಲಾಗಿದೆ: ₹${sellingPrice}`, 'success');
    }
  };

  const updateReorderThreshold = (itemId: string, reorderAt: number) => {
    const safeThreshold = Math.max(0, Math.round(reorderAt * 100) / 100);
    setInventory((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, reorderAt: safeThreshold } : item))
    );
    const target = inventory.find((i) => i.id === itemId);
    if (target) {
      showToast(
        `${target.shortKannadaTag} ಮರು-ಆರ್ಡರ್ ಮಿತಿ: ${safeThreshold} ${target.unit} (Reorder at ${safeThreshold} ${target.unit})`,
        'success'
      );
    } else {
      showToast(`Reorder threshold updated to ${safeThreshold}`, 'success');
    }
  };

  const addNewInventoryItem = (
    itemData: Omit<InventoryItem, 'id' | 'history' | 'aliases'>
  ) => {
    const duplicate =
      findMatchingInventoryItem(inventory, itemData.englishName) ||
      findMatchingInventoryItem(inventory, itemData.kannadaName);
    if (duplicate) {
      restockItem(duplicate.id, Math.max(0, itemData.stock));
      return;
    }

    const stamp = formatDateTimeStamp();
    const safeStock = Math.max(0, Math.round(itemData.stock * 100) / 100);
    const id = `item-${Date.now()}`;
    const newItem: InventoryItem = {
      ...itemData,
      stock: safeStock,
      openingStock: safeStock,
      receivedToday: 0,
      soldToday: 0,
      id,
      soldInPeriod: 0,
      trackingDays: 7,
      rateUpdatedAt: stamp,
      rateHistory: [
        {
          id: `rh-${Date.now()}`,
          date: stamp,
          previousPrice: itemData.sellingPrice,
          newPrice: itemData.sellingPrice,
          delta: 0,
          source: 'Manual Edit',
        },
      ],
      aliases: Array.from(
        new Set([
          itemData.englishName.toLowerCase(),
          itemData.kannadaName.toLowerCase(),
          itemData.shortKannadaTag.toLowerCase(),
        ])
      ),
      history: [
        {
          id: `h-${Date.now()}`,
          date: stamp,
          change: `+${safeStock} ${itemData.unit}`,
          note: 'Opening Stock Added',
        },
      ],
    };
    setInventory((prev) => [newItem, ...prev]);
    setLastStockUpdate({
      timestamp: stamp,
      items: [
        {
          name: newItem.kannadaName,
          added: safeStock,
          unit: newItem.unit,
          prevStock: 0,
          newBalance: safeStock,
        },
      ],
    });
    showToast(
      `ಹೊಸ ಸರಕು ${newItem.kannadaName}: +${safeStock} ${newItem.unit} ಸೇರಿಸಲಾಗಿದೆ · ಒಟ್ಟು ಬಾಕಿ: ${safeStock} ${newItem.unit}`,
      'success'
    );
  };

  const confirmBill = (paymentMode: PaymentMode, customerName?: string) => {
    if (cart.length === 0) return;

    const lineItems: BillLineItem[] = cart
      .map((c): BillLineItem | null => {
        const product = inventory.find((i) => i.id === c.itemId);
        if (!product) return null;
        return {
          itemId: product.id,
          kannadaName: product.kannadaName,
          englishName: product.englishName,
          unit: product.unit,
          quantity: c.quantity,
          rate: product.sellingPrice,
          costPrice: product.costPrice,
          total: Math.round(product.sellingPrice * c.quantity * 100) / 100,
        };
      })
      .filter((x): x is BillLineItem => x !== null);

    const subtotal = Math.round(lineItems.reduce((sum, li) => sum + li.total, 0) * 100) / 100;
    const discount = 0;
    const grandTotal = subtotal;

    const now = new Date();
    const todayIso = toLocalDateKey(now);
    const todayDayKey = getLocalDayKey(now);
    const stamp = formatDateTimeStamp();
    const existingBill = editingBillId ? bills.find((b) => b.id === editingBillId) : undefined;

    if (existingBill) {
      // 1. Adjust inventory only by net quantity delta (never allow negative stock)
      setInventory((prev) =>
        prev.map((inv) => {
          const oldQty = existingBill.items.find((li) => li.itemId === inv.id)?.quantity ?? 0;
          const newQty = lineItems.find((li) => li.itemId === inv.id)?.quantity ?? 0;
          const rawDelta = Math.round((newQty - oldQty) * 100) / 100;
          if (rawDelta === 0) return inv;
          const appliedDelta = rawDelta > 0 ? Math.min(inv.stock, rawDelta) : rawDelta;
          const nextStock = Math.max(0, Math.round((inv.stock - appliedDelta) * 100) / 100);
          const nextSoldToday = Math.max(
            0,
            Math.round(((inv.soldToday ?? 0) + appliedDelta) * 100) / 100
          );
          const nextSold = Math.max(
            0,
            Math.round(((inv.soldInPeriod ?? 0) + appliedDelta) * 100) / 100
          );
          return {
            ...inv,
            stock: nextStock,
            soldToday: nextSoldToday,
            soldInPeriod: nextSold,
            history: [
              {
                id: `h-${Date.now()}-${inv.id}`,
                date: stamp,
                change:
                  appliedDelta > 0
                    ? `-${appliedDelta} ${inv.unit}`
                    : `+${Math.abs(appliedDelta)} ${inv.unit}`,
                note: `Updated Bill ${existingBill.id}`,
              },
              ...inv.history,
            ],
          };
        })
      );

      const updatedBill: BillRecord = {
        ...existingBill,
        createdAt: `${stamp} (Updated)`,
        dateIso: existingBill.dateIso ?? parseBillLocalDateKey(existingBill) ?? todayIso,
        status: existingBill.status ?? 'completed',
        items: lineItems,
        subtotal,
        discount,
        grandTotal,
        paymentMode,
        paymentRef:
          paymentMode === 'UPI'
            ? existingBill.paymentRef ||
              `${Math.floor(400000000000 + Math.random() * 90000000000)}`
            : undefined,
        customerName,
      };

      setBills((prev) => prev.map((b) => (b.id === existingBill.id ? updatedBill : b)));
      setActiveReceipt(updatedBill);
      setReceiptWasUpdated(true);
      setEditingBillId(null);
      setCart([]);
      setRecentlyAddedMap({});
      setListJustUpdated(false);
      setPrevView('billing');
      setCurrentView('receipt');
      showToast(`ಬಿಲ್ ${existingBill.id} ನವೀಕರಿಸಲಾಗಿದೆ! (Bill Updated)`, 'success');
      return;
    }

    const maxExistingNum = bills.reduce((maxVal, b) => {
      const m = b.id.match(/(\d+)/g);
      const last = m ? parseInt(m[m.length - 1], 10) : 0;
      return !Number.isNaN(last) && last > maxVal ? last : maxVal;
    }, 841);
    const nextBillNum = Math.max(842, maxExistingNum + 1);
    const billId = `#MGS-2025-0${nextBillNum}`;

    const newBill: BillRecord = {
      id: billId,
      createdAt: stamp,
      dateIso: todayIso,
      status: 'completed',
      dayKey: todayDayKey,
      items: lineItems,
      subtotal,
      discount,
      grandTotal,
      paymentMode,
      paymentRef: paymentMode === 'UPI' ? `${Math.floor(400000000000 + Math.random() * 90000000000)}` : undefined,
      customerName,
    };

    // 1. Deduct exact sold stock & update soldToday counter (never allow stock < 0)
    setInventory((prev) =>
      prev.map((inv) => {
        const sold = lineItems.find((li) => li.itemId === inv.id);
        if (!sold) return inv;
        const actualDeduct = Math.min(inv.stock, sold.quantity);
        const nextStock = Math.max(0, Math.round((inv.stock - actualDeduct) * 100) / 100);
        const nextSoldToday = Math.round(((inv.soldToday ?? 0) + actualDeduct) * 100) / 100;
        const nextSold = Math.round(((inv.soldInPeriod ?? 0) + actualDeduct) * 100) / 100;
        return {
          ...inv,
          stock: nextStock,
          soldToday: nextSoldToday,
          soldInPeriod: nextSold,
          history: [
            {
              id: `h-${Date.now()}-${inv.id}`,
              date: stamp,
              change: `-${actualDeduct} ${inv.unit}`,
              note: `Bill ${billId} (Balance: ${nextStock} ${inv.unit})`,
            },
            ...inv.history,
          ],
        };
      })
    );

    // 2. Save bill (weeklySales & todaySummary recompute directly from bills), clear cart, open receipt
    setBills((prev) => [newBill, ...prev]);
    setActiveReceipt(newBill);
    setReceiptWasUpdated(false);
    setCart([]);
    setRecentlyAddedMap({});
    setListJustUpdated(false);
    setPrevView('billing');
    setCurrentView('receipt');
    showToast(`ಬಿಲ್ ${billId} ದೃಢೀಕರಿಸಲಾಗಿದೆ! (Bill Confirmed)`, 'success');
  };

  const applyParsedVoiceResult = (
    rawText: string,
    result: ParsedVoiceResult,
    confirmContext?: { summaryNative: string; summaryRoman: string }
  ) => {
    setLastTranscript(`“${rawText}”`);
    let finalReplyText = result.replyText;
    let romanSpeechText = result.replyText;

    const exactTime = formatExactTime();
    const shortDate = formatShortDate();
    const fullStamp = `${shortDate}, ${exactTime}`;
    let convType: VoiceConversationItem['type'] = 'info';
    let miniTag: VoiceConversationItem['miniTag'] | undefined;
    let stockMeter: VoiceConversationItem['stockMeter'] | undefined;
    let salesSnapshot: VoiceConversationItem['salesSnapshot'] | undefined;
    let addedCartAmount = 0;

    if (result.intent === 'ADD_TO_CART' && result.items?.length) {
      convType = 'cart_add';
      let totalAddedAmt = 0;
      const labels: string[] = [];
      const addedEntries: { itemId: string; quantity: number }[] = [];
      const newlyCreatedInventory: InventoryItem[] = [];

      for (const entry of result.items) {
        let inv = inventory.find((i) => i.id === entry.itemId);
        if (!inv && entry.itemName) {
          // Auto-create custom spoken grocery item so 10+ spoken items are NEVER dropped
          const unit = entry.unit || 'pkt';
          const price = entry.estimatedPrice && entry.estimatedPrice > 0 ? entry.estimatedPrice : 40;
          const customItem: InventoryItem = {
            id: entry.itemId,
            kannadaName: entry.itemName,
            englishName: entry.itemName,
            shortKannadaTag: entry.itemName.split(' ')[0],
            category: 'daily',
            unit,
            sellingPrice: price,
            costPrice: null,
            stock: 25,
            maxCapacity: 50,
            reorderAt: 5,
            quickRestockAmount: 10,
            quickRestockLabel: `+ 10 ${unit}`,
            image: '',
            aliases: [entry.itemName.toLowerCase()],
            history: [
              {
                id: `h-${Date.now()}-${entry.itemId}`,
                date: fullStamp,
                change: `+25 ${unit}`,
                note: 'Added by Voice Billing',
              },
            ],
            soldInPeriod: 0,
            trackingDays: 7,
            rateUpdatedAt: fullStamp,
            rateHistory: [
              {
                id: `rh-${Date.now()}-${entry.itemId}`,
                date: fullStamp,
                previousPrice: price,
                newPrice: price,
                delta: 0,
                source: 'Voice Update',
              },
            ],
          };
          newlyCreatedInventory.push(customItem);
          inv = customItem;
        }
        if (inv) {
          const qty = entry.quantity && entry.quantity > 0 ? entry.quantity : 1;
          addedEntries.push({ itemId: inv.id, quantity: qty });
          totalAddedAmt += Math.round(inv.sellingPrice * qty * 100) / 100;
          labels.push(`${inv.shortKannadaTag} ${qty}${inv.unit}`);
        }
      }

      addedCartAmount = Math.round(totalAddedAmt * 100) / 100;

      if (newlyCreatedInventory.length > 0) {
        setInventory((prev) => {
          const existingIds = new Set(prev.map((i) => i.id));
          const uniqueNew = newlyCreatedInventory.filter((n) => !existingIds.has(n.id));
          return uniqueNew.length > 0 ? [...uniqueNew, ...prev] : prev;
        });
      }

      if (addedEntries.length > 0) {
        setLastListedAt(exactTime);
        setLastListedDate(shortDate);
        setCart((prev) => {
          const next = [...prev];
          for (const added of addedEntries) {
            const idx = next.findIndex((c) => c.itemId === added.itemId);
            if (idx >= 0) {
              next[idx] = {
                ...next[idx],
                quantity: Math.round((next[idx].quantity + added.quantity) * 100) / 100,
                listedAt: exactTime,
                listedDate: shortDate,
              };
            } else {
              next.push({
                itemId: added.itemId,
                quantity: added.quantity,
                listedAt: exactTime,
                listedDate: shortDate,
              });
            }
          }
          return next;
        });

        markItemsRecentlyAdded(addedEntries);

        showToast(
          `${addedEntries.length} items listed (${shortDate}, ${exactTime}): ${labels.slice(0, 4).join(', ')}${
            labels.length > 4 ? ` +${labels.length - 4} more` : ''
          }`,
          'success'
        );

        miniTag = {
          label: `${labels.join(' + ')} · ${fullStamp}`,
          amount: `₹${totalAddedAmt.toFixed(2)}`,
        };
      }
    } else if (result.intent === 'CHECK_STOCK') {
      convType = 'stock_check';
      const queryType = result.stockQueryType || 'available';
      const activeLang = languageRef.current;

      if (queryType === 'out_of_stock') {
        const outItems = inventory
          .filter((i) => i.stock <= 0)
          .map((i) => ({
            itemId: i.id,
            kannadaName: i.kannadaName,
            englishName: i.englishName,
            stock: i.stock,
            reorderAt: i.reorderAt,
            unit: i.unit,
          }));
        const msg = buildStockAlertListSpeech(
          'out_of_stock',
          outItems,
          inventory.length,
          activeLang
        );
        finalReplyText = msg.nativeText;
        romanSpeechText = msg.romanText;
      } else if (queryType === 'low_stock') {
        const lowItems = inventory
          .filter((i) => i.stock < i.reorderAt)
          .map((i) => ({
            itemId: i.id,
            kannadaName: i.kannadaName,
            englishName: i.englishName,
            stock: i.stock,
            reorderAt: i.reorderAt,
            unit: i.unit,
          }));
        const msg = buildStockAlertListSpeech(
          'low_stock',
          lowItems,
          inventory.length,
          activeLang
        );
        finalReplyText = msg.nativeText;
        romanSpeechText = msg.romanText;
      } else if (queryType === 'sold_today') {
        const targetId = result.items?.[0]?.itemId;
        const inv = targetId ? inventory.find((i) => i.id === targetId) : undefined;
        if (inv) {
          const soldToday = inv.soldToday ?? 0;
          const opening = inv.openingStock ?? inv.stock + soldToday;
          stockMeter = {
            capacityLabel: `Opening: ${opening} ${inv.unit} · Sold Today: ${soldToday} ${inv.unit}`,
            remainingLabel: `${inv.stock} ${inv.unit} left`,
            percent: Math.min(100, Math.round((inv.stock / Math.max(1, inv.maxCapacity)) * 100)),
          };
          const msg = buildSoldTodaySpeech(
            {
              itemId: inv.id,
              kannadaName: inv.kannadaName,
              englishName: inv.englishName,
              soldToday,
              stock: inv.stock,
              unit: inv.unit,
            },
            [],
            activeLang
          );
          finalReplyText = msg.nativeText;
          romanSpeechText = msg.romanText;
        } else {
          const topSold = inventory
            .filter((i) => (i.soldToday ?? 0) > 0)
            .map((i) => ({
              itemId: i.id,
              kannadaName: i.kannadaName,
              englishName: i.englishName,
              soldToday: i.soldToday ?? 0,
              unit: i.unit,
            }));
          const msg = buildSoldTodaySpeech(null, topSold, activeLang);
          finalReplyText = msg.nativeText;
          romanSpeechText = msg.romanText;
        }
      } else if (queryType === 'summary' || !result.items?.length) {
        const lowItems = inventory
          .filter((i) => i.stock < i.reorderAt)
          .map((i) => ({
            itemId: i.id,
            kannadaName: i.kannadaName,
            englishName: i.englishName,
            stock: i.stock,
            reorderAt: i.reorderAt,
            unit: i.unit,
          }));
        const msg = buildStockAlertListSpeech(
          'summary',
          lowItems,
          inventory.length,
          activeLang
        );
        finalReplyText = msg.nativeText;
        romanSpeechText = msg.romanText;
      } else {
        const inv = inventory.find((i) => i.id === result.items![0].itemId);
        if (inv) {
          const days = inv.trackingDays || 7;
          const sold = inv.soldInPeriod ?? 0;
          const soldToday = inv.soldToday ?? 0;
          const dailyAvg = days > 0 && sold > 0 ? sold / days : 0;
          const daysLeft = dailyAvg > 0 ? Math.max(0, Math.round(inv.stock / dailyAvg)) : null;
          stockMeter = {
            capacityLabel: `Sold Today: ${soldToday} ${inv.unit} · ${days}d Used: ${sold} ${inv.unit}`,
            remainingLabel: `${inv.stock} / ${inv.maxCapacity} ${inv.unit}`,
            percent: Math.min(100, Math.round((inv.stock / inv.maxCapacity) * 100)),
          };
          const stockSpeech = buildStockInquirySpeech(
            {
              itemId: inv.id,
              kannadaName: inv.kannadaName,
              englishName: inv.englishName,
              stock: inv.stock,
              unit: inv.unit,
              sellingPrice: inv.sellingPrice,
              sold,
              days,
              daysLeft,
            },
            activeLang
          );
          finalReplyText = stockSpeech.nativeText;
          romanSpeechText = stockSpeech.romanText;
        }
      }
    } else if (result.intent === 'SALES_SUMMARY') {
      convType = 'sales_summary';
      salesSnapshot = { cash: cashTotal, upi: upiTotal };
      const salesSpeech = buildSalesSummarySpeech(
        todaySales,
        todayBills,
        todayProfit,
        languageRef.current
      );
      finalReplyText = salesSpeech.nativeText;
      romanSpeechText = salesSpeech.romanText;
    } else if (result.intent === 'UPDATE_PRICE' && result.items?.length) {
      convType = 'price_update';
      const rateChangesSummary: string[] = [];
      const newRateInventoryItems: InventoryItem[] = [];
      const resolvedUpdates = new Map<string, number>();

      for (const entry of result.items) {
        const existing = inventory.find((i) => i.id === entry.itemId);
        if (existing) {
          let targetPrice = existing.sellingPrice;
          if (typeof entry.newPrice === 'number' && entry.newPrice > 0) {
            targetPrice = Math.round(entry.newPrice * 100) / 100;
          } else if (typeof entry.priceDelta === 'number' && entry.priceDelta !== 0) {
            targetPrice = Math.max(1, Math.round((existing.sellingPrice + entry.priceDelta) * 100) / 100);
          } else {
            continue;
          }
          resolvedUpdates.set(existing.id, targetPrice);
          const diff = Math.round((targetPrice - existing.sellingPrice) * 100) / 100;
          const trend = diff > 0 ? `▲+₹${diff}` : diff < 0 ? `▼-₹${Math.abs(diff)}` : '=';
          rateChangesSummary.push(`${existing.shortKannadaTag} ₹${targetPrice}/${existing.unit} (${trend})`);
        } else if (entry.itemName && ((entry.newPrice ?? 0) > 0 || (entry.estimatedPrice ?? 0) > 0)) {
          const price = entry.newPrice || entry.estimatedPrice || 40;
          const unit = entry.unit || 'kg';
          newRateInventoryItems.push({
            id: entry.itemId,
            kannadaName: entry.itemName,
            englishName: entry.itemName,
            shortKannadaTag: entry.itemName.split(' ')[0],
            category: 'grains',
            unit,
            sellingPrice: price,
            costPrice: null,
            stock: 20,
            maxCapacity: 50,
            reorderAt: 5,
            quickRestockAmount: 10,
            quickRestockLabel: `+ 10 ${unit}`,
            image: '',
            aliases: [entry.itemName.toLowerCase()],
            soldInPeriod: 0,
            trackingDays: 7,
            rateUpdatedAt: fullStamp,
            rateHistory: [
              {
                id: `rh-${Date.now()}-${entry.itemId}`,
                date: fullStamp,
                previousPrice: price,
                newPrice: price,
                delta: 0,
                source: 'Voice Update',
              },
            ],
            history: [
              {
                id: `h-${Date.now()}-${entry.itemId}`,
                date: fullStamp,
                change: `+20 ${unit}`,
                note: 'Added via Voice Rate Update',
              },
            ],
          });
          rateChangesSummary.push(`${entry.itemName} ₹${price}/${unit}`);
        }
      }

      if (resolvedUpdates.size > 0 || newRateInventoryItems.length > 0) {
        setInventory((prev) => {
          const updated = prev.map((inv) => {
            const nextPrice = resolvedUpdates.get(inv.id);
            if (nextPrice === undefined) return inv;
            const prevPrice = inv.sellingPrice;
            const delta = Math.round((nextPrice - prevPrice) * 100) / 100;
            return {
              ...inv,
              sellingPrice: nextPrice,
              rateUpdatedAt: fullStamp,
              rateHistory: [
                {
                  id: `rh-${Date.now()}-${inv.id}`,
                  date: fullStamp,
                  previousPrice: prevPrice,
                  newPrice: nextPrice,
                  delta,
                  source: 'Voice Update' as const,
                },
                ...(inv.rateHistory ?? []),
              ].slice(0, 15),
            };
          });
          const existingIds = new Set(updated.map((u) => u.id));
          const uniqueNew = newRateInventoryItems.filter((n) => !existingIds.has(n.id));
          return uniqueNew.length > 0 ? [...uniqueNew, ...updated] : updated;
        });

        const msg = `${rateChangesSummary.join(', ')} · ${shortDate}`;
        showToast(`ದರ ನವೀಕರಿಸಲಾಗಿದೆ: ${msg}`, 'success');
        miniTag = {
          label: `Rates Updated @ ${fullStamp}`,
          amount: `${rateChangesSummary.length} item${rateChangesSummary.length > 1 ? 's' : ''}`,
        };
      }
    } else if (result.intent === 'ADD_STOCK' && result.items?.length) {
      convType = 'stock_check';
      const stockAdds: {
        id: string;
        qty: number;
        name: string;
        unit: string;
        prevStock: number;
        newBalance: number;
        newPrice?: number;
      }[] = [];
      const newStockInventoryItems: InventoryItem[] = [];

      for (const entry of result.items) {
        const existing =
          inventory.find((i) => i.id === entry.itemId) ||
          (entry.itemName ? findMatchingInventoryItem(inventory, entry.itemName) : undefined);
        if (existing) {
          const qty = entry.quantity && entry.quantity > 0 ? entry.quantity : existing.quickRestockAmount;
          const prevStock = existing.stock;
          const newBalance = Math.round((prevStock + qty) * 100) / 100;
          stockAdds.push({
            id: existing.id,
            qty,
            name: existing.kannadaName,
            unit: existing.unit,
            prevStock,
            newBalance,
            newPrice: typeof entry.newPrice === 'number' && entry.newPrice > 0 ? entry.newPrice : undefined,
          });
        } else {
          const derivedItemName =
            entry.itemName?.trim() ||
            (entry.itemId && entry.itemId !== 'custom'
              ? entry.itemId
                  .replace(/^custom-/, '')
                  .replace(/[-_]+/g, ' ')
                  .replace(/\b[a-z]/g, (c) => c.toUpperCase())
              : '');
          if (derivedItemName) {
            const qty = Math.max(0, entry.quantity && entry.quantity > 0 ? entry.quantity : 10);
            const unit = entry.unit || 'kg';
            const price =
              typeof entry.newPrice === 'number' && entry.newPrice > 0
                ? entry.newPrice
                : typeof entry.estimatedPrice === 'number' && entry.estimatedPrice > 0
                ? entry.estimatedPrice
                : 50;
            const costPrice =
              typeof entry.costPrice === 'number' && entry.costPrice > 0 ? entry.costPrice : null;
            const reorderAt =
              typeof entry.reorderAt === 'number' && entry.reorderAt >= 0
                ? entry.reorderAt
                : Math.max(5, Math.round(qty * 0.25));
            const firstToken = derivedItemName.split(' ')[0];
            const customInv: InventoryItem = {
              id: entry.itemId === 'custom' ? `custom-${Date.now()}` : entry.itemId,
              kannadaName: derivedItemName,
              englishName: derivedItemName,
              shortKannadaTag: firstToken,
              category: 'grains',
              unit,
              sellingPrice: price,
              costPrice,
              stock: qty,
              openingStock: qty,
              receivedToday: 0,
              soldToday: 0,
              maxCapacity: Math.max(50, qty * 2),
              reorderAt,
              quickRestockAmount: 10,
              quickRestockLabel: `+ 10 ${unit}`,
              image: '',
              aliases: Array.from(
                new Set([
                  derivedItemName.toLowerCase(),
                  ...(firstToken.length >= 3 ? [firstToken.toLowerCase()] : []),
                ])
              ),
              soldInPeriod: 0,
              trackingDays: 7,
              rateUpdatedAt: fullStamp,
              rateHistory: [
                {
                  id: `rh-${Date.now()}-${entry.itemId}`,
                  date: fullStamp,
                  previousPrice: price,
                  newPrice: price,
                  delta: 0,
                  source: 'Voice Update',
                },
              ],
              history: [
                {
                  id: `h-${Date.now()}-${entry.itemId}`,
                  date: fullStamp,
                  change: `+${qty} ${unit}`,
                  note: `New Item Added by Voice (Balance: ${qty} ${unit})`,
                },
              ],
            };
            newStockInventoryItems.push(customInv);
            stockAdds.push({
              id: customInv.id,
              qty,
              name: customInv.kannadaName,
              unit,
              prevStock: 0,
              newBalance: qty,
            });
          }
        }
      }

      if (stockAdds.length > 0) {
        setInventory((prev) => {
          const updated = prev.map((inv) => {
            const match = stockAdds.find((s) => s.id === inv.id);
            if (!match) return inv;
            const nextPrice = match.newPrice ?? inv.sellingPrice;
            const priceChanged = match.newPrice !== undefined && match.newPrice !== inv.sellingPrice;
            const priceDelta = priceChanged ? Math.round((nextPrice - inv.sellingPrice) * 100) / 100 : 0;
            const nextReceived = Math.round(((inv.receivedToday ?? 0) + match.qty) * 100) / 100;
            return {
              ...inv,
              stock: match.newBalance,
              receivedToday: nextReceived,
              sellingPrice: nextPrice,
              ...(priceChanged
                ? {
                    rateUpdatedAt: fullStamp,
                    rateHistory: [
                      {
                        id: `rh-${Date.now()}-${inv.id}`,
                        date: fullStamp,
                        previousPrice: inv.sellingPrice,
                        newPrice: nextPrice,
                        delta: priceDelta,
                        source: 'Voice Update' as const,
                      },
                      ...(inv.rateHistory ?? []),
                    ].slice(0, 15),
                  }
                : {}),
              history: [
                {
                  id: `h-${Date.now()}-${inv.id}`,
                  date: fullStamp,
                  change: `+${match.qty} ${inv.unit}`,
                  note: `Voice Stock Received (Balance: ${match.newBalance} ${inv.unit})`,
                },
                ...inv.history,
              ],
            };
          });
          const existingIds = new Set(updated.map((u) => u.id));
          const uniqueNew = newStockInventoryItems.filter((n) => !existingIds.has(n.id));
          return uniqueNew.length > 0 ? [...uniqueNew, ...updated] : updated;
        });

        setLastStockUpdate({
          timestamp: fullStamp,
          items: stockAdds.map((s) => ({
            name: s.name,
            added: s.qty,
            unit: s.unit,
            prevStock: s.prevStock,
            newBalance: s.newBalance,
          })),
        });

        finalReplyText = stockAdds
          .map(
            (s) =>
              `${s.name}: +${s.qty} ${s.unit} ಸೇರಿಸಲಾಗಿದೆ (ಒಟ್ಟು ಬಾಕಿ: ${s.newBalance} ${s.unit})`
          )
          .join(', ');

        const primary = stockAdds[0];
        const primaryCap = Math.max(50, primary.newBalance);
        stockMeter = {
          capacityLabel: `ಹಿಂದಿನದು ${primary.prevStock} + ${primary.qty} ${primary.unit} ಸೇರಿಸಲಾಗಿದೆ`,
          remainingLabel: `ಒಟ್ಟು ಬಾಕಿ: ${primary.newBalance} ${primary.unit}`,
          percent: Math.min(100, Math.round((primary.newBalance / primaryCap) * 100)),
        };

        miniTag = {
          label: stockAdds.map((s) => `${s.name} +${s.qty}${s.unit}`).join(' · '),
          amount: `ಬಾಕಿ: ${primary.newBalance} ${primary.unit}`,
        };

        showToast(finalReplyText, 'success');
      }
    }

    if (
      confirmContext &&
      (result.intent === 'ADD_TO_CART' ||
        result.intent === 'ADD_STOCK' ||
        result.intent === 'UPDATE_PRICE')
    ) {
      if (result.intent === 'ADD_TO_CART') {
        const confirmedSpeech = buildBillConfirmedSpeech(languageRef.current);
        finalReplyText = confirmedSpeech.nativeText;
        romanSpeechText = confirmedSpeech.romanText;
      } else {
        const existingTotal = cart.reduce((sum, c) => {
          const inv = inventory.find((i) => i.id === c.itemId);
          return sum + (inv ? inv.sellingPrice * c.quantity : 0);
        }, 0);
        const nextCartTotal = Math.round((existingTotal + addedCartAmount) * 100) / 100;
        const confirmedSpeech = buildConfirmedResultSpeech(
          result.intent,
          confirmContext.summaryNative,
          confirmContext.summaryRoman,
          nextCartTotal,
          languageRef.current
        );
        finalReplyText = confirmedSpeech.nativeText;
        romanSpeechText = confirmedSpeech.romanText;
      }
    }

    setLastReply(finalReplyText);

    const newBubble: VoiceConversationItem = {
      id: `vc-${Date.now()}`,
      userText: `"${rawText}"`,
      timestamp: `${fullStamp} • Voice Input`,
      type: convType,
      assistantTitle: result.replyTitle,
      assistantBody: finalReplyText,
      miniTag,
      stockMeter,
      salesSnapshot,
    };

    setConversation((prev) => [newBubble, ...prev]);
    speakMessage(finalReplyText, romanSpeechText);
  };

  const mergeWithLocalMatchesIfNeeded = (
    rawText: string,
    aiResult: ParsedVoiceResult,
    mode: VoiceContextMode = 'billing',
    secondaryTranscript?: string
  ): ParsedVoiceResult => {
    if (isNoisyOrUnclearTranscript(rawText)) {
      const clarify = buildStockClarificationSpeech('unclear', languageRef.current);
      return {
        intent: 'GENERAL_INFO',
        stockClarificationNeeded: 'unclear',
        replyTitle: getUI(languageRef.current).voiceAssistantHeaderTitle,
        replyText: clarify.nativeText,
        transcript: rawText,
        source: aiResult.source,
      };
    }
    const localRes = parseVoiceCommandLocally(
      rawText,
      inventory,
      {
        todaySales,
        todayBills,
        todayProfit,
      },
      mode,
      languageRef.current
    );

    const secondaryRes =
      secondaryTranscript && secondaryTranscript.trim() !== rawText.trim()
        ? parseVoiceCommandLocally(
            secondaryTranscript,
            inventory,
            {
              todaySales,
              todayBills,
              todayProfit,
            },
            mode,
            languageRef.current
          )
        : null;

    // Combine items found in rawText local parse + secondary browser transcript local parse
    const combinedLocalItems = [...(localRes.items ?? [])];
    if (secondaryRes && secondaryRes.intent === localRes.intent && secondaryRes.items?.length) {
      for (const secItem of secondaryRes.items) {
        if (!combinedLocalItems.some((m) => m.itemId === secItem.itemId)) {
          combinedLocalItems.push(secItem);
        }
      }
    }
    const mergedLocalRes: ParsedVoiceResult =
      combinedLocalItems.length > 0
        ? { ...localRes, items: combinedLocalItems }
        : secondaryRes && secondaryRes.items?.length && localRes.intent === 'GENERAL_INFO'
        ? secondaryRes
        : localRes;

    // Prioritize explicit local safety guards, START_LIST, and 6-language low-stock/out-of-stock queries
    if (
      mergedLocalRes.stockClarificationNeeded === 'negative_qty' ||
      mergedLocalRes.stockClarificationNeeded === 'incompatible_unit' ||
      mergedLocalRes.intent === 'START_LIST' ||
      (mergedLocalRes.intent === 'CHECK_STOCK' &&
        (mergedLocalRes.stockQueryType === 'low_stock' ||
          mergedLocalRes.stockQueryType === 'out_of_stock'))
    ) {
      return { ...mergedLocalRes, source: aiResult.source };
    }

    // If in stock mode local parser explicitly detected missing quantity / missing item / unclear speech,
    // never let Gemini silently guess qty = 1 or convert an ambiguous command into a stock update
    if (
      mode === 'stock' &&
      mergedLocalRes.stockClarificationNeeded &&
      (mergedLocalRes.stockClarificationNeeded === 'missing_quantity' ||
        mergedLocalRes.stockClarificationNeeded === 'unclear' ||
        (mergedLocalRes.stockClarificationNeeded === 'missing_item' &&
          (!aiResult.items || aiResult.items.length === 0)))
    ) {
      return mergedLocalRes;
    }

    // On the Stock page, any spoken item+qty that was accidentally tagged ADD_TO_CART goes straight to ADD_STOCK
    if (mode === 'stock' && aiResult.intent === 'ADD_TO_CART' && aiResult.items?.length) {
      return {
        ...aiResult,
        intent: 'ADD_STOCK',
        replyTitle: 'ಸ್ಟಾಕ್ ಸೇರಿಸಲಾಗಿದೆ (Stock Added)',
      };
    }

    // If local parser detected ADD_STOCK (either because mode === 'stock' OR explicit stock/stack/serisi keywords),
    // make sure AI never drops it into GENERAL_INFO, CHECK_STOCK, ADD_TO_CART, or wrong rate-only UPDATE_PRICE
    if (mergedLocalRes.intent === 'ADD_STOCK' && mergedLocalRes.items?.length) {
      const hasStockQtyUnit =
        /(?:kg|kilo|pkt|packet|ltr|liter|bag|box|ಕೆಜಿ|ಪ್ಯಾಕೆಟ್|ಲೀಟರ್|ಚೀಲ|किलो|కిలో|கிலோ|കിലോ)/i.test(
          rawText
        );
      if (
        aiResult.intent === 'GENERAL_INFO' ||
        aiResult.intent === 'CHECK_STOCK' ||
        aiResult.intent === 'ADD_TO_CART' ||
        (aiResult.intent === 'UPDATE_PRICE' && hasStockQtyUnit) ||
        !aiResult.items?.length
      ) {
        return { ...mergedLocalRes, source: aiResult.source };
      }
      if (aiResult.intent === 'ADD_STOCK') {
        const merged = [...aiResult.items];
        for (const localItem of mergedLocalRes.items) {
          if (!merged.some((m) => m.itemId === localItem.itemId)) {
            merged.push(localItem);
          }
        }
        return { ...aiResult, items: merged };
      }
    }

    if (mergedLocalRes.intent === 'ADD_TO_CART' && mergedLocalRes.items?.length) {
      if (aiResult.intent === 'GENERAL_INFO' || !aiResult.items?.length) {
        return { ...mergedLocalRes, source: aiResult.source };
      }
      if (aiResult.intent === 'ADD_TO_CART') {
        const merged = [...aiResult.items];
        for (const localItem of mergedLocalRes.items) {
          if (!merged.some((m) => m.itemId === localItem.itemId)) {
            merged.push(localItem);
          }
        }
        return { ...aiResult, items: merged };
      }
    }
    return aiResult;
  };

  const clearConfirmTimer = () => {
    if (confirmTimeoutRef.current !== null) {
      window.clearTimeout(confirmTimeoutRef.current);
      confirmTimeoutRef.current = null;
    }
  };

  const scheduleConfirmListenAndTimeout = (pendingId: string) => {
    clearConfirmTimer();
    if (!pendingConfirmRef.current || pendingConfirmRef.current.id !== pendingId) return;

    // Automatically open mic for Yes/No confirmation after TTS prompt finishes
    if (!isTestMode) {
      window.setTimeout(() => {
        if (pendingConfirmRef.current?.id === pendingId) {
          setAutoListenKey((k) => k + 1);
        }
      }, 150);
    }

    confirmTimeoutRef.current = window.setTimeout(() => {
      if (pendingConfirmRef.current?.id === pendingId) {
        cancelPendingVoiceAction('timeout');
      }
    }, 45000);
  };

  const confirmPendingVoiceAction = (spokenConfirmText?: string) => {
    const pending = pendingConfirmRef.current;
    if (!pending || handledConfirmIdsRef.current.has(pending.id)) return;
    handledConfirmIdsRef.current.add(pending.id);
    clearConfirmTimer();
    pendingConfirmRef.current = null;
    setPendingVoiceConfirmation(null);
    setCancelMicKey((k) => k + 1);

    applyParsedVoiceResult(
      spokenConfirmText ? `${pending.rawText} (${spokenConfirmText})` : pending.rawText,
      pending.parsedResult,
      {
        summaryNative: pending.summaryNative,
        summaryRoman: pending.summaryRoman,
      }
    );
  };

  const declinePendingVoiceAction = (spokenText?: string) => {
    const pending = pendingConfirmRef.current;
    if (!pending) return;
    clearConfirmTimer();
    setCancelMicKey((k) => k + 1);

    // Keep the pending list available / visible so the shopkeeper can review or edit it
    const updatedPending: PendingVoiceConfirmation = {
      ...pending,
      status: 'declined',
    };
    pendingConfirmRef.current = updatedPending;
    setPendingVoiceConfirmation(updatedPending);

    const fullStamp = formatDateTimeStamp();
    const msg =
      pending.intent === 'ADD_TO_CART'
        ? buildBillDeclinedSpeech(languageRef.current)
        : buildCancellationSpeech('cancelled', languageRef.current);

    setLastTranscript(`“${spokenText || 'No'}”`);
    setLastReply(msg.nativeText);
    setConversation((prev) => [
      {
        id: `vc-decline-${Date.now()}`,
        userText: `"${spokenText || 'No'}"`,
        timestamp: `${fullStamp} • Confirmation`,
        type: 'info',
        assistantTitle: 'Items Not Added',
        assistantBody: msg.nativeText,
      },
      ...prev,
    ]);
    speakMessage(msg.nativeText, msg.romanText, { dedupeKey: `decline-${pending.id}` });
    showToast(msg.nativeText);
  };

  const cancelPendingVoiceAction = (reason: 'cancelled' | 'timeout' = 'cancelled', spokenText?: string) => {
    const pending = pendingConfirmRef.current;
    if (!pending || handledConfirmIdsRef.current.has(pending.id)) return;
    handledConfirmIdsRef.current.add(pending.id);
    clearConfirmTimer();
    pendingConfirmRef.current = null;
    setPendingVoiceConfirmation(null);
    setCancelMicKey((k) => k + 1);

    const msg = buildCancellationSpeech(reason, languageRef.current);
    const fullStamp = formatDateTimeStamp();
    setLastTranscript(`“${spokenText || (reason === 'timeout' ? 'Timeout' : 'No')}”`);
    setLastReply(msg.nativeText);
    setConversation((prev) => [
      {
        id: `vc-cancel-${Date.now()}`,
        userText: `"${spokenText || (reason === 'timeout' ? 'No response (timeout)' : 'Cancel')}"`,
        timestamp: `${fullStamp} • Confirmation`,
        type: 'info',
        assistantTitle: reason === 'timeout' ? 'Confirmation Timed Out' : 'Action Cancelled',
        assistantBody: msg.nativeText,
      },
      ...prev,
    ]);
    speakMessage(msg.nativeText, msg.romanText, { dedupeKey: `cancel-${pending.id}` });
    showToast(msg.nativeText);
  };

  const handleUpdatePendingConfirmationItems = (nextItems: PendingListItem[]) => {
    const pending = pendingConfirmRef.current;
    if (!pending || handledConfirmIdsRef.current.has(pending.id)) return;
    clearConfirmTimer();

    if (nextItems.length === 0) {
      cancelPendingVoiceAction('cancelled', 'Removed all items');
      return;
    }

    const activeLang = languageRef.current;
    const nativeParts: string[] = [];
    const romanParts: string[] = [];
    let grandTotal = 0;

    for (const row of nextItems) {
      const unitNative = formatUnitWord(row.unit, row.quantity, activeLang);
      const unitRoman = formatUnitWord(row.unit, row.quantity, 'en');
      nativeParts.push(`${row.quantity} ${unitNative} ${row.name}`);
      romanParts.push(`${row.quantity} ${unitRoman} ${row.englishName}`);
      grandTotal += row.itemTotal;
    }

    const roundedTotal = Math.round(grandTotal * 100) / 100;
    const summaryNative = nativeParts.join(', ');
    const summaryRoman = romanParts.join(', ');
    const question = buildConfirmationQuestion(
      'ADD_TO_CART',
      summaryNative,
      summaryRoman,
      roundedTotal,
      activeLang
    );

    const updatedPending: PendingVoiceConfirmation = {
      ...pending,
      items: nextItems,
      summaryNative,
      summaryRoman,
      projectedTotal: roundedTotal,
      questionNative: question.nativeText,
      questionRoman: question.romanText,
      parsedResult: {
        ...pending.parsedResult,
        items: nextItems.map((row) => ({
          itemId: row.itemId,
          itemName: row.englishName,
          quantity: row.quantity,
          unit: row.unit,
          estimatedPrice: row.unitPrice,
        })),
      },
    };

    pendingConfirmRef.current = updatedPending;
    setPendingVoiceConfirmation(updatedPending);
  };

  const handlePendingYesNoText = (rawText: string): boolean => {
    const pending = pendingConfirmRef.current;
    if (!pending) return false;

    const decision = parseYesNoUtterance(rawText);
    if (decision === 'yes') {
      confirmPendingVoiceAction(rawText);
      return true;
    }
    if (decision === 'no') {
      declinePendingVoiceAction(rawText);
      return true;
    }

    // Unclear reply while awaiting Yes/No: keep pending, speak clarification & re-open mic
    clearConfirmTimer();
    const unclearMsg =
      pending.intent === 'ADD_TO_CART'
        ? buildPleaseSayYesNoSpeech(languageRef.current)
        : buildCancellationSpeech('unclear', languageRef.current);

    setLastTranscript(`“${rawText}”`);
    setLastReply(unclearMsg.nativeText);
    speakMessage(unclearMsg.nativeText, unclearMsg.romanText, {
      dedupeKey: `unclear-${Date.now()}`,
      onEnd: () => scheduleConfirmListenAndTimeout(pending.id),
    });
    return true;
  };

  const preparePendingConfirmation = (
    rawText: string,
    resolved: ParsedVoiceResult,
    mode: VoiceContextMode,
    duplicateItemMatch?: { inv: InventoryItem; qty: number }
  ) => {
    const activeLang = languageRef.current;
    const nativeParts: string[] = [];
    const romanParts: string[] = [];
    const listItems: PendingListItem[] = [];
    let orderTotal = 0;

    (resolved.items || []).forEach((entry, index) => {
      const inv = inventory.find((i) => i.id === entry.itemId);
      const qty = entry.quantity && entry.quantity > 0 ? Math.round(entry.quantity * 100) / 100 : 1;
      const unit = inv?.unit || entry.unit || 'kg';
      const unitNative = formatUnitWord(unit, qty, activeLang);
      const unitRoman = formatUnitWord(unit, qty, 'en');
      const localName = inv
        ? getItemDisplayName(inv.id, inv.kannadaName, inv.englishName, activeLang)
        : entry.itemName || entry.itemId;
      const engName = inv ? inv.englishName.split('(')[0].trim() : entry.itemName || entry.itemId;

      if (resolved.intent === 'UPDATE_PRICE') {
        const targetRate =
          typeof entry.newPrice === 'number' && entry.newPrice > 0
            ? entry.newPrice
            : inv && typeof entry.priceDelta === 'number'
            ? Math.max(1, inv.sellingPrice + entry.priceDelta)
            : inv?.sellingPrice ?? 40;
        nativeParts.push(`${localName} ₹${targetRate}/${unitNative}`);
        romanParts.push(`${engName} ${targetRate} rupees per ${unit}`);
      } else {
        const price = inv?.sellingPrice ?? entry.estimatedPrice ?? 40;
        const itemTotal = Math.round(price * qty * 100) / 100;
        orderTotal += itemTotal;
        if (resolved.intent === 'ADD_TO_CART') {
          listItems.push({
            rowId: `row-${Date.now()}-${index}-${inv?.id || entry.itemId}`,
            itemId: inv?.id || entry.itemId,
            name: localName,
            englishName: engName,
            quantity: qty,
            unit,
            unitPrice: price,
            itemTotal,
            isCustom: !inv,
          });
        }
        if (!inv && resolved.intent === 'ADD_STOCK' && entry.costPrice && entry.reorderAt !== undefined) {
          nativeParts.push(
            `${qty} ${unitNative} ${localName} (Cost ₹${entry.costPrice}, Sell ₹${price}, Limit ${entry.reorderAt})`
          );
          romanParts.push(
            `${qty} ${unitRoman} ${engName} (Cost ${entry.costPrice}, Sell ${price}, Limit ${entry.reorderAt})`
          );
        } else {
          nativeParts.push(`${qty} ${unitNative} ${localName}`);
          romanParts.push(`${qty} ${unitRoman} ${engName}`);
        }
      }
    });

    const summaryNative = nativeParts.join(', ');
    const summaryRoman = romanParts.join(', ');
    const roundedOrderTotal = Math.round(orderTotal * 100) / 100;
    const question = duplicateItemMatch
      ? buildNewItemWizardPrompt(
          'duplicate',
          {
            name: getItemDisplayName(
              duplicateItemMatch.inv.id,
              duplicateItemMatch.inv.kannadaName,
              duplicateItemMatch.inv.englishName,
              activeLang
            ),
            qty: duplicateItemMatch.qty,
            unit: duplicateItemMatch.inv.unit,
            existingStock: duplicateItemMatch.inv.stock,
          },
          activeLang
        )
      : buildConfirmationQuestion(
          resolved.intent as 'ADD_TO_CART' | 'ADD_STOCK' | 'UPDATE_PRICE',
          summaryNative,
          summaryRoman,
          roundedOrderTotal,
          activeLang
        );

    const pendingId = `pvc-${Date.now()}`;
    const pendingObj: PendingVoiceConfirmation = {
      id: pendingId,
      intent: resolved.intent as 'ADD_TO_CART' | 'ADD_STOCK' | 'UPDATE_PRICE',
      rawText,
      parsedResult: resolved,
      mode,
      questionNative: question.nativeText,
      questionRoman: question.romanText,
      summaryNative,
      summaryRoman,
      projectedTotal: roundedOrderTotal,
      items: resolved.intent === 'ADD_TO_CART' ? listItems : undefined,
    };

    clearConfirmTimer();
    pendingConfirmRef.current = pendingObj;
    setPendingVoiceConfirmation(pendingObj);
    setLastTranscript(`“${rawText}”`);
    setLastReply(question.nativeText);
    setConversation((prev) => [
      {
        id: `vc-ask-${Date.now()}`,
        userText: `"${rawText}"`,
        timestamp: `${formatDateTimeStamp()} • Confirm`,
        type: 'info',
        assistantTitle: duplicateItemMatch ? 'Item Already Exists — Update Quantity?' : 'Confirm Voice Action',
        assistantBody: question.nativeText,
      },
      ...prev,
    ]);

    speakMessage(question.nativeText, question.romanText, {
      dedupeKey: pendingId,
      onEnd: () => scheduleConfirmListenAndTimeout(pendingId),
    });

    if (!isTestMode) {
      window.setTimeout(() => {
        if (pendingConfirmRef.current?.id === pendingId) {
          setAutoListenKey((k) => k + 1);
        }
      }, 4200);
    }
  };

  const advanceNewItemWizard = (draft: {
    id: string;
    rawText: string;
    name?: string;
    quantity?: number;
    unit: 'kg' | 'pkt' | 'ltr';
    costPrice?: number;
    sellingPrice?: number;
    reorderAt?: number;
  }) => {
    const activeLang = languageRef.current;
    let nextStep: PendingNewItemDraft['step'] | null = null;
    if (!draft.name) nextStep = 'name';
    else if (!draft.quantity || draft.quantity <= 0) nextStep = 'qty';
    else if (draft.costPrice === undefined) nextStep = 'cost';
    else if (draft.sellingPrice === undefined) nextStep = 'selling';
    else if (draft.reorderAt === undefined) nextStep = 'reorder';

    if (!nextStep) {
      pendingNewItemRef.current = null;
      setPendingNewItemDraft(null);
      setNewItemReplyInput('');
      const cleanName = draft.name!.trim();
      const slug = cleanName
        .toLowerCase()
        .replace(/[^a-z0-9\u0900-\u0D7F]+/g, '-')
        .replace(/^-|-$/g, '');
      const finalized: ParsedVoiceResult = {
        intent: 'ADD_STOCK',
        items: [
          {
            itemId: `custom-${slug || Date.now()}`,
            itemName: cleanName,
            unit: draft.unit,
            quantity: draft.quantity,
            costPrice: draft.costPrice,
            newPrice: draft.sellingPrice,
            estimatedPrice: draft.sellingPrice,
            reorderAt: draft.reorderAt,
          },
        ],
        replyTitle: 'Confirm New Stock Item',
        replyText: `${draft.quantity} ${draft.unit} ${cleanName}`,
        source: 'local',
      };
      preparePendingConfirmation(draft.rawText, finalized, 'stock');
      return;
    }

    const prompt = buildNewItemWizardPrompt(
      nextStep,
      { name: draft.name, unit: draft.unit },
      activeLang
    );
    const nextDraft: PendingNewItemDraft = {
      ...draft,
      step: nextStep,
      promptNative: prompt.nativeText,
      promptRoman: prompt.romanText,
    };
    pendingNewItemRef.current = nextDraft;
    setPendingNewItemDraft(nextDraft);
    setLastReply(prompt.nativeText);
    setConversation((prev) => [
      {
        id: `vc-new-${Date.now()}`,
        userText: `"${draft.rawText}"`,
        timestamp: `${formatDateTimeStamp()} • New Item`,
        type: 'info',
        assistantTitle: 'New Product Details Needed',
        assistantBody: prompt.nativeText,
      },
      ...prev,
    ]);
    speakMessage(prompt.nativeText, prompt.romanText, {
      dedupeKey: `wizard-${draft.id}-${nextStep}`,
      onEnd: () => {
        if (!isTestMode && pendingNewItemRef.current?.id === draft.id) {
          window.setTimeout(() => {
            if (pendingNewItemRef.current?.id === draft.id) {
              setAutoListenKey((k) => k + 1);
            }
          }, 150);
        }
      },
    });
  };

  const cancelNewItemWizard = () => {
    if (!pendingNewItemRef.current) return;
    pendingNewItemRef.current = null;
    setPendingNewItemDraft(null);
    setNewItemReplyInput('');
    setCancelMicKey((k) => k + 1);
    const msg = buildCancellationSpeech('cancelled', languageRef.current);
    setLastReply(msg.nativeText);
    speakMessage(msg.nativeText, msg.romanText);
  };

  const handleNewItemWizardReply = (rawText: string): boolean => {
    const draft = pendingNewItemRef.current;
    if (!draft) return false;
    const trimmed = rawText.trim();
    if (!trimmed) return true;

    if (parseYesNoUtterance(trimmed) === 'no') {
      cancelNewItemWizard();
      return true;
    }

    setLastTranscript(`“${trimmed}”`);
    const next = { ...draft, rawText: `${draft.rawText} · ${trimmed}` };

    if (draft.step === 'name') {
      const cleanedName = trimmed
        .replace(/\b(?:it is|called|name is|add|new|item)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const dup = findMatchingInventoryItem(inventory, cleanedName);
      if (dup) {
        pendingNewItemRef.current = null;
        setPendingNewItemDraft(null);
        const qty = draft.quantity && draft.quantity > 0 ? draft.quantity : dup.quickRestockAmount;
        preparePendingConfirmation(
          `${qty} ${dup.unit} ${dup.englishName}`,
          {
            intent: 'ADD_STOCK',
            items: [{ itemId: dup.id, quantity: qty }],
            replyTitle: 'Update Existing Item Stock',
            replyText: `${dup.kannadaName} +${qty} ${dup.unit}`,
            source: 'local',
          },
          'stock',
          { inv: dup, qty }
        );
        return true;
      }
      next.name = cleanedName.replace(/\b[a-z]/g, (c) => c.toUpperCase());
    } else if (draft.step === 'qty') {
      const numMatch = trimmed.match(/(\d+(?:\.\d+)?)/);
      const val = numMatch ? parseFloat(numMatch[1]) : NaN;
      if (Number.isNaN(val) || val <= 0) {
        speakMessage(draft.promptNative, draft.promptRoman, { dedupeKey: `retry-${Date.now()}` });
        return true;
      }
      next.quantity = val;
      if (/(?:pkt|packet|pack|ಪ್ಯಾಕೆಟ್)/i.test(trimmed)) next.unit = 'pkt';
      else if (/(?:ltr|lit|ಲೀಟರ್)/i.test(trimmed)) next.unit = 'ltr';
      else if (/(?:kg|kilo|ಕೆಜಿ)/i.test(trimmed)) next.unit = 'kg';
    } else if (draft.step === 'cost') {
      const numMatch = trimmed.match(/(\d+(?:\.\d+)?)/);
      const val = numMatch ? parseFloat(numMatch[1]) : NaN;
      if (Number.isNaN(val) || val <= 0) {
        speakMessage(draft.promptNative, draft.promptRoman, { dedupeKey: `retry-${Date.now()}` });
        return true;
      }
      next.costPrice = val;
    } else if (draft.step === 'selling') {
      const numMatch = trimmed.match(/(\d+(?:\.\d+)?)/);
      const val = numMatch ? parseFloat(numMatch[1]) : NaN;
      if (Number.isNaN(val) || val <= 0) {
        speakMessage(draft.promptNative, draft.promptRoman, { dedupeKey: `retry-${Date.now()}` });
        return true;
      }
      next.sellingPrice = val;
    } else if (draft.step === 'reorder') {
      const numMatch = trimmed.match(/(\d+(?:\.\d+)?)/);
      const val = numMatch ? parseFloat(numMatch[1]) : NaN;
      if (Number.isNaN(val) || val < 0) {
        speakMessage(draft.promptNative, draft.promptRoman, { dedupeKey: `retry-${Date.now()}` });
        return true;
      }
      next.reorderAt = val;
    }

    advanceNewItemWizard(next);
    return true;
  };

  const handleResolvedVoiceResult = (
    rawText: string,
    resolved: ParsedVoiceResult,
    mode: VoiceContextMode
  ): boolean => {
    // 1. If awaiting guided new-item details, handle the reply first
    if (pendingNewItemRef.current) {
      handleNewItemWizardReply(rawText);
      return true;
    }

    // 2. If awaiting Yes/No confirmation, interpret the spoken reply as confirmation/cancellation
    if (pendingConfirmRef.current) {
      handlePendingYesNoText(rawText);
      return true;
    }

    // 2a. Activate Customer Item List hands-free when "List Madu" / "Start list" is spoken
    if (resolved.intent === 'START_LIST') {
      const activation = buildListActivationSpeech(languageRef.current);
      const fullStamp = formatDateTimeStamp();
      setLastTranscript(`“${rawText}”`);
      setLastReply(activation.nativeText);
      setConversation((prev) => [
        {
          id: `vc-list-start-${Date.now()}`,
          userText: `"${rawText}"`,
          timestamp: `${fullStamp} • Customer Item List`,
          type: 'info',
          assistantTitle: getUI(languageRef.current).billListTitle,
          assistantBody: activation.nativeText,
        },
        ...prev,
      ]);
      navigateTo('billing');
      showToast(activation.nativeText, 'success');
      speakMessage(activation.nativeText, activation.romanText, {
        dedupeKey: `start-list-${Date.now()}`,
        onEnd: () => {
          if (!isTestMode) {
            window.setTimeout(() => {
              setAutoListenKey((k) => k + 1);
            }, 180);
          }
        },
      });
      return true;
    }

    // 2b. If voice input missed item/quantity or was unclear/noisy/negative/unit-mismatch, ask to repeat instead of guessing
    if (resolved.stockClarificationNeeded) {
      const targetItemId = resolved.items?.[0]?.itemId;
      const inv = targetItemId ? inventory.find((i) => i.id === targetItemId) : undefined;
      const dispName = inv
        ? getItemDisplayName(inv.id, inv.kannadaName, inv.englishName, languageRef.current)
            .split('(')[0]
            .trim()
        : undefined;
      const clarifyMsg = buildStockClarificationSpeech(
        resolved.stockClarificationNeeded,
        languageRef.current,
        dispName
      );
      const fullStamp = formatDateTimeStamp();
      const uiBundle = getUI(languageRef.current);
      setLastTranscript(`“${rawText}”`);
      setLastReply(clarifyMsg.nativeText);
      setConversation((prev) => [
        {
          id: `vc-clarify-${Date.now()}`,
          userText: `"${rawText}"`,
          timestamp: `${fullStamp} • ${mode === 'stock' ? 'Stock Voice' : 'Voice Input'}`,
          type: 'info',
          assistantTitle:
            mode === 'stock' ? uiBundle.quickRestockTitle : uiBundle.voiceAssistantHeaderTitle,
          assistantBody: clarifyMsg.nativeText,
        },
        ...prev,
      ]);
      showToast(clarifyMsg.nativeText, 'error');
      speakMessage(clarifyMsg.nativeText, clarifyMsg.romanText, {
        dedupeKey: `clarify-${Date.now()}`,
      });
      return false;
    }

    // 3. Handle ADD_STOCK: check duplicate vs new item missing cost/selling/limit
    if (resolved.intent === 'ADD_STOCK') {
      if (resolved.isNewItemRequest && (!resolved.items || resolved.items.length === 0)) {
        advanceNewItemWizard({
          id: `wiz-${Date.now()}`,
          rawText,
          unit: 'kg',
        });
        return true;
      }

      if (resolved.items?.length === 1) {
        const single = resolved.items[0];
        const existingMatch =
          inventory.find((i) => i.id === single.itemId) ||
          (single.itemName ? findMatchingInventoryItem(inventory, single.itemName) : undefined);

        if (existingMatch) {
          if (!single.quantity || single.quantity <= 0 || single.hasExplicitQuantity === false) {
            const dispName = getItemDisplayName(
              existingMatch.id,
              existingMatch.kannadaName,
              existingMatch.englishName,
              languageRef.current
            )
              .split('(')[0]
              .trim();
            const clarifyMsg = buildStockClarificationSpeech(
              'missing_quantity',
              languageRef.current,
              dispName
            );
            setLastTranscript(`“${rawText}”`);
            setLastReply(clarifyMsg.nativeText);
            showToast(clarifyMsg.nativeText, 'error');
            speakMessage(clarifyMsg.nativeText, clarifyMsg.romanText, {
              dedupeKey: `clarify-qty-${Date.now()}`,
            });
            return false;
          }
          const qty = single.quantity;
          const normalizedResolved: ParsedVoiceResult = {
            ...resolved,
            items: [{ ...single, itemId: existingMatch.id, quantity: qty }],
          };
          const mentionedNewOrDup =
            single.itemId.startsWith('custom-') ||
            /\bnew\b|ಹೊಸ/i.test(rawText);
          preparePendingConfirmation(
            rawText,
            normalizedResolved,
            mode,
            mentionedNewOrDup ? { inv: existingMatch, qty } : undefined
          );
          return true;
        }

        // Brand-new non-existent item: ensure name, costPrice, sellingPrice, and low-stock limit are collected before confirmation
        const needsWizard =
          single.costPrice === undefined ||
          (single.newPrice === undefined && single.estimatedPrice === undefined) ||
          single.reorderAt === undefined;
        if (needsWizard) {
          advanceNewItemWizard({
            id: `wiz-${Date.now()}`,
            rawText,
            name: single.itemName,
            quantity: single.quantity,
            unit: single.unit || 'kg',
            costPrice: single.costPrice,
            sellingPrice: single.newPrice ?? single.estimatedPrice,
            reorderAt: single.reorderAt,
          });
          return true;
        }
      }
    }

    // 4. Mutating voice intents (ADD_TO_CART, ADD_STOCK, UPDATE_PRICE) MUST ask confirmation aloud first
    if (
      (resolved.intent === 'ADD_TO_CART' ||
        resolved.intent === 'ADD_STOCK' ||
        resolved.intent === 'UPDATE_PRICE') &&
      resolved.items?.length
    ) {
      preparePendingConfirmation(rawText, resolved, mode);
      return true;
    }

    // 5. Read-only intents (CHECK_STOCK, SALES_SUMMARY, GENERAL_INFO) execute & speak immediately ONLY when asked
    applyParsedVoiceResult(rawText, resolved);
    return true;
  };

  const handleVoiceCommand = async (
    rawText: string,
    mode: VoiceContextMode = 'billing'
  ): Promise<boolean> => {
    if (pendingNewItemRef.current) {
      handleNewItemWizardReply(rawText);
      return true;
    }
    if (pendingConfirmRef.current) {
      handlePendingYesNoText(rawText);
      return true;
    }
    const langHint = getLanguageOption(voiceCodeToAppLang(voiceLang)).geminiHint;
    const result = await parseVoiceCommandWithAI(
      rawText,
      langHint,
      inventory,
      {
        todaySales,
        todayBills,
        todayProfit,
        cashTotal,
        upiTotal,
        khataTotal,
      },
      mode
    );
    return handleResolvedVoiceResult(
      rawText,
      mergeWithLocalMatchesIfNeeded(rawText, result, mode),
      mode
    );
  };

  const handleVoiceCapture = async (
    capture: VoiceCaptureOutput,
    mode: VoiceContextMode = 'billing'
  ): Promise<boolean> => {
    if (voiceCaptureInFlightRef.current) {
      return false;
    }

    const captureSig = `${mode}::${(capture.browserTranscript || '').trim().toLowerCase()}::${
      capture.audioBase64 ? capture.audioBase64.slice(0, 48) : ''
    }`;
    const nowMs = Date.now();
    if (
      lastVoiceCaptureSigRef.current &&
      lastVoiceCaptureSigRef.current.sig === captureSig &&
      nowMs - lastVoiceCaptureSigRef.current.at < 2500
    ) {
      return false;
    }

    voiceCaptureInFlightRef.current = true;
    try {
      const cleanTranscript = (capture.browserTranscript || '').trim();
      const hasUsableBrowserTranscript =
        Boolean(cleanTranscript) && !isNoisyOrUnclearTranscript(cleanTranscript);

      // Fast-path guided new-item wizard or Yes/No confirmation if browser speech already captured it
      if (pendingNewItemRef.current && hasUsableBrowserTranscript) {
        lastVoiceCaptureSigRef.current = { sig: captureSig, at: nowMs };
        handleNewItemWizardReply(cleanTranscript);
        return true;
      }
      if (pendingConfirmRef.current && cleanTranscript) {
        lastVoiceCaptureSigRef.current = { sig: captureSig, at: nowMs };
        return handlePendingYesNoText(cleanTranscript);
      }

      if (capture.lowConfidenceNoise && !capture.audioBase64 && !hasUsableBrowserTranscript) {
        const clarifyMsg = buildStockClarificationSpeech('unclear', languageRef.current);
        showToast(clarifyMsg.nativeText, 'error');
        speakMessage(clarifyMsg.nativeText, clarifyMsg.romanText, {
          dedupeKey: `noise-unclear-${nowMs}`,
        });
        return false;
      }

      lastVoiceCaptureSigRef.current = { sig: captureSig, at: nowMs };
      const langHint = getLanguageOption(voiceCodeToAppLang(voiceLang)).geminiHint;
      if (capture.audioBase64) {
        const audioRes = await parseVoiceAudioWithAI(
          capture.audioBase64,
          capture.mimeType || 'audio/webm',
          langHint,
          inventory,
          {
            todaySales,
            todayBills,
            todayProfit,
            cashTotal,
            upiTotal,
            khataTotal,
          },
          mode
        );

        if (audioRes.ok) {
          const spokenText = (
            audioRes.result.transcript ||
            (hasUsableBrowserTranscript ? cleanTranscript : '')
          ).trim();
          if (pendingConfirmRef.current && spokenText) {
            return handlePendingYesNoText(spokenText);
          }
          if (!spokenText || isNoisyOrUnclearTranscript(spokenText)) {
            const clarifyMsg = buildStockClarificationSpeech('unclear', languageRef.current);
            showToast(clarifyMsg.nativeText, 'error');
            speakMessage(clarifyMsg.nativeText, clarifyMsg.romanText, {
              dedupeKey: `audio-unclear-${Date.now()}`,
            });
            return false;
          }
          return handleResolvedVoiceResult(
            spokenText,
            mergeWithLocalMatchesIfNeeded(
              spokenText,
              audioRes.result,
              mode,
              hasUsableBrowserTranscript ? cleanTranscript : undefined
            ),
            mode
          );
        }

        if (hasUsableBrowserTranscript) {
          const localRes = parseVoiceCommandLocally(
            cleanTranscript,
            inventory,
            {
              todaySales,
              todayBills,
              todayProfit,
            },
            mode,
            languageRef.current
          );
          return handleResolvedVoiceResult(cleanTranscript, localRes, mode);
        }

        const clarifyMsg = buildStockClarificationSpeech('unclear', languageRef.current);
        const failMsg =
          audioRes.errorCode === 'GEMINI_API_KEY_NOT_CONFIGURED'
            ? getUI(languageRef.current).voiceStatusError
            : audioRes.errorCode === 'EMPTY_TRANSCRIPTION'
            ? clarifyMsg.nativeText
            : `${getUI(languageRef.current).voiceStatusError}: ${audioRes.message}`;
        showToast(failMsg, 'error');
        speakMessage(failMsg, clarifyMsg.romanText, { dedupeKey: `audio-err-${Date.now()}` });
        return false;
      }

      if (hasUsableBrowserTranscript) {
        return await handleVoiceCommand(cleanTranscript, mode);
      }

      const clarifyMsg = buildStockClarificationSpeech('unclear', languageRef.current);
      showToast(clarifyMsg.nativeText, 'error');
      speakMessage(clarifyMsg.nativeText, clarifyMsg.romanText, {
        dedupeKey: `no-audio-${Date.now()}`,
      });
      return false;
    } finally {
      voiceCaptureInFlightRef.current = false;
    }
  };

  const handleResetDemo = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    clearProfileStorage(typeof window !== 'undefined' ? window.localStorage : null);
    const freshBills = getInitialWeekBills();
    setInventory(INITIAL_INVENTORY);
    setCart(INITIAL_CART);
    setBills(freshBills);
    setStoreOpen(true);
    setProfile(INITIAL_PROFILE);
    setActiveReceipt(freshBills[0]);
    setConversation(INITIAL_VOICE_CONVERSATION);
    showToast('Store demo data restored');
  };

  const cartTotal = cart.reduce((sum, c) => {
    const item = inventory.find((i) => i.id === c.itemId);
    return sum + (item ? item.sellingPrice * c.quantity : 0);
  }, 0);

  return (
    <div className="min-h-dvh w-full bg-[#e6e8ea] sm:py-4 sm:px-4 flex items-center justify-center print:bg-white print:p-0 print:block">
      <div className="relative w-full sm:max-w-[460px] md:max-w-[680px] h-dvh sm:h-[min(92dvh,880px)] bg-[#f7f9fb] text-[#191c1e] sm:rounded-[32px] sm:shadow-[0_24px_60px_rgba(25,28,30,0.18)] sm:border sm:border-[#d8dadc] flex flex-col overflow-hidden print:h-auto print:max-w-none print:overflow-visible print:rounded-none print:shadow-none print:border-0">
        {/* Toast Notification Stack */}
        <div
          aria-live="polite"
          className="no-print absolute top-16 left-1/2 -translate-x-1/2 z-[60] flex flex-col items-center gap-2 pointer-events-none px-4 w-full max-w-[420px]"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold text-white shadow-xl backdrop-blur-md ${
                toast.variant === 'error' ? 'bg-[#ba1a1a]' : 'bg-[#2d3133]'
              }`}
            >
              <span className="material-symbols-outlined text-[18px] text-[#95f8a7]">
                {toast.variant === 'error' ? 'error' : 'check_circle'}
              </span>
              <span>{toast.text}</span>
            </div>
          ))}
        </div>

        {/* Top App Bar */}
        <TopBar
          currentView={currentView}
          onNavigate={navigateTo}
          onBack={handleBack}
          language={language}
          onSelectLanguage={handleSelectLanguage}
          profile={profile}
          onUpdateProfile={handleUpdateProfile}
          storeOpen={storeOpen}
          onToggleStoreOpen={() => {
            setStoreOpen((o) => {
              showToast(!o ? 'ಅಂಗಡಿ ತೆರೆದಿದೆ (Store Open)' : 'ಅಂಗಡಿ ಮುಚ್ಚಲಾಗಿದೆ (Store Closed)');
              return !o;
            });
          }}
          speakerEnabled={speakerEnabled}
          onToggleSpeaker={handleToggleSpeaker}
          speechSpeed={speechSpeed}
          onChangeSpeechSpeed={handleChangeSpeechSpeed}
          voiceStatus={voiceStatus}
          onResetDemo={handleResetDemo}
          onShowToast={showToast}
        />

        {/* Main Content Viewport */}
        <main
          ref={mainRef}
          className="flex-1 w-full overflow-y-auto no-scrollbar px-4 pt-4 pb-24 print:overflow-visible print:p-0"
        >
        {currentView === 'dashboard' && (
          <DashboardView
            inventory={inventory}
            weeklySales={weeklySales}
            todaySales={todaySales}
            todayBills={todayBills}
            todayProfit={todayProfit}
            yesterdaySales={yesterdaySales}
            storeOpen={storeOpen}
            language={language}
            voiceLang={voiceLang}
            profile={profile}
            speakerEnabled={speakerEnabled}
            onToggleSpeaker={handleToggleSpeaker}
            speechSpeed={speechSpeed}
            onChangeSpeechSpeed={handleChangeSpeechSpeed}
            isSpeaking={isSpeaking}
            voiceStatus={voiceStatus}
            speechError={speechError}
            hasPendingConfirmation={Boolean(pendingVoiceConfirmation)}
            autoListenKey={currentView === 'dashboard' ? autoListenKey : 0}
            cancelMicKey={cancelMicKey}
            onToggleStoreOpen={() => setStoreOpen((o) => !o)}
            onNavigate={navigateTo}
            onRestockItem={restockItem}
            onRunFastCommand={async (cmd) => {
              await handleVoiceCommand(cmd, 'assistant');
            }}
            onProcessStockVoiceText={(txt) => handleVoiceCommand(txt, 'stock')}
            onProcessStockVoiceCapture={(cap) => handleVoiceCapture(cap, 'stock')}
            onShowToast={showToast}
          />
        )}

        {currentView === 'billing' && (
          <VoiceBillingView
            inventory={inventory}
            cart={cart}
            recentlyAddedMap={recentlyAddedMap}
            listJustUpdated={listJustUpdated}
            lastListedAt={lastListedAt}
            lastListedDate={lastListedDate}
            editingBillId={editingBillId}
            language={language}
            voiceLang={voiceLang}
            onChangeVoiceLang={handleChangeVoiceLang}
            lastTranscript={lastTranscript}
            lastReply={lastReply}
            speakerEnabled={speakerEnabled}
            onToggleSpeaker={handleToggleSpeaker}
            speechSpeed={speechSpeed}
            onChangeSpeechSpeed={handleChangeSpeechSpeed}
            isSpeaking={isSpeaking}
            voiceStatus={voiceStatus}
            speechError={speechError}
            onReplayLast={handleReplayLast}
            hasPendingConfirmation={Boolean(pendingVoiceConfirmation)}
            autoListenKey={currentView === 'billing' ? autoListenKey : 0}
            cancelMicKey={cancelMicKey}
            onProcessVoiceText={handleVoiceCommand}
            onProcessVoiceCapture={handleVoiceCapture}
            onUpdateCartQty={updateCartQty}
            onRemoveCartItem={removeCartItem}
            onAddCartItem={addCartItem}
            onClearCart={clearCart}
            onCancelEditBill={cancelEditBill}
            onConfirmBill={confirmBill}
            onShowToast={showToast}
          />
        )}

        {currentView === 'stock' && (
          <StockManagementView
            inventory={inventory}
            language={language}
            voiceLang={voiceLang}
            lastTranscript={lastTranscript}
            lastReply={lastReply}
            lastStockUpdate={lastStockUpdate}
            speakerEnabled={speakerEnabled}
            onToggleSpeaker={handleToggleSpeaker}
            speechSpeed={speechSpeed}
            onChangeSpeechSpeed={handleChangeSpeechSpeed}
            isSpeaking={isSpeaking}
            voiceStatus={voiceStatus}
            speechError={speechError}
            onReplayLast={handleReplayLast}
            hasPendingConfirmation={Boolean(pendingVoiceConfirmation)}
            autoListenKey={currentView === 'stock' ? autoListenKey : 0}
            cancelMicKey={cancelMicKey}
            onProcessVoiceText={(txt) => handleVoiceCommand(txt, 'stock')}
            onProcessVoiceCapture={(cap) => handleVoiceCapture(cap, 'stock')}
            onRestockItem={restockItem}
            onAdjustStock={adjustStock}
            onUpdatePrice={updateItemPrice}
            onUpdateReorderAt={updateReorderThreshold}
            onAddNewItem={addNewInventoryItem}
            onNavigateVoice={() => navigateTo('voice')}
            onShowToast={showToast}
          />
        )}

        {currentView === 'reports' && (
          <AccountsReportsView
            inventory={inventory}
            weeklySales={weeklySales}
            bills={bills}
            todaySales={todaySales}
            todayBills={todayBills}
            todayProfit={todayProfit}
            upiTotal={upiTotal}
            cashTotal={cashTotal}
            khataTotal={khataTotal}
            language={language}
            onOpenReceipt={(bill) => {
              setActiveReceipt(bill);
              setReceiptWasUpdated(false);
              setPrevView('reports');
              setCurrentView('receipt');
            }}
            onNavigate={navigateTo}
            onShowToast={showToast}
          />
        )}

        {currentView === 'receipt' && (
          <BillReceiptView
            bill={activeReceipt}
            profile={profile}
            language={language}
            wasUpdated={receiptWasUpdated}
            onAddExtraItemsToBill={startEditBill}
            onCreateNextBill={() => {
              setEditingBillId(null);
              setReceiptWasUpdated(false);
              navigateTo('billing');
            }}
            onShowToast={showToast}
          />
        )}

        {currentView === 'voice' && (
          <VoiceAssistantView
            language={language}
            onSelectLanguage={handleSelectLanguage}
            conversation={conversation}
            cart={cart}
            inventory={inventory}
            recentlyAddedMap={recentlyAddedMap}
            lastListedAt={lastListedAt}
            lastListedDate={lastListedDate}
            cartTotal={cartTotal}
            cartItemCount={cart.length}
            speakerEnabled={speakerEnabled}
            onToggleSpeaker={handleToggleSpeaker}
            speechSpeed={speechSpeed}
            onChangeSpeechSpeed={handleChangeSpeechSpeed}
            isSpeaking={isSpeaking}
            voiceStatus={voiceStatus}
            speechError={speechError}
            onReplayLast={handleReplayLast}
            hasPendingConfirmation={Boolean(pendingVoiceConfirmation)}
            autoListenKey={currentView === 'voice' ? autoListenKey : 0}
            cancelMicKey={cancelMicKey}
            onSendVoiceCommand={(txt, mode) => handleVoiceCommand(txt, mode ?? 'assistant')}
            onProcessVoiceCapture={(cap, mode) => handleVoiceCapture(cap, mode ?? 'assistant')}
            onDoneSpeaking={() => navigateTo('billing')}
            onOpenStock={() => navigateTo('stock')}
            onStartFreshBill={() => {
              clearCart();
              navigateTo('billing');
            }}
            onShowToast={showToast}
          />
        )}
      </main>

        {pendingNewItemDraft && !pendingVoiceConfirmation && (
          <div
            role="dialog"
            aria-label="New stock item voice setup"
            className="no-print fixed inset-x-3 bottom-20 z-[65] max-w-[410px] mx-auto bg-[#fffaf7] border-2 border-[#006b2f] rounded-2xl shadow-2xl p-3.5 flex flex-col gap-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-full bg-[#006b2f] text-white flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]">add_business</span>
                </span>
                <div className="flex flex-col min-w-0">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#006b2f]">
                    New Item Details · Step: {pendingNewItemDraft.step}
                  </span>
                  <span className="text-[13px] font-bold text-[#191c1e] leading-snug">
                    {pendingNewItemDraft.promptNative}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={cancelNewItemWizard}
                aria-label="Cancel new item setup"
                className="w-7 h-7 rounded-full bg-[#e6e8ea] text-[#545f73] flex items-center justify-center cursor-pointer shrink-0"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newItemReplyInput.trim()) return;
                const val = newItemReplyInput.trim();
                setNewItemReplyInput('');
                handleNewItemWizardReply(val);
              }}
              className="flex items-center gap-2"
            >
              <input
                type={pendingNewItemDraft.step === 'name' || pendingNewItemDraft.step === 'qty' ? 'text' : 'number'}
                value={newItemReplyInput}
                onChange={(e) => setNewItemReplyInput(e.target.value)}
                placeholder={
                  pendingNewItemDraft.step === 'name'
                    ? 'Speak or type product name...'
                    : pendingNewItemDraft.step === 'qty'
                    ? 'Speak or type quantity (e.g. 20 kg)...'
                    : 'Speak or enter number...'
                }
                className="flex-1 bg-white rounded-xl border border-[#e0e3e5] px-3 py-2 text-xs font-semibold text-[#191c1e] focus:outline-none focus:border-[#006b2f]"
              />
              <button
                type="submit"
                disabled={!newItemReplyInput.trim()}
                className="px-3.5 py-2 rounded-xl bg-[#006b2f] disabled:opacity-40 text-white text-xs font-bold cursor-pointer shrink-0"
              >
                Next
              </button>
            </form>
          </div>
        )}

        {pendingVoiceConfirmation && (
          <VoiceConfirmationBanner
            pending={pendingVoiceConfirmation}
            language={language}
            inventory={inventory}
            onUpdateItems={handleUpdatePendingConfirmationItems}
            onConfirm={() => confirmPendingVoiceAction('Yes')}
            onCancel={() => declinePendingVoiceAction('No')}
            onDismiss={() => cancelPendingVoiceAction('cancelled', 'Dismissed')}
            onToggleMic={() => setAutoListenKey((k) => k + 1)}
          />
        )}

        {isTestMode && (
          <VoiceTestRunner
            language={language}
            speakerEnabled={speakerEnabled}
            speechSpeed={speechSpeed}
            voiceStatus={voiceStatus}
            cartLength={cart.length}
            inventory={inventory}
            sugarStock={inventory.find((i) => i.id === 'sugar-white')?.stock ?? 0}
            sugarPrice={inventory.find((i) => i.id === 'sugar-white')?.sellingPrice ?? 48}
            hasPendingConfirmation={Boolean(pendingVoiceConfirmation)}
            pendingConfirmation={pendingVoiceConfirmation}
            onUpdatePendingItems={handleUpdatePendingConfirmationItems}
            onConfirmPendingDirect={() => confirmPendingVoiceAction('Yes')}
            onCancelPendingDirect={() => cancelPendingVoiceAction('cancelled', 'No')}
            onSelectLanguage={handleSelectLanguage}
            onToggleSpeaker={handleToggleSpeaker}
            onChangeSpeechSpeed={handleChangeSpeechSpeed}
            onRunCommand={(txt, mode) => handleVoiceCommand(txt, mode ?? 'billing')}
            onConfirmBillDirect={() => {
              if (cart.length > 0) confirmBill('Cash');
            }}
            onCancelPendingTimeout={() => cancelPendingVoiceAction('timeout')}
          />
        )}

        {/* Mobile Bottom Tabs & Voice Cart FAB */}
        <BottomNav
          currentView={currentView}
          onNavigate={navigateTo}
          language={language}
          cartCount={cart.length}
        />
      </div>
    </div>
  );
}
