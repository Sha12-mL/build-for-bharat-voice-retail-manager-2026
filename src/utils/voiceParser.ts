import { AppLanguage, InventoryItem } from '../types';
import { getAllLocalizedItemNames, getItemDisplayName } from './i18n';
import { detectPureListStartCommand, stripAllListTriggerPhrases } from './listTriggers';
import { buildListActivationSpeech, buildStockClarificationSpeech } from './voiceResponses';

export type StockQueryType =
  | 'available'
  | 'sold_today'
  | 'out_of_stock'
  | 'low_stock'
  | 'summary';

export interface ParsedVoiceResult {
  intent:
    | 'START_LIST'
    | 'ADD_TO_CART'
    | 'CHECK_STOCK'
    | 'SALES_SUMMARY'
    | 'UPDATE_PRICE'
    | 'ADD_STOCK'
    | 'GENERAL_INFO';
  stockQueryType?: StockQueryType;
  stockClarificationNeeded?:
    | 'missing_item'
    | 'missing_quantity'
    | 'unclear'
    | 'negative_qty'
    | 'incompatible_unit';
  isNewItemRequest?: boolean;
  items?: {
    itemId: string;
    itemName?: string;
    unit?: 'kg' | 'pkt' | 'ltr';
    estimatedPrice?: number;
    costPrice?: number;
    reorderAt?: number;
    quantity?: number;
    hasExplicitQuantity?: boolean;
    newPrice?: number;
    priceDelta?: number;
  }[];
  replyTitle: string;
  replyText: string;
  transcript?: string;
  source: 'gemini' | 'local';
}

const MULTILINGUAL_NUMBER_WORDS: Record<string, number> = {
  // Kannada
  ಒಂದು: 1,
  ondu: 1,
  ಒಂದೂವರೆ: 1.5,
  ಎರಡು: 2,
  eradu: 2,
  yeradu: 2,
  ಮೂರು: 3,
  mooru: 3,
  muru: 3,
  ನಾಲ್ಕು: 4,
  nalku: 4,
  naalku: 4,
  ಐದು: 5,
  aidu: 5,
  ಆರು: 6,
  aaru: 6,
  ಏಳು: 7,
  elu: 7,
  ಎಂಟು: 8,
  entu: 8,
  ಹತ್ತು: 10,
  hattu: 10,
  ಅರ್ಧ: 0.5,
  ardha: 0.5,
  ಕಾಲು: 0.25,
  kaalu: 0.25,
  // Telugu
  ఒకటి: 1,
  ఒక: 1,
  okati: 1,
  oka: 1,
  రెండు: 2,
  rendu: 2,
  మూడు: 3,
  moodu: 3,
  mudu: 3,
  నాలుగు: 4,
  naalugu: 4,
  nalugu: 4,
  ఐదు: 5,
  ఆరు: 6,
  ఏడు: 7,
  పది: 10,
  padi: 10,
  అర: 0.5,
  ara: 0.5,
  పావు: 0.25,
  paavu: 0.25,
  // Tamil
  ஒன்று: 1,
  ஒரு: 1,
  onru: 1,
  onnu: 1,
  oru: 1,
  இரண்டு: 2,
  irandu: 2,
  மூன்று: 3,
  மூணு: 3,
  moondru: 3,
  moonu: 3,
  நான்கு: 4,
  நாலு: 4,
  naanku: 4,
  naalu: 4,
  ஐந்து: 5,
  அஞ்சு: 5,
  ainthu: 5,
  anju: 5,
  ஆறு: 6,
  பத்து: 10,
  paththu: 10,
  pathu: 10,
  அரை: 0.5,
  arai: 0.5,
  கால்: 0.25,
  kaal: 0.25,
  // Malayalam
  ഒന്ന്: 1,
  ഒരു: 1,
  രണ്ട്: 2,
  randu: 2,
  മൂന്ന്: 3,
  moonnu: 3,
  നാല്: 4,
  അഞ്ച്: 5,
  anchu: 5,
  ആറ്: 6,
  പത്ത്: 10,
  അര: 0.5,
  കാൽ: 0.25,
  // Hindi
  एक: 1,
  ek: 1,
  दो: 2,
  do: 2,
  तीन: 3,
  teen: 3,
  चार: 4,
  chaar: 4,
  char: 4,
  पांच: 5,
  पाँच: 5,
  paanch: 5,
  panch: 5,
  छह: 6,
  chhah: 6,
  chhe: 6,
  सात: 7,
  saat: 7,
  आठ: 8,
  aath: 8,
  दस: 10,
  das: 10,
  आधा: 0.5,
  aadha: 0.5,
  adha: 0.5,
  पाव: 0.25,
  paav: 0.25,
  डेढ़: 1.5,
  dedh: 1.5,
  ढाई: 2.5,
  dhai: 2.5,
  // English
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  half: 0.5,
  quarter: 0.25,
};

const CONJUNCTION_SPLIT_RE =
  /,|\band\b|\bmathu\b|\bmattu\b|\bhaagu\b|\baur\b|\btatha\b|\bmariyu\b|\binkaa\b|\binka\b|\bmatrum\b|\bappuram\b|\bpinne\b|\bkoodi\b|ಮತ್ತು|ಹಾಗೂ|और|तथा|మరియు|ఇంకా|மற்றும்|அப்புறம்|പിന്നെ|കൂടി|\n/gi;

const CONJUNCTION_START_RE =
  /^(?:mathu|mattu|haagu|aur|tatha|mariyu|inkaa|inka|matrum|appuram|pinne|koodi|ಮತ್ತು|ಹಾಗೂ|और|तथा|మరియు|ఇంకా|மற்றும்|அப்புறம்|പിന്നെ|കൂടി|and|,)/i;

