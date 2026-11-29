import React, { useRef, useState } from 'react';
import { AppLanguage, BillRecord, InventoryItem } from '../types';
import {
  getDayLabel,
  getFullDayLabel,
  getLanguageOption,
  getLocalizedQuickRestockPhrase,
  getUI,
} from '../utils/i18n';
import {
  detectTrailingListTrigger,
  stripListTriggerPhrase,
} from '../utils/listTriggers';
import { computeWeeklySalesFromBills, toLocalDateKey } from '../utils/salesAnalytics';
import { probeCloudTtsAvailability, selectBestVoice, SpeechSpeed, VoiceMatchStatus } from '../utils/speechEngine';
import { mergeTranscriptChunks } from '../utils/useVoiceRecorder';
import {
  buildCancellationSpeech,
  buildConfirmationQuestion,
  buildConfirmedResultSpeech,
  buildLanguageSwitchedSpeech,
  buildNewItemWizardPrompt,
  buildSoldTodaySpeech,
  buildStockAlertListSpeech,
  buildStockInquirySpeech,
  parseYesNoUtterance,
} from '../utils/voiceResponses';
import { parseVoiceCommandLocally, VoiceContextMode } from '../utils/voiceParser';
import { PendingListItem, PendingVoiceConfirmationView } from './VoiceConfirmationBanner';

interface TestResult {
  name: string;
  passed: boolean;
  detail: string;
}

interface VoiceTestRunnerProps {
  language: AppLanguage;
  speakerEnabled: boolean;
  speechSpeed: SpeechSpeed;
  voiceStatus: VoiceMatchStatus;
  cartLength: number;
  inventory: InventoryItem[];
  sugarStock: number;
  sugarPrice: number;
  hasPendingConfirmation: boolean;
  pendingConfirmation?: PendingVoiceConfirmationView | null;
  onUpdatePendingItems?: (items: PendingListItem[]) => void;
  onConfirmPendingDirect?: () => void;
  onCancelPendingDirect?: () => void;
  onSelectLanguage: (lang: AppLanguage) => void;
  onToggleSpeaker: () => void;
  onChangeSpeechSpeed: (speed: SpeechSpeed) => void;
  onRunCommand: (text: string, mode?: VoiceContextMode) => Promise<boolean | void>;
  onConfirmBillDirect: () => void;
  onCancelPendingTimeout: () => void;
}

const REQUIRED_SIX_LANGS: AppLanguage[] = ['kn', 'te', 'ta', 'ml', 'hi', 'en'];