function cleanVoiceCommandText(rawText: string): string {
  const withoutTriggers = stripAllListTriggerPhrases(rawText)
    .replace(/\b(?:one|1)\s+and\s+(?:a\s+)?half\b/gi, '1.5')
    .replace(/\b(?:two|2)\s+and\s+(?:a\s+)?half\b/gi, '2.5')
    .replace(/\b(?:three|3)\s+and\s+(?:a\s+)?half\b/gi, '3.5')
    .replace(/\b(?:four|4)\s+and\s+(?:a\s+)?half\b/gi, '4.5')
    .replace(/\b(?:five|5)\s+and\s+(?:a\s+)?half\b/gi, '5.5');
  return withoutTriggers
    .replace(
      /\b(?:extra|more|innu|matte|mattastu|aur|inkaa|innum)\b|ಇನ್ನೂ|ಮತ್ತೆ|ಹೊಸದಾಗಿ|और|ఇంకా|இன்னும்|കൂടി/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function matchMultilingualNumberWord(segment: string): number | null {
  const lower = segment.toLowerCase();
  for (const [word, val] of Object.entries(MULTILINGUAL_NUMBER_WORDS)) {
    const isAscii = /^[\x00-\x7F]+$/.test(word);
    if (isAscii) {
      const re = new RegExp(`\\b${word}\\b`, 'i');
      if (re.test(lower)) return val;
    } else if (lower.includes(word)) {
      return val;
    }
  }
  return null;
}

const NOISE_ONLY_TRANSCRIPT_RE =
  /^(?:[\s.,!?;:\-_*~…"'()[\]।]+|\[?\s*(?:inaudible|noise|silence|music|background\s*noise|static|unintelligible|unclear)\s*\]?|\(\s*(?:inaudible|noise|silence|music|background\s*noise|static|unintelligible|unclear)\s*\))$/i;

export function isNoisyOrUnclearTranscript(rawText: string): boolean {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return true;
  if (NOISE_ONLY_TRANSCRIPT_RE.test(trimmed)) return true;
  const meaningful = trimmed.replace(/[^\p{L}\p{N}]/gu, '');
  if (meaningful.length < 2) return true;
  return false;
}

function matchFractionOrMixedNumber(segment: string): number | null {
  const mixedMatch = segment.match(/(\d+)\s+(\d+)\s*\/\s*(\d+)/);
  if (mixedMatch) {
    const whole = parseInt(mixedMatch[1], 10);
    const num = parseInt(mixedMatch[2], 10);
    const den = parseInt(mixedMatch[3], 10);
    if (den > 0) {
      return Math.round((whole + num / den) * 100) / 100;
    }
  }

  const fracMatch = segment.match(/(?:^|\s)(\d+)\s*\/\s*(\d+)(?:\s|$)/);
  if (fracMatch) {
    const num = parseInt(fracMatch[1], 10);
    const den = parseInt(fracMatch[2], 10);
    if (den > 0) {
      return Math.round((num / den) * 100) / 100;
    }
  }

  const lower = segment.toLowerCase();
  if (/\b(?:one|1)\s+and\s+(?:a\s+)?half\b/.test(lower)) return 1.5;
  if (/\b(?:two|2)\s+and\s+(?:a\s+)?half\b/.test(lower)) return 2.5;
  if (/\b(?:three|3)\s+and\s+(?:a\s+)?half\b/.test(lower)) return 3.5;

  return null;
}

function extractQuantityFromSegment(segment: string, itemUnit?: string): number {
  const gramMatch = segment.match(
    /(\d+(?:\.\d+)?)\s*(?:g|gm|gms|grams?|ಗ್ರಾಂ|ग्राम|గ్రాము(?:లు)?|గ్రామ్|గ్రా|கிராம்|ഗ്രാം)/i
  );
  if (gramMatch) {
    return Math.max(0.1, Math.round((parseFloat(gramMatch[1]) / 1000) * 100) / 100);
  }
  const mlMatch = segment.match(/(\d+(?:\.\d+)?)\s*(?:ml|ಎಂಎಲ್|मिली|ఎంఎల్|மி\.?லி|മില്ലി)/i);
  if (mlMatch) {
    const ml = parseFloat(mlMatch[1]);
    if (itemUnit === 'pkt') {
      return Math.max(1, Math.round(ml / 500));
    }
    return Math.max(0.25, Math.round((ml / 1000) * 100) / 100);
  }
  const fracVal = matchFractionOrMixedNumber(segment);
  if (fracVal !== null) {
    return fracVal;
  }
  const numMatch = segment.match(/(\d+(?:\.\d+)?)/);
  if (numMatch) {
    return parseFloat(numMatch[1]);
  }
  const wordVal = matchMultilingualNumberWord(segment);
  if (wordVal !== null) {
    return wordVal;
  }
  return 1;
}

function hasQuantitySignal(segment: string): boolean {
  if (matchFractionOrMixedNumber(segment) !== null) return true;
  if (/(\d+(?:\.\d+)?)/.test(segment)) return true;
  return matchMultilingualNumberWord(segment) !== null;
}

interface AliasOccurrence {
  item: InventoryItem;
  start: number;
  end: number;
}

function buildInventoryAliasPairs(inventory: InventoryItem[]): { alias: string; item: InventoryItem }[] {
  const aliasPairs: { alias: string; item: InventoryItem }[] = [];
  const seen = new Set<string>();
  const addAlias = (raw: string, item: InventoryItem) => {
    const a = raw.trim().toLowerCase();
    if (a.length < 2) return;
    const key = `${item.id}::${a}`;
    if (seen.has(key)) return;
    seen.add(key);
    aliasPairs.push({ alias: a, item });
  };

  for (const item of inventory) {
    for (const alias of item.aliases) {
      addAlias(alias, item);
    }
    addAlias(item.kannadaName.split('(')[0], item);
    addAlias(item.englishName.split('(')[0], item);
    for (const locName of getAllLocalizedItemNames(item.id)) {
      addAlias(locName.split('(')[0], item);
    }
  }
  aliasPairs.sort((a, b) => b.alias.length - a.alias.length);
  return aliasPairs;
}

function extractMultipleItemsFromText(
  text: string,
  inventory: InventoryItem[]
): { itemId: string; quantity: number; hasExplicitQuantity: boolean }[] {
  // Build sorted alias list (longest first) across aliases + localized names
  const aliasPairs = buildInventoryAliasPairs(inventory);

  const occurrences: AliasOccurrence[] = [];
  const occupiedRanges: [number, number][] = [];

  for (const { alias, item } of aliasPairs) {
    const isAscii = /^[\x00-\x7F]+$/.test(alias);
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = isAscii
      ? new RegExp(`\\b${escaped}\\b`, 'gi')
      : new RegExp(escaped, 'gi');

    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      const overlaps = occupiedRanges.some(([s, e]) => !(end <= s || start >= e));
      if (!overlaps) {
        occupiedRanges.push([start, end]);
        occurrences.push({ item, start, end });
      }
    }
  }

  occurrences.sort((a, b) => a.start - b.start);

  // Merge adjacent occurrences referring to the exact same item (e.g., "sona masoori rice")
  const deduped: AliasOccurrence[] = [];
  for (const occ of occurrences) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.item.id === occ.item.id && occ.start - prev.end <= 14) {
      prev.end = occ.end;
    } else {
      deduped.push({ ...occ });
    }
  }

  const foundItems: { itemId: string; quantity: number; hasExplicitQuantity: boolean }[] = [];
  let consumedUntil = 0;

  for (let i = 0; i < deduped.length; i++) {
    const curr = deduped[i];
    const prevEnd = Math.max(consumedUntil, i > 0 ? deduped[i - 1].end : 0);
    const nextStart = i < deduped.length - 1 ? deduped[i + 1].start : text.length;

    const rawBeforeChunk = text.slice(prevEnd, curr.start).trim();
    // Only take the tail after the last conjunction so an earlier item's post-quantity never bleeds onto this item
    const beforeParts = rawBeforeChunk.split(CONJUNCTION_SPLIT_RE);
    const beforeChunk = (beforeParts[beforeParts.length - 1] || '').trim();
    const afterChunk = text.slice(curr.end, nextStart).trim();

    let qty = 1;
    let hasExplicitQuantity = false;
    if (beforeChunk && hasQuantitySignal(beforeChunk)) {
      qty = extractQuantityFromSegment(beforeChunk, curr.item.unit);
      hasExplicitQuantity = true;
      consumedUntil = curr.end;
    } else if (afterChunk && !CONJUNCTION_START_RE.test(afterChunk) && hasQuantitySignal(afterChunk)) {
      // Handle post-item quantity like "rice 2 kilo" / "అరిసి 2 కిలో" when nothing precedes it
      const firstHalf = afterChunk.split(CONJUNCTION_SPLIT_RE)[0];
      if (hasQuantitySignal(firstHalf)) {
        qty = extractQuantityFromSegment(firstHalf, curr.item.unit);
        hasExplicitQuantity = true;
        consumedUntil = curr.end + firstHalf.length;
      } else {
        consumedUntil = curr.end;
      }
    } else {
      consumedUntil = curr.end;
    }

    const existing = foundItems.find((entry) => entry.itemId === curr.item.id);
    if (existing) {
      existing.quantity = Math.round((existing.quantity + qty) * 100) / 100;
      existing.hasExplicitQuantity = existing.hasExplicitQuantity || hasExplicitQuantity;
    } else {
      foundItems.push({ itemId: curr.item.id, quantity: qty, hasExplicitQuantity });
    }
  }

  return foundItems;
}

export type VoiceContextMode = 'billing' | 'stock' | 'assistant';

const UNIT_PATTERN =
  '(?:kilos?|kilograms?|kgs?|kg|pkts?|packets?|packs?|ltrs?|litres?|liters?|ltr|bottles?|btls?|pieces?|pcs?|bags?|box(?:es)?|ಕೆ\\.?\\s*ಜಿ\\.?|ಕಿಲೋ(?:ಗ್ರಾಂ)?|ಪ್ಯಾಕೆಟ್|ಲೀಟರ್|ಚೀಲ|किलो|किग्रा|पैकेट|लीटर|पीस|बोतल|కిలోల?|కిలోలు|కే\\.?\\s*జీ\\.?|ప్యాకెట్|లీటర్|கிலோ|பாக்கெட்|லிட்டர்|பீஸ்|കിലോ|പാക്കറ്റ്|ലിറ്റർ)';

function normalizeSpokenUnit(rawUnit?: string): 'kg' | 'pkt' | 'ltr' {
  const u = (rawUnit || '').toLowerCase();
  if (/(?:ltr|lit|ಲೀಟರ್|लीटर|లీటర్|லிட்டர்|ലിറ്റർ)/.test(u)) return 'ltr';
  if (/(?:pkt|pack|bag|box|bottle|btl|piece|pcs|ಪ್ಯಾಕೆಟ್|ಚೀಲ|पैकेट|पीस|बोतल|ప్యాకెట్|பாக்கெட்|பீஸ்|പാക്കറ്റ്)/.test(u)) return 'pkt';
  return 'kg';
}

function hasIncompatibleSpokenUnit(
  rawText: string,
  itemId: string,
  inventory: InventoryItem[]
): boolean {
  const inv = inventory.find((i) => i.id === itemId);
  if (!inv) return false;
  const lower = rawText.toLowerCase();
  const spokeVolume =
    /(?:\b(?:ltrs?|litres?|liters?|ltr|ml|bottles?|btls?)\b|ಲೀಟರ್|ಎಂಎಲ್|लीटर|मिली|बोतल|లీటర్|ఎంఎల్|லிட்டர்|மி\.?லி|ലിറ്റർ|മില്ലി)/i.test(
      lower
    );
  const spokeWeight =
    /(?:\b(?:kilos?|kilograms?|kgs?|kg|grams?|gms?|gm|g)\b|ಕೆ\.?\s*ಜಿ\.?|ಕಿಲೋ|ಗ್ರಾಂ|किलो|किग्रा|ग्राम|కిలోల?|కిలోలు|కే\.?\s*జీ\.?|గ్రాము(?:లు)?|கிலோ|கிராம்|കിലോ|ഗ്രാം)/i.test(
      lower
    );

  if (inv.unit === 'kg' && spokeVolume && !spokeWeight) {
    return true;
  }
  if (inv.unit === 'ltr' && spokeWeight && !spokeVolume) {
    return true;
  }
  return false;
}

function extractCustomStockItemsFromText(
  rawText: string,
  alreadyMatchedIds: Set<string>,
  inventory: InventoryItem[]
): NonNullable<ParsedVoiceResult['items']> {
  const results: NonNullable<ParsedVoiceResult['items']> = [];
  const segments = rawText
    .split(CONJUNCTION_SPLIT_RE)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const seg of segments) {
    // Check if segment already maps to an inventory alias
    const segLower = seg.toLowerCase();
    const matchedInv = inventory.find((item) =>
      item.aliases.some((alias) => {
        const a = alias.trim().toLowerCase();
        if (a.length < 2) return false;
        const isAscii = /^[\x00-\x7F]+$/.test(a);
        return isAscii ? new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(segLower) : segLower.includes(a);
      })
    );
    if (matchedInv && alreadyMatchedIds.has(matchedInv.id)) {
      continue;
    }

    // Extract optional cost price, selling rate, and low-stock threshold if spoken inline
    let extractedCostPrice: number | undefined;
    const costMatch = seg.match(
      /(?:cost(?:\s*price)?|khareedi|purchase|ಖರೀದಿ\s*ಬೆಲೆ|खरीद)\s*(?:₹|rs\.?|is)?\s*(\d+(?:\.\d+)?)/i
    );
    if (costMatch) {
      const c = parseFloat(costMatch[1]);
      if (!Number.isNaN(c) && c > 0) extractedCostPrice = c;
    }

    let extractedReorderAt: number | undefined;
    const limitMatch = seg.match(
      /(?:limit|threshold|reorder(?:\s*at)?|low\s*stock(?:\s*limit)?|ಮಿತಿ|सीमा)\s*(?:is|at)?\s*(\d+(?:\.\d+)?)/i
    );
    if (limitMatch) {
      const r = parseFloat(limitMatch[1]);
      if (!Number.isNaN(r) && r >= 0) extractedReorderAt = r;
    }

    // Extract optional rate (e.g. "rate 48", "₹50", "50 rs")
    let extractedPrice: number | undefined;
    const rateMatch = seg.match(
      /(?:selling(?:\s*price)?|rate|price|ಬೆಲೆ|ದರ|₹)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:rs|rupees|roopayi|ರೂಪಾಯಿ)/i
    );
    if (rateMatch) {
      const p = parseFloat(rateMatch[1] || rateMatch[2]);
      if (!Number.isNaN(p) && p > 0) extractedPrice = p;
    }

    const segWithoutRate = seg
      .replace(/(?:cost(?:\s*price)?|khareedi|purchase|ಖರೀದಿ\s*ಬೆಲೆ|खरीद)\s*(?:₹|rs\.?|is)?\s*\d+(?:\.\d+)?/gi, ' ')
      .replace(/(?:limit|threshold|reorder(?:\s*at)?|low\s*stock(?:\s*limit)?|ಮಿತಿ|सीमा)\s*(?:is|at)?\s*\d+(?:\.\d+)?/gi, ' ')
      .replace(/(?:selling(?:\s*price)?|rate|price|ಬೆಲೆ|ದರ|₹)\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:rs|rupees|roopayi|ರೂಪಾಯಿ)/gi, ' ')
      .trim();

    // Pattern A: "<qty> <unit?> <itemName>" e.g. "25 kg ragi", "10 pkt maggi"
    const qtyFirstRe = new RegExp(
      `(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN})?\\s+(.+)$`,
      'i'
    );
    // Pattern B: "<itemName> <qty> <unit?>" e.g. "ragi 25 kg", "ರಾಗಿ 20 ಕೆಜಿ"
    const nameFirstRe = new RegExp(
      `^(.+?)\\s+(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN})?`,
      'i'
    );

    let rawName = '';
    let qty = 0;
    let unit: 'kg' | 'pkt' | 'ltr' = 'kg';

    const mQtyFirst = segWithoutRate.match(qtyFirstRe);
    const mNameFirst = segWithoutRate.match(nameFirstRe);

    if (mQtyFirst && (mQtyFirst[2] || !mNameFirst)) {
      qty = parseFloat(mQtyFirst[1]);
      unit = normalizeSpokenUnit(mQtyFirst[2]);
      rawName = mQtyFirst[3];
    } else if (mNameFirst) {
      rawName = mNameFirst[1];
      qty = parseFloat(mNameFirst[2]);
      unit = normalizeSpokenUnit(mNameFirst[3]);
    }

    if (!rawName || !qty || qty <= 0) continue;

    const cleanName = rawName
      .replace(
        /\b(?:add|new|item|product|grocery|stock|stack|stak|restock|godown|inventory|items|to|in|into|of|madu|maadu|madi|haaku|haaki|serisi|serisu|serisa|serisabeku|beku|arrived|bandide|please|jodo|cheyandi|podu|cherkku|kilos?|kilograms?|kgs?|kg|pkts?|packets?|ltrs?|litres?)\b|ಸ್ಟಾಕ್|ದಾಸ್ತಾನು|ಸರಕು|ಸೇರಿಸಿ|ಸೇರಿಸು|ಸೇರಿಸಬೇಕು|ಹಾಕು|ಹಾಕಿ|ಮಾಡು|ಮಾಡಿ|ಬೇಕು|ಬಂದಿದೆ|हों|जोड़ो|डालो|చేర్చు|சேர்க்க|ചേർക്കുക/gi,
        ' '
      )
      .replace(/\s+/g, ' ')
      .trim();

    if (cleanName.length < 2 || /^\d+$/.test(cleanName)) continue;

    const displayName = cleanName.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u0D7F]+/g, '-')
      .replace(/^-|-$/g, '');
    const customId = `custom-${slug || Date.now()}`;

    if (!alreadyMatchedIds.has(customId) && !results.some((r) => r.itemId === customId)) {
      results.push({
        itemId: customId,
        itemName: displayName,
        unit,
        quantity: qty,
        ...(extractedCostPrice ? { costPrice: extractedCostPrice } : {}),
        ...(extractedReorderAt !== undefined ? { reorderAt: extractedReorderAt } : {}),
        ...(extractedPrice ? { newPrice: extractedPrice, estimatedPrice: extractedPrice } : {}),
      });
    }
  }

  return results;
}

export function parseVoiceCommandLocally(
  rawText: string,
  inventory: InventoryItem[],
  salesSummary: { todaySales: number; todayBills: number; todayProfit: number },
  mode: VoiceContextMode = 'billing',
  lang: AppLanguage = 'kn'
): ParsedVoiceResult {
  if (isNoisyOrUnclearTranscript(rawText)) {
    const clarify = buildStockClarificationSpeech('unclear', lang);
    return {
      intent: 'GENERAL_INFO',
      stockClarificationNeeded: 'unclear',
      replyTitle: 'Voice Kirana',
      replyText: clarify.nativeText,
      transcript: rawText,
      source: 'local',
    };
  }

  // Safety guard: reject negative quantities (e.g. "-5 kg sugar", "minus 5 kg rice") before stripping numbers
  if (/(?:^|[\s,])-\s*\d+|\bminus\s+\d+|\bnegative\s+\d+/i.test(rawText)) {
    const negClarify = buildStockClarificationSpeech('negative_qty', lang);
    return {
      intent: 'GENERAL_INFO',
      stockClarificationNeeded: 'negative_qty',
      replyTitle: 'Invalid Quantity',
      replyText: negClarify.nativeText,
      transcript: rawText,
      source: 'local',
    };
  }

  // Activate Customer Item List hands-free when user speaks pure start-list phrase ("List Madu", "Start list", etc.)
  const pureListStart = detectPureListStartCommand(rawText, lang);
  if (pureListStart.matched) {
    const activationSpeech = buildListActivationSpeech(lang);
    return {
      intent: 'START_LIST',
      replyTitle: 'Customer Item List',
      replyText: activationSpeech.nativeText,
      transcript: rawText,
      source: 'local',
    };
  }

  const cleaned = cleanVoiceCommandText(rawText);
  const text = cleaned.toLowerCase();
  const rawLower = rawText.toLowerCase();

  const hasExplicitBillOrListContext =
    /\b(?:bill|list|cart|patti|jabitha|pattiyal|pattika|suchi|soochi)\b/i.test(rawLower) ||
    rawLower.includes('ಬಿಲ್') ||
    rawLower.includes('ಪಟ್ಟಿ') ||
    rawLower.includes('ಲಿಸ್ಟ್') ||
    rawLower.includes('ಲಿಷ್ಟ್') ||
    rawLower.includes('లిస్ట్') ||
    rawLower.includes('జాబితా') ||
    rawLower.includes('லிஸ்ட்') ||
    rawLower.includes('பட்டியல்') ||
    rawLower.includes('ലിസ്റ്റ്') ||
    rawLower.includes('പട്ടിക') ||
    rawLower.includes('लिस्ट') ||
    rawLower.includes('सूची');

  const hasStockNoun =
    text.includes('stock') ||
    text.includes('stack') ||
    text.includes('stak') ||
    text.includes('restock') ||
    text.includes('godown') ||
    text.includes('inventory') ||
    text.includes('ಸ್ಟಾಕ್') ||
    text.includes('ದಾಸ್ತಾನು') ||
    text.includes('ಸರಕು') ||
    text.includes('ಇನ್ವೆಂಟರಿ') ||
    text.includes('arrived') ||
    text.includes('received') ||
    text.includes('ಬಂದಿದೆ') ||
    text.includes('स्टॉक') ||
    text.includes('స్టాక్') ||
    text.includes('ఇరుப்பு') ||
    text.includes('இருப்பு') ||
    text.includes('ஸ்டாக்') ||
    text.includes('ஸ்டோக்') ||
    text.includes('സ്റ്റോക്ക്');

  const hasStockVerbs =
    text.includes('ಸೇರಿಸಿ') ||
    text.includes('ಸೇರಿಸು') ||
    text.includes('ಸೇರಿಸಬೇಕು') ||
    text.includes('ಹಾಕು') ||
    text.includes('ಹಾಕಿ') ||
    text.includes('serisabeku') ||
    text.includes('serisu') ||
    text.includes('serisi') ||
    text.includes('जोड़ो') ||
    text.includes('डालो') ||
    text.includes('जोड़ें') ||
    text.includes('జోడించు') ||
    text.includes('చేర్చు') ||
    text.includes('వేయి') ||
    text.includes('சேர்') ||
    text.includes('சேர்க்க') ||
    text.includes('ചേർക്കൂ') ||
    text.includes('ചേർക്കുക') ||
    text.includes('जोडा');

  const hasStockKeywords =
    hasStockNoun ||
    (!hasExplicitBillOrListContext && hasStockVerbs) ||
    (mode === 'assistant' &&
      /^\s*(?:add|restock)\b/i.test(text) &&
      !hasExplicitBillOrListContext &&
      /\d/.test(text));

  // Helper to match an inventory item safely (longest alias or localized name first)
  const matchedQueryItem = (() => {
    const aliasPairs = buildInventoryAliasPairs(inventory);
    for (const { alias, item } of aliasPairs) {
      const isAscii = /^[\x00-\x7F]+$/.test(alias);
      if (isAscii) {
        const re = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        if (re.test(text)) return item;
      } else if (text.includes(alias)) {
        return item;
      }
    }
    return undefined;
  })();

  // Detect 6-language stock inquiry questions FIRST (before SALES_SUMMARY steals "sold today" or ADD_STOCK steals "restock?")
  const isOutOfStockQuery =
    /(?:out\s*of\s*stock|zero\s*stock|no\s*stock|finished|empty|stock\s*illa|stock\s*khatam|saman\s*khatam|stock\s*ledu|stock\s*illai|out\s*stock)/i.test(
      text
    ) ||
    text.includes('ಖಾಲಿಯಾಗಿವೆ') ||
    text.includes('ಸ್ಟಾಕ್ ಇಲ್ಲ') ||
    text.includes('ಖಾಲಿ ಇದೆ') ||
    text.includes('आउट ऑफ स्टॉक') ||
    text.includes('खत्म') ||
    text.includes('స్టాక్ లేదు') ||
    text.includes('అయిపోయింది') ||
    text.includes('இருப்பு இல்லை') ||
    text.includes('ஸ்டாக் இல்லை') ||
    text.includes('தீர்ந்து') ||
    text.includes('സ്റ്റോക്കില്ല') ||
    text.includes('തീർന്നു');

  const isLowStockQuery =
    /(?:low\s*(?:in\s*)?stock|running\s*low|below\s*(?:limit|reorder)|stock\s*alert|what\s+(?:should\s+i|to)\s+restock|need\s+restock(?:ing)?|which\s+(?:items|products)\s+(?:are\s+low|need\s+restock)|kammi\s*stock|stock\s*kammi|kam\s*stock|thakkuva\s*stock|kuraivana|kuranja\s*stock)/i.test(
      text
    ) ||
    rawLower.includes('ಸ್ಟಾಕ್ ಅಲರ್ಟ್') ||
    rawLower.includes('ಮತ್ತೆ ತರಬೇಕು') ||
    rawLower.includes('ಯಾವ ವಸ್ತುಗಳನ್ನು ಮತ್ತೆ') ||
    rawLower.includes('ತರಬೇಕು') ||
    text.includes('స్టాక్ అలర్ట్') ||
    text.includes('మళ్లీ తెప్పించాలి') ||
    text.includes('ఏ వస్తువులు మళ్లీ') ||
    text.includes('ஸ்டாக் அலர்ட்') ||
    text.includes('மீண்டும் வாங்க வேண்டும்') ||
    text.includes('என்ன பொருட்களை மீண்டும்') ||
    text.includes('സ്റ്റോക്ക് അലർട്ട്') ||
    text.includes('വീണ്ടും വാങ്ങണം') ||
    text.includes('എന്തൊക്കെ സാധനങ്ങൾ വീണ്ടും') ||
    text.includes('स्टॉक अलर्ट') ||
    text.includes('दोबारा मंगानी') ||
    text.includes('कौन सी चीजें दोबारा') ||
    ((text.includes('ಕಡಿಮೆ') ||
      text.includes('कम') ||
      text.includes('తక్కువ') ||
      text.includes('குறை') ||
      text.includes('കുറ') ||
      text.includes('कमी')) &&
      (text.includes('stock') ||
        text.includes('ಸ್ಟಾಕ್') ||
        text.includes('ದಾಸ್ತಾನು') ||
        text.includes('ವಸ್ತು') ||
        text.includes('स्टॉक') ||
        text.includes('सामान') ||
        text.includes('స్టాక్') ||
        text.includes('వస్తువు') ||
        text.includes('இருப்பு') ||
        text.includes('ஸ்டாக்') ||
        text.includes('ஸ்டோக்') ||
        text.includes('பொருட்') ||
        text.includes('സ്റ്റോക്ക്') ||
        text.includes('സാധന')));

  const isSoldTodayQuery =
    /(?:\bsold(?:\s*today)?\b|\bmarata\b|\bbika\b|\bammindi\b|\bvirpanai\b|\bvittu\b|\bused\b)/i.test(text) ||
    text.includes('ಮಾರಾಟವಾಗಿದೆ') ||
    text.includes('ಖಾಲಿಯಾಗಿದೆ') ||
    text.includes('बिका') ||
    text.includes('అమ్ముడైంది') ||
    text.includes('விற்பனை') ||
    text.includes('വിറ്റു');

  const isGeneralAvailableQuery =
    /(?:\beshtide\b|\beshtu\s*ide\b|\bbaki\s*ide\b|\bavailable\b|\bremaining\b|\bleft\b|\bbalance\b|\bkitna\s*(?:hai|bacha|stock)\b|\bkitne\s*(?:hai|bache)\b|\bentha\s*(?:undi|migilindi)\b|\benni\s*unnayi\b|\bevvalavu\s*(?:irukku|ulladhu)\b|\bethra\s*(?:undu|bakki)\b|\bhow\s*(?:much|many)\b)/i.test(
      text
    ) ||
    text.includes('ಎಷ್ಟಿದೆ') ||
    text.includes('ಉಳಿದಿದೆ') ||
    text.includes('ಬಾಕಿ ಇದೆ') ||
    text.includes('कितना') ||
    text.includes('बचा') ||
    text.includes('ఎంత') ||
    text.includes('మిగిలి') ||
    text.includes('எவ்வளவு') ||
    text.includes('மீதி') ||
    text.includes('എത്ര') ||
    text.includes('ബാക്കി');

  const hasAddMutatingVerb =
    /\b(?:add|serisi|serisu|serisa|serisabeku|haaku|haaki|jodo|cherchandi|podu|cherkku|madu|maadu|madi)\b/i.test(
      text
    ) ||
    (/\brestock\b/i.test(text) && /\d/.test(text) && !/\b(?:what|which|need)\b|\?/i.test(text)) ||
    hasStockVerbs;

  const hasQuestionIntent =
    isOutOfStockQuery ||
    isLowStockQuery ||
    isSoldTodayQuery ||
    isGeneralAvailableQuery ||
    rawText.includes('?') ||
    ((text.includes('stock') ||
      text.includes('stack') ||
      text.includes('ಸ್ಟಾಕ್') ||
      text.includes('ದಾಸ್ತಾನು') ||
      text.includes('स्टॉक') ||
      text.includes('స్టాక్') ||
      text.includes('இருப்பு') ||
      text.includes('ஸ்டாக்') ||
      text.includes('സ്റ്റോക്ക്')) &&
      !/\d+/.test(text) &&
      !hasAddMutatingVerb);

  if (
    hasQuestionIntent &&
    (!hasAddMutatingVerb || isLowStockQuery || isOutOfStockQuery) &&
    !text.includes('rate') &&
    !text.includes('price') &&
    !text.includes('ಬೆಲೆ')
  ) {
    if (isOutOfStockQuery) {
      return {
        intent: 'CHECK_STOCK',
        stockQueryType: 'out_of_stock',
        replyTitle: 'Out of Stock Check',
        replyText: 'Checking out of stock products...',
        transcript: cleaned || rawText,
        source: 'local',
      };
    }
    if (isLowStockQuery) {
      return {
        intent: 'CHECK_STOCK',
        stockQueryType: 'low_stock',
        replyTitle: 'Low Stock Check',
        replyText: 'Checking low stock products...',
        transcript: cleaned || rawText,
        source: 'local',
      };
    }
    if (isSoldTodayQuery && (matchedQueryItem || text.includes('stock') || text.includes('item') || text.includes('product'))) {
      return {
        intent: 'CHECK_STOCK',
        stockQueryType: 'sold_today',
        ...(matchedQueryItem ? { items: [{ itemId: matchedQueryItem.id }] } : {}),
        replyTitle: 'Quantity Sold Today',
        replyText: 'Checking quantity sold today...',
        transcript: cleaned || rawText,
        source: 'local',
      };
    }
    if (matchedQueryItem) {
      return {
        intent: 'CHECK_STOCK',
        stockQueryType: 'available',
        items: [{ itemId: matchedQueryItem.id }],
        replyTitle: 'ದಾಸ್ತಾನು ಮಾಹಿತಿ (Stock Available)',
        replyText: `${matchedQueryItem.kannadaName}: ${matchedQueryItem.stock} ${matchedQueryItem.unit}`,
        transcript: cleaned || rawText,
        source: 'local',
      };
    }
    // General stock summary question ("How much stock is remaining?" without naming a single item)
    if (
      text.includes('stock') ||
      text.includes('inventory') ||
      text.includes('ಸ್ಟಾಕ್') ||
      text.includes('ದಾಸ್ತಾನು') ||
      text.includes('स्टॉक') ||
      text.includes('స్టాక్') ||
      text.includes('இருப்பு') ||
      text.includes('സ്റ്റോക്ക്')
    ) {
      return {
        intent: 'CHECK_STOCK',
        stockQueryType: 'summary',
        replyTitle: 'Store Stock Summary',
        replyText: 'Checking remaining store stock...',
        transcript: cleaned || rawText,
        source: 'local',
      };
    }
  }

  // Check for sales / khata / profit queries (do not steal stock additions containing "baki" or numbers)
  if (
    !hasStockKeywords &&
    mode !== 'stock' &&
    (text.includes('sales') ||
      text.includes('ಮಾರಾಟ') ||
      text.includes('ಲೆಕ್ಕ') ||
      (text.includes('ಬಾಕಿ') && !/\d+/.test(text)) ||
      text.includes('profit') ||
      text.includes('ಲಾಭ') ||
      text.includes('report') ||
      text.includes('ವರದಿ') ||
      text.includes('ಎಷ್ಟು ವ್ಯಾಪಾರ') ||
      text.includes('बिक्री') ||
      text.includes('అమ్మకాలు') ||
      text.includes('விற்பனை') ||
      text.includes('വിൽപ്പന'))
  ) {
    return {
      intent: 'SALES_SUMMARY',
      replyTitle: 'ದೈನಂದಿನ ವರದಿ (Daily Sales Snapshot)',
      replyText: `ಇಂದಿನ ಒಟ್ಟು ಮಾರಾಟ ₹${salesSummary.todaySales.toLocaleString('en-IN')} (${salesSummary.todayBills} ಬಿಲ್‌ಗಳು ಪೂರ್ಣಗೊಂಡಿವೆ). ಅಂದಾಜು ಲಾಭ ₹${salesSummary.todayProfit}.`,
      transcript: cleaned || rawText,
      source: 'local',
    };
  }

  // Explicit "Add new item" voice command without qty/name yet
  if (
    /(?:add\s*(?:a\s*)?new\s*(?:item|product|stock|grocery)|new\s*(?:item|product)\s*to\s*stock|ಹೊಸ\s*(?:ವಸ್ತು|ಸರಕು|ಐಟಂ)|नया\s*सामान|కొత్త\s*వస్తువు|புதிய\s*பொருள்|പുതിയ\s*സാധനം)/i.test(
      text
    ) &&
    !/\d+/.test(text)
  ) {
    return {
      intent: 'ADD_STOCK',
      isNewItemRequest: true,
      items: [],
      replyTitle: 'ಹೊಸ ಸರಕು ಸೇರಿಸಿ (New Item Wizard)',
      replyText: 'Starting new stock item guide...',
      transcript: cleaned || rawText,
      source: 'local',
    };
  }

  // Check for single or multi-item daily/weekly rate update (skip if speaker clearly gave stock qty+unit like "30 kg ragi rate 48")
  const hasQtyWithUnit = new RegExp(`\\d+(?:\\.\\d+)?\\s*${UNIT_PATTERN}`, 'i').test(text);
  const isPriceUpdate =
    !(hasQtyWithUnit && (mode === 'stock' || hasStockKeywords)) &&
    (text.includes('price') ||
      text.includes('rate') ||
      text.includes('ಬೆಲೆ') ||
      text.includes('ದರ') ||
      text.includes('ರೂಪಾಯಿ') ||
      text.includes('roopayi') ||
      text.includes('rupees') ||
      text.includes('rs') ||
      text.includes('jasti') ||
      text.includes('kammi') ||
      text.includes('increase') ||
      text.includes('decrease') ||
      text.includes('reduce') ||
      text.includes('ಹೆಚ್ಚು') ||
      text.includes('ಕಮ್ಮಿ'));

  if (isPriceUpdate) {
    const isDecreaseGlobal =
      text.includes('kammi') ||
      text.includes('decrease') ||
      text.includes('reduce') ||
      text.includes('ಕಮ್ಮಿ') ||
      text.includes('down');
    const isIncreaseGlobal =
      text.includes('jasti') ||
      text.includes('increase') ||
      text.includes('ಹೆಚ್ಚು') ||
      text.includes('up') ||
      text.includes('hike');

    // Match all known items and extract the number near each item
    const aliasPairs: { alias: string; item: InventoryItem }[] = [];
    for (const item of inventory) {
      for (const alias of item.aliases) {
        const a = alias.trim().toLowerCase();
        if (a.length >= 2) aliasPairs.push({ alias: a, item });
      }
    }
    aliasPairs.sort((a, b) => b.alias.length - a.alias.length);
    const occs: AliasOccurrence[] = [];
    const usedRanges: [number, number][] = [];
    for (const { alias, item } of aliasPairs) {
      const isAscii = /^[\x00-\x7F]+$/.test(alias);
      const esc = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = isAscii ? new RegExp(`\\b${esc}\\b`, 'gi') : new RegExp(esc, 'gi');
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) {
        const s = m.index;
        const e = s + m[0].length;
        if (!usedRanges.some(([rs, re2]) => !(e <= rs || s >= re2))) {
          usedRanges.push([s, e]);
          occs.push({ item, start: s, end: e });
        }
      }
    }
    occs.sort((a, b) => a.start - b.start);

    const rateItems: NonNullable<ParsedVoiceResult['items']> = [];
    for (let i = 0; i < occs.length; i++) {
      const curr = occs[i];
      const nextStart = i < occs.length - 1 ? occs[i + 1].start : text.length;
      const prevEnd = i > 0 ? occs[i - 1].end : 0;
      const afterSlice = text.slice(curr.end, nextStart);
      const beforeSlice = text.slice(prevEnd, curr.start);
      const afterNum = afterSlice.match(/(\d+(?:\.\d+)?)/);
      const beforeNum = beforeSlice.match(/(\d+(?:\.\d+)?)\s*(?:rs|rupees|roopayi|₹|ರೂಪಾಯಿ)/i);
      const numVal = afterNum
        ? parseFloat(afterNum[1])
        : beforeNum
        ? parseFloat(beforeNum[1])
        : null;

      if (numVal !== null && numVal > 0 && !rateItems.some((r) => r.itemId === curr.item.id)) {
        const localSlice = `${beforeSlice} ${afterSlice}`;
        const localDec =
          localSlice.includes('kammi') ||
          localSlice.includes('decrease') ||
          localSlice.includes('reduce') ||
          localSlice.includes('ಕಮ್ಮಿ') ||
          (!isIncreaseGlobal && isDecreaseGlobal);
        const localInc =
          localSlice.includes('jasti') ||
          localSlice.includes('increase') ||
          localSlice.includes('ಹೆಚ್ಚು') ||
          (!isDecreaseGlobal && isIncreaseGlobal);
        const hasRelativeWord =
          localSlice.includes('by ') ||
          localDec ||
          localInc;

        if (hasRelativeWord && numVal <= 40) {
          const delta = localDec ? -numVal : numVal;
          rateItems.push({
            itemId: curr.item.id,
            priceDelta: delta,
            newPrice: Math.max(1, Math.round((curr.item.sellingPrice + delta) * 100) / 100),
          });
        } else {
          rateItems.push({ itemId: curr.item.id, newPrice: numVal });
        }
      }
    }

    if (rateItems.length > 0) {
      const summary = rateItems
        .map((ri) => {
          const inv = inventory.find((x) => x.id === ri.itemId)!;
          return `${inv.shortKannadaTag}: ₹${ri.newPrice}/${inv.unit}`;
        })
        .join(', ');
      return {
        intent: 'UPDATE_PRICE',
        items: rateItems,
        replyTitle: `${rateItems.length} ದರ ನವೀಕರಿಸಲಾಗಿದೆ (Rate Updated)`,
        replyText: `${summary} ದೈನಂದಿನ ದರ ಪಟ್ಟಿಯಲ್ಲಿ ನವೀಕರಿಸಲಾಗಿದೆ.`,
        transcript: cleaned || rawText,
        source: 'local',
      };
    }
  }

  // Check for restock (when in stock mode OR when stock/add keywords present)
  if (mode === 'stock' || hasStockKeywords) {
    const multiStock: NonNullable<ParsedVoiceResult['items']> = extractMultipleItemsFromText(
      text,
      inventory
    );
    const matchedIds = new Set(multiStock.map((m) => m.itemId));
    const customStock = extractCustomStockItemsFromText(cleaned || rawText, matchedIds, inventory);
    const combinedStock = [...multiStock, ...customStock];

    // If user matched a known item WITHOUT speaking any quantity, ask to repeat instead of silently adding 1
    const missingQtyMatch = multiStock.find((m) => m.hasExplicitQuantity === false);
    if (missingQtyMatch && combinedStock.length === 1 && customStock.length === 0) {
      const inv = inventory.find((i) => i.id === missingQtyMatch.itemId);
      const dispName = inv
        ? getItemDisplayName(inv.id, inv.kannadaName, inv.englishName, lang).split('(')[0].trim()
        : undefined;
      const clarify = buildStockClarificationSpeech('missing_quantity', lang, dispName);
      return {
        intent: 'GENERAL_INFO',
        stockClarificationNeeded: 'missing_quantity',
        items: [{ itemId: missingQtyMatch.itemId }],
        replyTitle: 'Quantity Needed',
        replyText: clarify.nativeText,
        transcript: cleaned || rawText,
        source: 'local',
      };
    }

    // Safety guard: reject clearly incompatible spoken unit for existing inventory item (e.g. "5 litres sugar")
    if (
      multiStock.length === 1 &&
      customStock.length === 0 &&
      hasIncompatibleSpokenUnit(cleaned || rawText, multiStock[0].itemId, inventory)
    ) {
      const inv = inventory.find((i) => i.id === multiStock[0].itemId);
      const dispName = inv
        ? getItemDisplayName(inv.id, inv.kannadaName, inv.englishName, lang).split('(')[0].trim()
        : undefined;
      const clarify = buildStockClarificationSpeech('incompatible_unit', lang, dispName);
      return {
        intent: 'GENERAL_INFO',
        stockClarificationNeeded: 'incompatible_unit',
        items: [{ itemId: multiStock[0].itemId }],
        replyTitle: 'Incompatible Unit',
        replyText: clarify.nativeText,
        transcript: cleaned || rawText,
        source: 'local',
      };
    }

    // If a rate was also mentioned for an existing stock item, attach newPrice
    const inlineRateMatch = text.match(/(?:rate|price|ಬೆಲೆ|ದರ)\s*(\d+(?:\.\d+)?)/i);
    if (inlineRateMatch && combinedStock.length === 1 && !combinedStock[0].newPrice) {
      const rateVal = parseFloat(inlineRateMatch[1]);
      if (!Number.isNaN(rateVal) && rateVal > 0) {
        combinedStock[0].newPrice = rateVal;
      }
    }

    if (combinedStock.length > 0) {
      const summary = combinedStock
        .map((entry) => {
          const inv = inventory.find((i) => i.id === entry.itemId);
          const qty = entry.quantity || 1;
          if (inv) {
            const nextBal = Math.round((inv.stock + qty) * 100) / 100;
            return `${getItemDisplayName(inv.id, inv.kannadaName, inv.englishName, lang)} +${qty} ${inv.unit} (${nextBal} ${inv.unit})`;
          }
          const unit = entry.unit || 'kg';
          return `${entry.itemName || 'New Item'} +${qty} ${unit} (${qty} ${unit})`;
        })
        .join(', ');
      return {
        intent: 'ADD_STOCK',
        items: combinedStock,
        replyTitle: 'Stock Restock Ready',
        replyText: summary,
        transcript: cleaned || rawText,
        source: 'local',
      };
    }

    const clarifyReason = hasQuantitySignal(text) ? 'missing_item' : 'unclear';
    const clarify = buildStockClarificationSpeech(clarifyReason, lang);
    return {
      intent: 'GENERAL_INFO',
      stockClarificationNeeded: clarifyReason,
      replyTitle: 'Clarification Needed',
      replyText: clarify.nativeText,
      transcript: cleaned || rawText,
      source: 'local',
    };
  }

  // Multi-item continuous dictation parser (works with OR without commas/conjunctions)
  const foundItems = extractMultipleItemsFromText(text, inventory);

  if (foundItems.length > 0) {
    const summaryParts = foundItems.map((entry) => {
      const item = inventory.find((i) => i.id === entry.itemId)!;
      const total = Math.round(item.sellingPrice * entry.quantity);
      return `${item.kannadaName} ${entry.quantity} ${item.unit} (₹${total})`;
    });
    return {
      intent: 'ADD_TO_CART',
      items: foundItems,
      replyTitle: `${foundItems.length} ವಸ್ತುಗಳನ್ನು ಪಟ್ಟಿ ಮಾಡಲಾಗಿದೆ (Listed to Bill)`,
      replyText: `${summaryParts.join(', ')} ಪಟ್ಟಿಗೆ ಸೇರಿಸಲಾಗಿದೆ.`,
      transcript: cleaned || rawText,
      source: 'local',
    };
  }

  const unclearClarify = buildStockClarificationSpeech('unclear', lang);
  return {
    intent: 'GENERAL_INFO',
    stockClarificationNeeded: 'unclear',
    replyTitle: 'Voice Kirana',
    replyText: unclearClarify.nativeText,
    transcript: cleaned || rawText,
    source: 'local',
  };
}