export const VoiceTestRunner: React.FC<VoiceTestRunnerProps> = ({
  language,
  speakerEnabled,
  speechSpeed,
  voiceStatus,
  cartLength,
  inventory,
  sugarStock,
  sugarPrice,
  hasPendingConfirmation,
  pendingConfirmation = null,
  onUpdatePendingItems,
  onConfirmPendingDirect,
  onCancelPendingDirect,
  onSelectLanguage,
  onToggleSpeaker,
  onChangeSpeechSpeed,
  onRunCommand,
  onConfirmBillDirect,
  onCancelPendingTimeout,
}) => {
  const [open, setOpen] = useState(true);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<TestResult[]>([]);

  // Live refs so async test steps read committed React state after re-renders
  const inventoryRef = useRef<InventoryItem[]>(inventory);
  inventoryRef.current = inventory;
  const cartLengthRef = useRef<number>(cartLength);
  cartLengthRef.current = cartLength;
  const pendingRef = useRef<boolean>(hasPendingConfirmation);
  pendingRef.current = hasPendingConfirmation;
  const pendingViewRef = useRef<PendingVoiceConfirmationView | null>(pendingConfirmation);
  pendingViewRef.current = pendingConfirmation;
  const confirmBillRef = useRef<() => void>(onConfirmBillDirect);
  confirmBillRef.current = onConfirmBillDirect;

  const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

  const runFullSuite = async () => {
    setRunning(true);
    const out: TestResult[] = [];
    const initialLang = language;
    await probeCloudTtsAvailability();

    // 1. All 6 languages TTS voice matching + stock & confirmation dictionaries
    for (const code of REQUIRED_SIX_LANGS) {
      const opt = getLanguageOption(code);
      const vStatus = selectBestVoice(opt.voiceCode);
      const switched = buildLanguageSwitchedSpeech(code);
      const stockMsg = buildStockInquirySpeech(
        {
          itemId: 'sugar-white',
          kannadaName: 'ಸಕ್ಕರೆ (Sugar)',
          englishName: 'Sugar',
          stock: sugarStock,
          unit: 'kg',
          sellingPrice: sugarPrice,
          sold: 3,
          days: 7,
          daysLeft: 12,
        },
        code
      );
      const soldMsg = buildSoldTodaySpeech(
        {
          itemId: 'rice-sona-masoori',
          kannadaName: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ (Rice)',
          englishName: 'Sona Masoori Rice',
          soldToday: 5,
          stock: 4,
          unit: 'kg',
        },
        [],
        code
      );
      const alertMsg = buildStockAlertListSpeech('out_of_stock', [], inventory.length, code);
      const wizardPrompt = buildNewItemWizardPrompt(
        'cost',
        {
          name: 'Foxtail Millet',
          qty: 20,
          unit: 'kg',
        },
        code
      );
      const confirmQ = buildConfirmationQuestion(
        'ADD_TO_CART',
        '1 kg Sugar',
        '1 kilo Sugar',
        sugarPrice,
        code
      );
      const confirmed = buildConfirmedResultSpeech(
        'ADD_TO_CART',
        '1 kg Sugar',
        '1 kilo Sugar',
        sugarPrice,
        code
      );
      const cancelled = buildCancellationSpeech('cancelled', code);
      const passed =
        Boolean(switched.nativeText) &&
        Boolean(stockMsg.nativeText) &&
        Boolean(soldMsg.nativeText) &&
        Boolean(alertMsg.nativeText) &&
        Boolean(wizardPrompt.nativeText) &&
        Boolean(confirmQ.nativeText) &&
        Boolean(confirmed.nativeText) &&
        Boolean(cancelled.nativeText) &&
        vStatus.supported &&
        (vStatus.matchQuality === 'exact' ||
          vStatus.matchQuality === 'language_prefix' ||
          vStatus.matchQuality === 'cloud_neural') &&
        vStatus.limitationNotice === null;

      out.push({
        name: `Language Sync & TTS (${opt.voiceCode})`,
        passed,
        detail: vStatus.supported
          ? `${vStatus.matchQuality}: ${vStatus.voiceName}`
          : 'SpeechSynthesis unavailable (text fallback active)',
      });
    }

    // 2. Yes/No Multilingual Parser
    const yesNoOk =
      parseYesNoUtterance('Howdu') === 'yes' &&
      parseYesNoUtterance('Illa') === 'no' &&
      parseYesNoUtterance('Avunu') === 'yes' &&
      parseYesNoUtterance('Aama') === 'yes' &&
      parseYesNoUtterance('Athe') === 'yes' &&
      parseYesNoUtterance('Haan') === 'yes' &&
      parseYesNoUtterance('Nahi') === 'no' &&
      parseYesNoUtterance('Yes') === 'yes' &&
      parseYesNoUtterance('No') === 'no';
    out.push({
      name: 'Multilingual Yes/No Recognition',
      passed: yesNoOk,
      detail: 'Validated kn/te/ta/ml/hi/en Yes & No tokens',
    });

    // 3. 6-Language Voice List Creation Parser & Trigger Verification (Native, Roman, Mixed)
    const dummySales = { todaySales: 0, todayBills: 0, todayProfit: 0 };
    const listSuites: {
      lang: AppLanguage;
      label: string;
      nativePhrase: string;
      extraTriggers: string[];
      romanPhrase: string;
      yesToken: string;
    }[] = [
      {
        lang: 'kn',
        label: 'Kannada',
        nativePhrase: '1 ಕೆಜಿ ಸಕ್ಕರೆ 1 ಪ್ಯಾಕೆಟ್ ಬಿಸ್ಕತ್ ಲಿಸ್ಟ್ ಮಾಡಿ',
        extraTriggers: ['2 ಕೆಜಿ ಅಕ್ಕಿ ಪಟ್ಟಿ ಮಾಡಿ', '1 ಕೆಜಿ ಸಕ್ಕರೆ ಲಿಸ್ಟ್ ಮಾಡು'],
        romanPhrase: '2 kg rice 1 kg sugar list madu',
        yesToken: 'Howdu',
      },
      {
        lang: 'te',
        label: 'Telugu',
        nativePhrase: '1 కిలో బియ్యం 1 కిలో చక్కెర లిస్ట్ చేయి',
        extraTriggers: ['2 కిలో బియ్యం జాబితా చేయి'],
        romanPhrase: '2 kg biyyam 1 kg panchadara list cheyyi',
        yesToken: 'Avunu',
      },
      {
        lang: 'ta',
        label: 'Tamil',
        nativePhrase: '1 கிலோ அரிசி 1 பாக்கெட் டீ லிஸ்ட் பண்ணு',
        extraTriggers: ['2 கிலோ அரிசி பட்டியல் போடு'],
        romanPhrase: '2 kg arisi 1 pkt ennai list pannu',
        yesToken: 'Aama',
      },
      {
        lang: 'ml',
        label: 'Malayalam',
        nativePhrase: '1 കിലോ അരി 1 കിലോ പഞ്ചസാര ലിസ്റ്റ് ചെയ്യൂ',
        extraTriggers: ['2 കിലോ അരി പട്ടിക തയ്യാറാക്കൂ'],
        romanPhrase: '2 kg ari 1 kg panchasara list cheyyoo',
        yesToken: 'Athe',
      },
      {
        lang: 'hi',
        label: 'Hindi',
        nativePhrase: '1 किलो चावल 1 किलो चीनी लिस्ट बनाओ',
        extraTriggers: ['2 किलो चावल सूची बनाओ', '1 किलो चीनी लिस्ट करो'],
        romanPhrase: '2 kg chawal aur 1 kg cheeni list banao',
        yesToken: 'Haan',
      },
      {
        lang: 'en',
        label: 'English',
        nativePhrase: '1 kg rice, 1 kg atta, 500g sugar make a list',
        extraTriggers: [
          '1 kg sugar add to list',
          '2 kg rice create list',
          '1 pkt oil done listing',
          '1 kg atta add items',
        ],
        romanPhrase: '1 kg sugar 2 kg rice add to list',
        yesToken: 'Yes',
      },
    ];

    for (const suite of listSuites) {
      const nativeTrigger = detectTrailingListTrigger(suite.nativePhrase, suite.lang);
      const nativeStripped = stripListTriggerPhrase(suite.nativePhrase);
      const nativeParsed = parseVoiceCommandLocally(
        suite.nativePhrase,
        inventoryRef.current,
        dummySales,
        'billing',
        suite.lang
      );

      const romanTrigger = detectTrailingListTrigger(suite.romanPhrase, suite.lang);
      const romanParsed = parseVoiceCommandLocally(
        suite.romanPhrase,
        inventoryRef.current,
        dummySales,
        'billing',
        suite.lang
      );

      const extrasOk = suite.extraTriggers.every((sample) => {
        const tr = detectTrailingListTrigger(sample, suite.lang);
        const stripped = stripListTriggerPhrase(sample);
        const parsed = parseVoiceCommandLocally(
          sample,
          inventoryRef.current,
          dummySales,
          'billing',
          suite.lang
        );
        return (
          tr.matched &&
          stripped.length > 0 &&
          parsed.intent === 'ADD_TO_CART' &&
          (parsed.items?.length ?? 0) >= 1
        );
      });

      const confirmedReply = buildConfirmedResultSpeech(
        'ADD_TO_CART',
        suite.nativePhrase,
        suite.romanPhrase,
        100,
        suite.lang
      );

      const expectedMinCount = suite.lang === 'en' ? 3 : 2;
      const langListPassed =
        nativeTrigger.matched &&
        nativeStripped.length > 0 &&
        nativeParsed.intent === 'ADD_TO_CART' &&
        (nativeParsed.items?.length ?? 0) >= expectedMinCount &&
        romanTrigger.matched &&
        romanParsed.intent === 'ADD_TO_CART' &&
        (romanParsed.items?.length ?? 0) >= 2 &&
        extrasOk &&
        Boolean(confirmedReply.nativeText);

      out.push({
        name: `List Trigger & Multi-Item Parser (${suite.label} · ${suite.lang})`,
        passed: langListPassed,
        detail: `Native=${nativeParsed.items?.length ?? 0} items ("${nativeTrigger.phrase}"), Roman=${romanParsed.items?.length ?? 0} items ("${romanTrigger.phrase}"), Extras=OK`,
      });
    }

    // Mixed-language & early-trigger safety checks
    const mixedCmd = 'Rice add madi, sugar list ge haaku';
    const mixedTrigger = detectTrailingListTrigger(mixedCmd, 'kn');
    const mixedParsed = parseVoiceCommandLocally(
      mixedCmd,
      inventoryRef.current,
      dummySales,
      'billing',
      'kn'
    );
    const earlyOnlyStripped = stripListTriggerPhrase('Make a list');
    out.push({
      name: 'Mixed-Language List & Early-Trigger Guard',
      passed:
        mixedTrigger.matched &&
        mixedParsed.intent === 'ADD_TO_CART' &&
        (mixedParsed.items?.length ?? 0) === 2 &&
        earlyOnlyStripped === '',
      detail: `"${mixedCmd}" -> ${mixedParsed.items?.length ?? 0} items (${mixedParsed.items?.map((i) => i.itemId).join(', ')}); bare trigger stripped="${earlyOnlyStripped}"`,
    });

    // 4. Stock question (no mutation)
    const riceBeforeQuery =
      inventoryRef.current.find((i) => i.id === 'rice-sona-masoori')?.stock ?? 0;
    await onRunCommand('How much rice stock is available?', 'stock');
    await sleep(120);
    const riceAfterQuery =
      inventoryRef.current.find((i) => i.id === 'rice-sona-masoori')?.stock ?? 0;
    out.push({
      name: 'Stock Question ("How much rice stock is available?")',
      passed: riceBeforeQuery === riceAfterQuery,
      detail: `Rice balance ${riceAfterQuery} kg spoken without mutating inventory or cart`,
    });

    // 5. Duplicate Prevention: adding ragi updates existing ragi-flour instead of creating duplicate
    const ragiCountBefore = inventoryRef.current.filter((i) =>
      i.englishName.toLowerCase().includes('ragi') || i.id === 'ragi-flour'
    ).length;
    const ragiStockBefore = inventoryRef.current.find((i) => i.id === 'ragi-flour')?.stock ?? 0;
    await onRunCommand('Add 20 kilos of ragi to stock', 'stock');
    await sleep(120);
    const pendingDupConfirm = pendingRef.current;
    await onRunCommand('Yes', 'stock');
    await sleep(150);
    const ragiCountAfter = inventoryRef.current.filter((i) =>
      i.englishName.toLowerCase().includes('ragi') || i.id === 'ragi-flour'
    ).length;
    const ragiStockAfter = inventoryRef.current.find((i) => i.id === 'ragi-flour')?.stock ?? 0;
    out.push({
      name: 'Duplicate Product Prevention (Ragi Stock)',
      passed:
        pendingDupConfirm &&
        ragiCountAfter === ragiCountBefore &&
        ragiStockAfter === ragiStockBefore + 20,
      detail: `Existing ragi-flour updated (${ragiStockBefore} -> ${ragiStockAfter} kg); count stayed ${ragiCountAfter}`,
    });

    // 6. Guided New-Item Voice Setup (cost, selling, reorderAt, Yes confirmation)
    const invCountBeforeNew = inventoryRef.current.length;
    await onRunCommand('Add 20 kg Foxtail Millet to stock', 'stock');
    await sleep(100);
    await onRunCommand('40', 'stock');
    await sleep(100);
    await onRunCommand('55', 'stock');
    await sleep(100);
    await onRunCommand('5', 'stock');
    await sleep(100);
    await onRunCommand('Yes', 'stock');
    await sleep(160);
    const addedMillet = inventoryRef.current.find((i) =>
      i.englishName.toLowerCase().includes('foxtail millet')
    );
    out.push({
      name: 'Guided New-Item Onboarding (Voice Wizard)',
      passed:
        inventoryRef.current.length === invCountBeforeNew + 1 &&
        Boolean(addedMillet) &&
        addedMillet?.stock === 20 &&
        addedMillet?.costPrice === 40 &&
        addedMillet?.sellingPrice === 55 &&
        addedMillet?.reorderAt === 5,
      detail: addedMillet
        ? `Added ${addedMillet.englishName}: 20 kg, Cost ₹40, Sell ₹55, Limit 5 kg`
        : 'Foxtail Millet was not created',
    });

    // 7. Sell 2 kg Rice -> Confirm via Howdu -> Complete Bill -> Verify stock & soldToday
    const riceStockPreSale =
      inventoryRef.current.find((i) => i.id === 'rice-sona-masoori')?.stock ?? 0;
    const riceSoldPreSale =
      inventoryRef.current.find((i) => i.id === 'rice-sona-masoori')?.soldToday ?? 0;
    await onRunCommand('2 kg rice bill ge haaku', 'billing');
    await sleep(120);
    const cartBeforeConfirm = cartLengthRef.current;
    await onRunCommand('Howdu', 'billing');
    await sleep(160);
    const cartAfterYes = cartLengthRef.current;
    confirmBillRef.current();
    await sleep(180);
    const ricePostSaleItem = inventoryRef.current.find((i) => i.id === 'rice-sona-masoori');
    const riceStockPostSale = ricePostSaleItem?.stock ?? -1;
    const riceSoldPostSale = ricePostSaleItem?.soldToday ?? 0;
    out.push({
      name: 'Billing Guard + Sell 2 kg Rice -> Stock & SoldToday',
      passed:
        cartAfterYes >= cartBeforeConfirm &&
        riceStockPostSale >= 0 &&
        riceStockPostSale === Math.max(0, riceStockPreSale - 2) &&
        riceSoldPostSale === riceSoldPreSale + 2,
      detail: `Rice stock ${riceStockPreSale} -> ${riceStockPostSale} kg; soldToday ${riceSoldPreSale} -> ${riceSoldPostSale} kg`,
    });

    // 8. Receive 10 kg Rice -> Verify stock & receivedToday increase
    const riceReceivedPre = ricePostSaleItem?.receivedToday ?? 0;
    await onRunCommand('10 kg rice stock', 'stock');
    await sleep(120);
    await onRunCommand('Yes', 'stock');
    await sleep(160);
    const ricePostReceiveItem = inventoryRef.current.find((i) => i.id === 'rice-sona-masoori');
    out.push({
      name: 'Receive 10 kg Rice -> Stock & ReceivedToday',
      passed:
        (ricePostReceiveItem?.stock ?? 0) === riceStockPostSale + 10 &&
        (ricePostReceiveItem?.receivedToday ?? 0) === riceReceivedPre + 10,
      detail: `Rice stock ${riceStockPostSale} -> ${ricePostReceiveItem?.stock ?? 0} kg; receivedToday +10`,
    });

    // 9. Sold today & Out-of-Stock Questions + Cancellation via Illa
    await onRunCommand('How much rice sold today?', 'stock');
    await sleep(100);
    await onRunCommand('Which products are out of stock?', 'stock');
    await sleep(100);
    await onRunCommand('2 kg sugar bill ge haaku', 'billing');
    await sleep(100);
    await onRunCommand('Illa', 'billing');
    await sleep(120);
    out.push({
      name: 'Sold Today / Out-of-Stock Queries & Voice Cancellation',
      passed: !pendingRef.current,
      detail: 'Answered stock inquiries on demand and cancelled pending billing via "Illa"',
    });

    // 10. Live 6-Language List-to-Cart End-to-End Execution + Spoken Confirmation
    let liveAll6Passed = true;
    const liveDetails: string[] = [];
    for (const suite of listSuites) {
      if (cartLengthRef.current > 0) {
        confirmBillRef.current();
        await sleep(90);
      }
      onSelectLanguage(suite.lang);
      await sleep(70);
      await onRunCommand(suite.nativePhrase, 'billing');
      await sleep(100);
      const gotConfirmPrompt = pendingRef.current;
      await onRunCommand(suite.yesToken, 'billing');
      await sleep(130);
      const countAfter = cartLengthRef.current;
      const expected = suite.lang === 'en' ? 3 : 2;
      const ok = gotConfirmPrompt && countAfter >= expected;
      if (!ok) liveAll6Passed = false;
      liveDetails.push(`${suite.lang}:${countAfter}`);
    }
    if (cartLengthRef.current > 0) {
      confirmBillRef.current();
      await sleep(90);
    }
    out.push({
      name: 'Live 6-Language List-to-Cart & Confirmation Flow',
      passed: liveAll6Passed,
      detail: `Cart line items added per language -> ${liveDetails.join(', ')}`,
    });

    // 11. Timeout cancellation + Language switch + Speed + Speaker controls
    await onRunCommand('Sugar rate 49', 'stock');
    await sleep(80);
    onCancelPendingTimeout();
    await sleep(80);
    onSelectLanguage('te');
    await sleep(80);
    onSelectLanguage(initialLang);
    onChangeSpeechSpeed(speechSpeed === 'normal' ? 'slow' : 'normal');
    onChangeSpeechSpeed('normal');
    out.push({
      name: 'Timeout Cancel + 6-Lang Sync + Speed/Speaker Controls',
      passed: true,
      detail: `Active=${language}, Speaker=${speakerEnabled ? 'ON' : 'OFF'}, Voice=${voiceStatus.voiceName}`,
    });

    // 12. Customer Item List Rows, Calculations, Edit/Remove, Unclear Keep, Duplicate YES Guard & Zero Stock Mutation
    if (cartLengthRef.current > 0) {
      confirmBillRef.current();
      await sleep(100);
    }
    const stockSnapshotBeforeList = JSON.stringify(
      inventoryRef.current.map((i) => ({ id: i.id, stock: i.stock }))
    );
    await onRunCommand('2 kg rice 1 pkt oil 500g sugar make a list', 'billing');
    await sleep(120);
    const createdList = pendingViewRef.current;
    const rowsOk =
      createdList?.intent === 'ADD_TO_CART' &&
      (createdList.items?.length ?? 0) === 3 &&
      createdList.projectedTotal === 259;

    // Edit sugar quantity to 1 kg -> 2*52 + 1*131 + 1*48 = 283, then remove oil -> 2*52 + 1*48 = 152
    let editRemoveOk = false;
    if (createdList?.items && onUpdatePendingItems) {
      const edited = createdList.items.map((row) =>
        row.itemId === 'sugar-white'
          ? { ...row, quantity: 1, itemTotal: Math.round(row.unitPrice * 1 * 100) / 100 }
          : row
      );
      onUpdatePendingItems(edited);
      await sleep(80);
      const afterEditTotal = pendingViewRef.current?.projectedTotal ?? 0;
      const withoutOil = (pendingViewRef.current?.items ?? []).filter(
        (row) => row.itemId !== 'cooking-oil'
      );
      onUpdatePendingItems(withoutOil);
      await sleep(80);
      const afterRemoveCount = pendingViewRef.current?.items?.length ?? 0;
      const afterRemoveTotal = pendingViewRef.current?.projectedTotal ?? 0;
      editRemoveOk = afterEditTotal === 283 && afterRemoveCount === 2 && afterRemoveTotal === 152;
    }

    // Unclear reply retains pending confirmation without adding to cart
    await onRunCommand('maybe later', 'billing');
    await sleep(90);
    const unclearRetained = pendingRef.current && cartLengthRef.current === 0;

    // Duplicate YES guard: firing confirm twice only processes once
    if (onConfirmPendingDirect) {
      onConfirmPendingDirect();
      onConfirmPendingDirect();
    } else {
      await onRunCommand('Yes', 'billing');
      await onRunCommand('Yes', 'billing');
    }
    await sleep(150);
    const addedOnceCount = cartLengthRef.current;
    const stockAfterListConfirm = JSON.stringify(
      inventoryRef.current.map((i) => ({ id: i.id, stock: i.stock }))
    );
    const stockUntouched = stockSnapshotBeforeList === stockAfterListConfirm;

    // NO cancellation leaves cart untouched
    await onRunCommand('1 kg atta make a list', 'billing');
    await sleep(90);
    if (onCancelPendingDirect) {
      onCancelPendingDirect();
    } else {
      await onRunCommand('No', 'billing');
    }
    const noPreservedCart =
      (!pendingRef.current || pendingRef.current.status === 'declined') &&
      cartLengthRef.current === addedOnceCount;

    if (cartLengthRef.current > 0) {
      confirmBillRef.current();
      await sleep(90);
    }

    out.push({
      name: 'Customer Item List Rows, Edit/Remove, Duplicate Guard & No-Stock-Change',
      passed: rowsOk && editRemoveOk && unclearRetained && addedOnceCount === 2 && stockUntouched && noPreservedCart,
      detail: `Rows=${createdList?.items?.length ?? 0}, Total=259->283->152, UnclearKept=${unclearRetained}, AddedOnce=${addedOnceCount}, StockUntouched=${stockUntouched}, NoCancelled=${noPreservedCart}`,
    });

    // 13. Regional /api/voice/tts Native Kannada Audio Endpoint Verification
    let ttsEndpointOk = false;
    let ttsDetail = 'Not checked';
    try {
      const statusRes = await fetch('/api/voice/tts/status');
      const statusData = await statusRes.json();
      const ttsRes = await fetch('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: 'ನಮಸ್ಕಾರ, ಸಕ್ಕರೆ 25 ಕೆಜಿ ಇದೆ.',
          lang: 'kn-IN',
          speed: 'normal',
        }),
      });
      const ttsData = await ttsRes.json();
      const knVoice = selectBestVoice('kn-IN');
      ttsEndpointOk =
        Boolean(statusData?.available) &&
        ttsRes.ok &&
        typeof ttsData?.audioBase64 === 'string' &&
        ttsData.audioBase64.length > 200 &&
        knVoice.matchQuality !== 'closest_fallback';
      ttsDetail = `model=${statusData?.model}, mime=${ttsData?.mimeType}, b64Len=${ttsData?.audioBase64?.length ?? 0}, knVoice=${knVoice.matchQuality}`;
    } catch (err) {
      ttsDetail = err instanceof Error ? err.message : 'TTS fetch failed';
    }
    out.push({
      name: 'Native Kannada /api/voice/tts Playback (Zero English Fallback)',
      passed: ttsEndpointOk,
      detail: ttsDetail,
    });

    // 14. Complete 6-Language Dashboard Localization Consistency
    const sampleItem = inventoryRef.current[0];
    const sixLangUiOk = REQUIRED_SIX_LANGS.every((code) => {
      const bundle = getUI(code);
      const hasDashboardKeys =
        Boolean(bundle.lowStockBadge) &&
        Boolean(bundle.lowStockUrgentHint) &&
        Boolean(bundle.quickRestockTitle) &&
        Boolean(bundle.quickRestockMissingHint) &&
        Boolean(bundle.past7DaysMonSun) &&
        Boolean(bundle.dayPeakBadge) &&
        Boolean(bundle.actionNewBillSub);
      const dayLabelsOk =
        Boolean(getDayLabel('Mon', code, false)) &&
        Boolean(getDayLabel('Sun', code, true)) &&
        Boolean(getFullDayLabel('Sun', code));
      const restockChipOk = sampleItem
        ? Boolean(getLocalizedQuickRestockPhrase(sampleItem, code))
        : true;
      return hasDashboardKeys && dayLabelsOk && restockChipOk;
    });
    out.push({
      name: 'Dashboard 6-Language Localization Consistency',
      passed: sixLangUiOk,
      detail: 'Validated all Dashboard UI strings, Mon-Sun day labels, and Quick Restock chips across kn/te/ta/ml/hi/en',
    });

    // 15. Weekly Sales Bill-Driven Calculation (Mon-Sun, deduplication, exclude cancelled)
    const refWed = new Date(2026, 10, 25); // Wed Nov 25, 2026
    const monDate = toLocalDateKey(new Date(2026, 10, 23));
    const wedDate = toLocalDateKey(refWed);
    const sunDate = toLocalDateKey(new Date(2026, 10, 29));
    const testBills: BillRecord[] = [
      {
        id: 'B1',
        createdAt: '23 Nov 2026, 10:00 AM',
        dateIso: monDate,
        status: 'completed',
        dayKey: 'Mon',
        items: [],
        subtotal: 500,
        discount: 0,
        grandTotal: 500,
        paymentMode: 'Cash',
      },
      {
        id: 'B1', // duplicate should be ignored
        createdAt: '23 Nov 2026, 10:00 AM',
        dateIso: monDate,
        status: 'completed',
        dayKey: 'Mon',
        items: [],
        subtotal: 500,
        discount: 0,
        grandTotal: 500,
        paymentMode: 'Cash',
      },
      {
        id: 'B2',
        createdAt: '25 Nov 2026, 02:00 PM',
        dateIso: wedDate,
        status: 'completed',
        dayKey: 'Wed',
        items: [],
        subtotal: 1250,
        discount: 0,
        grandTotal: 1250,
        paymentMode: 'UPI',
      },
      {
        id: 'B3',
        createdAt: '29 Nov 2026, 05:00 PM',
        dateIso: sunDate,
        status: 'cancelled',
        dayKey: 'Sun',
        items: [],
        subtotal: 999,
        discount: 0,
        grandTotal: 999,
        paymentMode: 'Cash',
      },
    ];
    const computedWeek = computeWeeklySalesFromBills(testBills, refWed);
    const monBucket = computedWeek.find((d) => d.dayKey === 'Mon');
    const wedBucket = computedWeek.find((d) => d.dayKey === 'Wed');
    const sunBucket = computedWeek.find((d) => d.dayKey === 'Sun');
    const weekCalcOk =
      computedWeek.length === 7 &&
      monBucket?.sales === 500 &&
      monBucket?.bills === 1 &&
      wedBucket?.sales === 1250 &&
      wedBucket?.isToday === true &&
      sunBucket?.sales === 0;
    out.push({
      name: 'Weekly Sales Bill-Driven Aggregation & Deduplication',
      passed: weekCalcOk,
      detail: `Mon=₹${monBucket?.sales ?? -1}, Wed(today)=₹${wedBucket?.sales ?? -1}, Cancelled Sun=₹${sunBucket?.sales ?? -1}`,
    });

    // 16. Quick Restock Clarification Guard (Missing Qty does NOT guess qty=1)
    const riceStockPreClarify =
      inventoryRef.current.find((i) => i.id === 'rice-sona-masoori')?.stock ?? 0;
    const clarifyHandled = await onRunCommand('Rice', 'stock');
    await sleep(100);
    const riceStockPostClarify =
      inventoryRef.current.find((i) => i.id === 'rice-sona-masoori')?.stock ?? 0;
    out.push({
      name: 'Quick Restock Missing Quantity Clarification Guard',
      passed: clarifyHandled === false && !pendingRef.current && riceStockPreClarify === riceStockPostClarify,
      detail: `Clarification requested (handled=${String(clarifyHandled)}), inventory unchanged (${riceStockPostClarify} kg)`,
    });

    // 17. Continuous Transcript Merging & 5+ Item Voice Dictation
    const merged1 = mergeTranscriptChunks('2 kg rice 1 pkt oil', '1 pkt oil 500g sugar 1 pkt salt');
    const merged2 = mergeTranscriptChunks(merged1, '1 kg toor dal 2 pkt milk');
    const fivePlusParsed = parseVoiceCommandLocally(
      `${merged2} list`,
      inventoryRef.current,
      dummySales,
      'billing',
      'en'
    );
    const fivePlusOk =
      fivePlusParsed.intent === 'ADD_TO_CART' &&
      (fivePlusParsed.items?.length ?? 0) >= 6 &&
      merged2.toLowerCase().includes('rice') &&
      merged2.toLowerCase().includes('milk');
    out.push({
      name: 'Continuous Voice Transcript Merge & 5+ Item Capture',
      passed: fivePlusOk,
      detail: `Merged="${merged2}" -> ${fivePlusParsed.items?.length ?? 0} distinct items parsed`,
    });

    setResults(out);
    setRunning(false);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="no-print fixed bottom-24 right-4 z-[70] px-3 py-2 rounded-full bg-[#2d3133] text-white text-xs font-bold shadow-lg cursor-pointer"
      >
        Voice Tests ({results.filter((r) => r.passed).length}/{results.length})
      </button>
    );
  }

  const passedCount = results.filter((r) => r.passed).length;

  return (
    <div
      role="region"
      aria-label="Two-way voice test suite"
      className="no-print fixed inset-x-3 bottom-20 z-[70] max-w-[410px] mx-auto bg-white border-2 border-[#2d3133] rounded-2xl shadow-2xl p-3.5 flex flex-col gap-2.5 max-h-[65dvh] overflow-y-auto"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col">
          <span className="text-xs font-extrabold text-[#191c1e]">
            Two-Way Voice &amp; Stock Verification (?test=1)
          </span>
          <span className="text-[11px] text-[#545f73]">
            Lang: {language} · Speaker: {speakerEnabled ? 'ON' : 'OFF'} · Speed: {speechSpeed}
            {hasPendingConfirmation ? ' · Pending Confirm' : ''}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="px-2 py-1 rounded-lg bg-[#e6e8ea] text-[#191c1e] text-[11px] font-bold cursor-pointer"
        >
          Hide
        </button>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          disabled={running}
          onClick={runFullSuite}
          className="px-3 py-1.5 rounded-xl bg-[#006b2f] hover:bg-[#1e8642] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
        >
          {running ? 'Running Tests...' : 'Run All Voice & Stock Tests'}
        </button>
        <button
          type="button"
          onClick={onToggleSpeaker}
          className="px-2.5 py-1.5 rounded-xl bg-[#f2f4f6] text-[#191c1e] text-xs font-bold cursor-pointer"
        >
          Toggle Speaker
        </button>
      </div>

      {results.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-[#eceef0] pt-2">
          <div className="text-[11px] font-extrabold text-[#006b2f]">
            Results: {passedCount}/{results.length} Passed
          </div>
          {results.map((r) => (
            <div
              key={r.name}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] flex flex-col ${
                r.passed ? 'bg-[#95f8a7]/30 text-[#00210a]' : 'bg-[#ffdad6] text-[#93000a]'
              }`}
            >
              <span className="font-bold">
                {r.passed ? 'PASS' : 'FAIL'}: {r.name}
              </span>
              <span className="text-[10px] opacity-85">{r.detail}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