export async function parseVoiceCommandWithAI(
  transcript: string,
  language: string,
  inventory: InventoryItem[],
  salesSummary: {
    todaySales: number;
    todayBills: number;
    todayProfit: number;
    cashTotal: number;
    upiTotal: number;
    khataTotal: number;
  },
  mode: VoiceContextMode = 'billing'
): Promise<ParsedVoiceResult> {
  const cleaned = cleanVoiceCommandText(transcript) || transcript;

  try {
    const res = await fetch('/api/voice/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: cleaned,
        language,
        mode,
        inventory: inventory.map((i) => ({
          id: i.id,
          kannadaName: i.kannadaName,
          englishName: i.englishName,
          unit: i.unit,
          sellingPrice: i.sellingPrice,
          stock: i.stock,
          reorderAt: i.reorderAt,
          openingStock: i.openingStock,
          receivedToday: i.receivedToday,
          soldToday: i.soldToday,
          soldInPeriod: i.soldInPeriod,
          trackingDays: i.trackingDays,
          aliases: i.aliases,
        })),
        salesSummary,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data && data.intent) {
        return { ...data, transcript: cleaned, source: 'gemini' };
      }
    }
  } catch {
    // Offline fallback to deterministic Kirana POS parser
  }

  return parseVoiceCommandLocally(
    cleaned,
    inventory,
    salesSummary,
    mode,
    language.toLowerCase().startsWith('telugu')
      ? 'te'
      : language.toLowerCase().startsWith('tamil')
      ? 'ta'
      : language.toLowerCase().startsWith('malayalam')
      ? 'ml'
      : language.toLowerCase().startsWith('hindi')
      ? 'hi'
      : language.toLowerCase().startsWith('marathi')
      ? 'mr'
      : language.toLowerCase().startsWith('english')
      ? 'en'
      : 'kn'
  );
}

export async function parseVoiceAudioWithAI(
  audioBase64: string,
  mimeType: string,
  language: string,
  inventory: InventoryItem[],
  salesSummary: {
    todaySales: number;
    todayBills: number;
    todayProfit: number;
    cashTotal: number;
    upiTotal: number;
    khataTotal: number;
  },
  mode: VoiceContextMode = 'billing'
): Promise<
  | { ok: true; result: ParsedVoiceResult }
  | { ok: false; errorCode: string; message: string }
> {
  try {
    const res = await fetch('/api/voice/audio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64,
        mimeType,
        language,
        mode,
        inventory: inventory.map((i) => ({
          id: i.id,
          kannadaName: i.kannadaName,
          englishName: i.englishName,
          unit: i.unit,
          sellingPrice: i.sellingPrice,
          stock: i.stock,
          reorderAt: i.reorderAt,
          openingStock: i.openingStock,
          receivedToday: i.receivedToday,
          soldToday: i.soldToday,
          soldInPeriod: i.soldInPeriod,
          trackingDays: i.trackingDays,
          aliases: i.aliases,
        })),
        salesSummary,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        errorCode: data?.error || 'AUDIO_API_ERROR',
        message: data?.message || 'Failed to transcribe audio.',
      };
    }

    return {
      ok: true,
      result: {
        ...data,
        source: 'gemini',
      },
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Network error sending audio',
    };
  }
}

export function speakReply(text: string, lang = 'kn-IN') {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 1.0;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis errors
  }
}
